import { Router } from 'express';
import { z } from 'zod';
import multer from 'multer';
import * as XLSX from 'xlsx';
import crypto from 'node:crypto';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import sharp from 'sharp';
import prisma from '../lib/prisma.js';
import { authorize, rebindTenantContext } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error.js';
import { logActivity } from '../lib/logger.js';
import { ensureUnderQuota, requireFeature } from '../middleware/planGate.js';
import { validateImageUpload } from '../lib/imageDetect.js';

const router = Router();

// Base folder untuk simpan foto produk. Di production di-volume-mount ke host
// supaya data tidak hilang saat container rebuild.
//   /app/uploads di dalam container → /var/lib/posiva/uploads di host.
const UPLOAD_ROOT = process.env.UPLOAD_ROOT || '/app/uploads';

// Memory storage (tidak tulis ke disk); batas 5 MB cukup untuk ribuan produk Excel
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

// Uploader khusus foto: batas 6 MB supaya foto HP besar masih bisa masuk
// tapi tidak membuka DoS memory. Validasi mimetype di handler.
const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 6 * 1024 * 1024 },
});
const ACCEPTED_IMAGE_MIME = new Set([
  'image/jpeg', 'image/pjpeg', 'image/png', 'image/webp', 'image/gif',
]);

const productSchema = z.object({
  sku: z.string().min(1),
  barcode: z.string().optional().nullable(),
  name: z.string().min(1),
  description: z.string().optional().nullable(),
  unit: z.string().default('pcs'),
  costPrice: z.number().nonnegative().default(0),
  sellPrice: z.number().nonnegative().default(0),
  stock: z.number().int().nonnegative().default(0),
  minStock: z.number().int().nonnegative().default(0),
  categoryId: z.number().int().optional().nullable(),
  isActive: z.boolean().default(true),
  imageUrl: z.string().max(500).optional().nullable(),
  imageThumbUrl: z.string().max(500).optional().nullable(),
});

// GET list (semua role)
router.get('/', asyncHandler(async (req, res) => {
  const { q, categoryId, lowStock, active } = req.query;
  const where = {};
  if (q) {
    where.OR = [
      { name: { contains: String(q) } },
      { sku: { contains: String(q) } },
      { barcode: { contains: String(q) } },
    ];
  }
  if (categoryId) where.categoryId = parseInt(categoryId, 10);
  if (active === 'true') where.isActive = true;
  if (active === 'false') where.isActive = false;

  let products = await prisma.product.findMany({
    where,
    include: { category: true },
    orderBy: { name: 'asc' },
  });

  if (lowStock === 'true') {
    products = products.filter((p) => p.stock <= p.minStock);
  }

  res.json(products);
}));

// GET by barcode (untuk scanner kasir)
router.get('/barcode/:code', asyncHandler(async (req, res) => {
  const p = await prisma.product.findFirst({
    where: { barcode: req.params.code, isActive: true },
    include: { category: true },
  });
  if (!p) return res.status(404).json({ message: 'Barcode tidak ditemukan' });
  res.json(p);
}));

// GET single
router.get('/:id', asyncHandler(async (req, res) => {
  const p = await prisma.product.findUnique({
    where: { id: parseInt(req.params.id, 10) },
    include: { category: true },
  });
  if (!p) return res.status(404).json({ message: 'Produk tidak ditemukan' });
  res.json(p);
}));

// POST (admin)
router.post('/', authorize('admin'), ensureUnderQuota('product'), asyncHandler(async (req, res) => {
  const data = productSchema.parse(req.body);
  const product = await prisma.product.create({ data });
  await logActivity({
    userId: req.user.id, action: 'create_product', entity: 'product',
    entityId: product.id, description: `Buat produk ${product.name}`, ipAddress: req.ip,
  });
  res.status(201).json(product);
}));

// PUT (admin)
router.put('/:id', authorize('admin'), asyncHandler(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const data = productSchema.partial().parse(req.body);
  // stok tidak boleh diubah lewat endpoint ini — harus via /stock
  delete data.stock;
  const product = await prisma.product.update({ where: { id }, data });
  await logActivity({
    userId: req.user.id, action: 'update_product', entity: 'product',
    entityId: id, description: `Ubah produk ${product.name}`, ipAddress: req.ip,
  });
  res.json(product);
}));

// DELETE (admin) - soft delete
router.delete('/:id', authorize('admin'), asyncHandler(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const p = await prisma.product.update({
    where: { id },
    data: { isActive: false },
  });
  await logActivity({
    userId: req.user.id, action: 'delete_product', entity: 'product',
    entityId: id, description: `Nonaktifkan produk ${p.name}`, ipAddress: req.ip,
  });
  res.json({ message: 'Produk dinonaktifkan' });
}));

// =============================================================================
// IMPORT EXCEL
//
// Alur:
//   1. GET  /api/products/import/template     → download file .xlsx kosong
//                                               dengan header & contoh 2 baris
//   2. POST /api/products/import?dryRun=true  → parse file, validasi semua baris,
//                                               balik ringkasan (baru/update/error)
//                                               TIDAK menulis ke DB.
//   3. POST /api/products/import              → parse + validasi + tulis ke DB
//                                               (upsert by SKU).
//
// Kolom yang dikenali (case-insensitive, boleh bahasa Indonesia atau English):
//   sku*, nama/name*, barcode, kategori/category, satuan/unit,
//   harga_beli/cost_price, harga_jual/sell_price*, stok/stock, min_stok/min_stock
// =============================================================================

const COLUMN_ALIASES = {
  sku:         ['sku', 'kode', 'kode_produk'],
  name:        ['nama', 'name', 'nama_produk', 'produk'],
  barcode:     ['barcode', 'kode_barcode'],
  category:    ['kategori', 'category'],
  unit:        ['satuan', 'unit'],
  costPrice:   ['harga_beli', 'cost_price', 'cost', 'hargabeli'],
  sellPrice:   ['harga_jual', 'sell_price', 'price', 'hargajual', 'harga'],
  stock:       ['stok', 'stock', 'qty'],
  minStock:    ['min_stok', 'min_stock', 'stok_minimum', 'minstok'],
};

function normalizeKey(k) {
  return String(k || '').trim().toLowerCase().replace(/\s+/g, '_');
}

function mapRow(row) {
  const out = {};
  const keys = Object.keys(row);
  for (const [target, aliases] of Object.entries(COLUMN_ALIASES)) {
    const match = keys.find((k) => aliases.includes(normalizeKey(k)));
    if (match) out[target] = row[match];
  }
  return out;
}

function toNumber(v, def = 0) {
  if (v === null || v === undefined || v === '') return def;
  const n = Number(String(v).replace(/[^\d.\-]/g, ''));
  return Number.isFinite(n) ? n : def;
}

const importRowSchema = z.object({
  sku: z.string().min(1).max(50),
  name: z.string().min(1).max(200),
  barcode: z.string().max(50).optional().nullable(),
  category: z.string().max(50).optional().nullable(),
  unit: z.string().max(20).default('pcs'),
  costPrice: z.number().nonnegative().default(0),
  sellPrice: z.number().nonnegative(),
  stock: z.number().int().nonnegative().default(0),
  minStock: z.number().int().nonnegative().default(0),
});

async function parseAndValidate(buffer) {
  const wb = XLSX.read(buffer, { type: 'buffer' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  if (!sheet) throw Object.assign(new Error('Sheet pertama tidak ditemukan'), { status: 400 });

  const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
  if (rows.length === 0) {
    return { rows: [], summary: { total: 0, valid: 0, errors: 0 } };
  }
  if (rows.length > 5000) {
    throw Object.assign(new Error('Maksimal 5000 baris per import'), { status: 400 });
  }

  const parsed = [];
  for (let i = 0; i < rows.length; i++) {
    const rawRow = rows[i];
    const mapped = mapRow(rawRow);
    const candidate = {
      sku: String(mapped.sku || '').trim(),
      name: String(mapped.name || '').trim(),
      barcode: mapped.barcode ? String(mapped.barcode).trim() : null,
      category: mapped.category ? String(mapped.category).trim() : null,
      unit: String(mapped.unit || 'pcs').trim() || 'pcs',
      costPrice: toNumber(mapped.costPrice, 0),
      sellPrice: toNumber(mapped.sellPrice, NaN),
      stock: toNumber(mapped.stock, 0),
      minStock: toNumber(mapped.minStock, 0),
    };
    const result = importRowSchema.safeParse(candidate);
    if (result.success) {
      parsed.push({ row: i + 2, data: result.data, error: null }); // +2: 1 header + 1 offset human-friendly
    } else {
      parsed.push({
        row: i + 2,
        data: candidate,
        error: result.error.issues.map((is) => `${is.path.join('.')}: ${is.message}`).join('; '),
      });
    }
  }

  const summary = {
    total: parsed.length,
    valid: parsed.filter((p) => !p.error).length,
    errors: parsed.filter((p) => p.error).length,
  };
  return { rows: parsed, summary };
}

// GET template .xlsx
router.get('/import/template', authorize('admin'), requireFeature('canImportExcel'), asyncHandler(async (req, res) => {
  const wb = XLSX.utils.book_new();
  const data = [
    ['sku', 'nama', 'barcode', 'kategori', 'satuan', 'harga_beli', 'harga_jual', 'stok', 'min_stok'],
    ['CONTOH-001', 'Contoh Produk A', '8991234567001', 'Aksesoris', 'pcs', 10000, 15000, 20, 5],
    ['CONTOH-002', 'Contoh Produk B', '', 'Kelontong', 'pcs', 2800, 3500, 100, 20],
  ];
  const sheet = XLSX.utils.aoa_to_sheet(data);
  sheet['!cols'] = [
    { wch: 15 }, { wch: 35 }, { wch: 18 }, { wch: 15 }, { wch: 10 },
    { wch: 12 }, { wch: 12 }, { wch: 8 }, { wch: 10 },
  ];
  XLSX.utils.book_append_sheet(wb, sheet, 'Produk');

  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="template-import-produk.xlsx"');
  res.send(buf);
}));

// POST /api/products/import (multipart, field "file")
router.post('/import', authorize('admin'), requireFeature('canImportExcel'), upload.single('file'), rebindTenantContext, asyncHandler(async (req, res) => {
  if (!req.file) return res.status(400).json({ message: 'File tidak ada (field: file)' });
  const isDryRun = String(req.query.dryRun || 'false') === 'true';

  const { rows, summary } = await parseAndValidate(req.file.buffer);

  if (isDryRun) {
    return res.json({
      dryRun: true,
      summary,
      preview: rows.slice(0, 50), // 50 baris pertama buat preview
    });
  }

  if (summary.errors > 0) {
    return res.status(400).json({
      message: `${summary.errors} baris invalid — perbaiki dulu atau pakai dryRun dulu`,
      summary,
      preview: rows.filter((r) => r.error).slice(0, 50),
    });
  }

  // Pre-resolve kategori (biar tidak spam query). Auto-create kategori yang belum ada.
  const categoryNames = [...new Set(rows.map((r) => r.data.category).filter(Boolean))];
  const categoryMap = {};
  for (const name of categoryNames) {
    const cat = await prisma.category.upsert({
      where: { tenantId_name: { tenantId: req.tenantId, name } },
      update: {},
      create: { tenantId: req.tenantId, name },
    });
    categoryMap[name] = cat.id;
  }

  // Cek quota: hitung berapa produk BARU (SKU belum ada) yang akan di-create
  const skusInFile = rows.map((r) => r.data.sku);
  const existingSkus = await prisma.product.findMany({
    where: { sku: { in: skusInFile } },
    select: { sku: true },
  }).then((arr) => new Set(arr.map((p) => p.sku)));
  const newCount = rows.filter((r) => !existingSkus.has(r.data.sku)).length;

  // Hitung kuota plan (re-import logic kecil untuk tidak tambah dep di top file)
  const { rawPrisma } = await import('../lib/prisma.js');
  const { getPlanLimits } = await import('../lib/planLimits.js');
  const tenant = await rawPrisma.tenant.findUnique({ where: { id: req.tenantId } });
  const limits = getPlanLimits(tenant?.plan);
  if (limits.maxProducts != null) {
    const currentCount = await prisma.product.count({ where: { isActive: true } });
    if (currentCount + newCount > limits.maxProducts) {
      return res.status(403).json({
        message: `Import akan melebihi kuota plan (${currentCount} existing + ${newCount} baru > ${limits.maxProducts}). Hapus produk lama atau upgrade ke PRO.`,
        code: 'plan_quota_exceeded',
        resource: 'product',
        current: currentCount,
        newCount,
        limit: limits.maxProducts,
        currentPlan: tenant?.plan,
      });
    }
  }

  let created = 0;
  let updated = 0;
  const rowErrors = [];

  for (const r of rows) {
    try {
      const d = r.data;
      const payload = {
        name: d.name,
        barcode: d.barcode || null,
        unit: d.unit,
        costPrice: d.costPrice,
        sellPrice: d.sellPrice,
        stock: d.stock,
        minStock: d.minStock,
        categoryId: d.category ? categoryMap[d.category] : null,
        isActive: true,
      };
      const existing = await prisma.product.findFirst({ where: { sku: d.sku } });
      if (existing) {
        await prisma.product.update({ where: { id: existing.id }, data: payload });
        updated++;
      } else {
        await prisma.product.create({ data: { sku: d.sku, ...payload } });
        created++;
      }
    } catch (e) {
      rowErrors.push({ row: r.row, error: e.message });
    }
  }

  await logActivity({
    userId: req.user.id,
    action: 'import_products',
    entity: 'product',
    description: `Import ${created} baru + ${updated} update dari Excel`,
    ipAddress: req.ip,
  });

  res.json({
    dryRun: false,
    summary: { ...summary, created, updated, writeErrors: rowErrors.length },
    errors: rowErrors,
  });
}));

// =============================================================================
// IMAGE UPLOAD
//
// POST /api/products/:id/image (multipart, field "file")
//   → resize ke 2 ukuran (main max 1200, thumb 320), simpan sebagai .webp
//   → update Product.imageUrl & imageThumbUrl
//   → hapus file lama kalau ada
// DELETE /api/products/:id/image
//   → hapus file + reset kolom
//
// Convention: file disimpan ke
//   UPLOAD_ROOT/products/<tenantId>/<productId>-<hash>-main.webp
//   UPLOAD_ROOT/products/<tenantId>/<productId>-<hash>-thumb.webp
// URL yang dikembalikan relative (/uploads/products/<tenantId>/<file>.webp)
// supaya frontend bisa pakai langsung (di-proxy nginx).
// =============================================================================

function productImageDir(tenantId) {
  return path.join(UPLOAD_ROOT, 'products', String(tenantId));
}

async function deleteLocalFileByUrl(urlPath) {
  // urlPath format: "/uploads/products/5/abc-main.webp" → kita cuma hapus
  // yang memang ada di UPLOAD_ROOT (sanity: jangan hapus sembarang path).
  if (!urlPath || !urlPath.startsWith('/uploads/')) return;
  const rel = urlPath.replace(/^\/uploads\//, '');
  const abs = path.join(UPLOAD_ROOT, rel);
  // Guard: pastikan resolved path masih di dalam UPLOAD_ROOT (anti path traversal).
  const absResolved = path.resolve(abs);
  const rootResolved = path.resolve(UPLOAD_ROOT);
  if (!absResolved.startsWith(rootResolved + path.sep)) return;
  try { await fs.unlink(absResolved); } catch { /* file sudah tidak ada, abaikan */ }
}

router.post('/:id/image',
  authorize('admin', 'gudang'),
  imageUpload.single('file'),
  rebindTenantContext,
  asyncHandler(async (req, res) => {
    if (!req.file) return res.status(400).json({ message: 'File tidak ada (field: file)' });
    if (!ACCEPTED_IMAGE_MIME.has(req.file.mimetype)) {
      return res.status(400).json({ message: 'Format gambar tidak didukung (jpeg/png/webp/gif)' });
    }
    // SEC13: validasi magic bytes — header mimetype tidak dipercaya.
    const sig = validateImageUpload(req.file.buffer, req.file.mimetype);
    if (!sig.ok) {
      return res.status(400).json({ message: sig.reason });
    }

    // rebindTenantContext sudah re-establish ALS sebelum handler ini, jadi
    // Prisma tenant-scoped aman dipakai lagi (meski multer sempat keluar dari
    // ALS saat parse stream).
    const id = parseInt(req.params.id, 10);
    const product = await prisma.product.findUnique({ where: { id } });
    if (!product) return res.status(404).json({ message: 'Produk tidak ditemukan' });

    const dir = productImageDir(req.tenantId);
    await fs.mkdir(dir, { recursive: true });

    const hash = crypto.randomBytes(6).toString('hex');
    const baseName = `${id}-${hash}`;
    const mainName = `${baseName}-main.webp`;
    const thumbName = `${baseName}-thumb.webp`;
    const mainAbs = path.join(dir, mainName);
    const thumbAbs = path.join(dir, thumbName);

    try {
      // Sharp pipeline:
      //   - auto-rotate berdasarkan EXIF (foto HP sering rotated)
      //   - resize "inside" = jaga rasio, tidak crop, tidak upsize
      //   - encode ke WebP: quality 82 untuk main (sweet spot ukuran vs kualitas),
      //     quality 75 untuk thumb (kecil tapi masih tajam)
      const pipeline = sharp(req.file.buffer, { failOn: 'none' }).rotate();

      await pipeline
        .clone()
        .resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 82 })
        .toFile(mainAbs);

      await pipeline
        .clone()
        .resize({ width: 320, height: 320, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 75 })
        .toFile(thumbAbs);
    } catch (e) {
      // Kalau decoder gagal, cleanup file yg mungkin setengah ketulis.
      await Promise.all([fs.unlink(mainAbs).catch(() => {}), fs.unlink(thumbAbs).catch(() => {})]);
      return res.status(400).json({ message: 'Gambar tidak valid atau rusak', detail: e.message });
    }

    const mainUrl = `/uploads/products/${req.tenantId}/${mainName}`;
    const thumbUrl = `/uploads/products/${req.tenantId}/${thumbName}`;

    // Hapus foto lama (fire-and-forget, jangan blok response kalau gagal).
    Promise.all([
      deleteLocalFileByUrl(product.imageUrl),
      deleteLocalFileByUrl(product.imageThumbUrl),
    ]).catch(() => {});

    const updated = await prisma.product.update({
      where: { id },
      data: { imageUrl: mainUrl, imageThumbUrl: thumbUrl },
      include: { category: true },
    });

    await logActivity({
      userId: req.user.id,
      action: 'upload_product_image',
      entity: 'product',
      entityId: id,
      description: `Upload foto produk ${product.name}`,
      ipAddress: req.ip,
    });

    res.json(updated);
  }),
);

router.delete('/:id/image',
  authorize('admin', 'gudang'),
  asyncHandler(async (req, res) => {
    // Endpoint ini tidak pakai multer, jadi ALS context dari `authenticate`
    // masih valid. Aman pakai tenantPrisma langsung.
    const id = parseInt(req.params.id, 10);
    const product = await prisma.product.findUnique({ where: { id } });
    if (!product) return res.status(404).json({ message: 'Produk tidak ditemukan' });
    if (!product.imageUrl && !product.imageThumbUrl) {
      return res.json({ message: 'Tidak ada foto' });
    }

    await Promise.all([
      deleteLocalFileByUrl(product.imageUrl),
      deleteLocalFileByUrl(product.imageThumbUrl),
    ]);

    const updated = await prisma.product.update({
      where: { id },
      data: { imageUrl: null, imageThumbUrl: null },
    });

    await logActivity({
      userId: req.user.id,
      action: 'delete_product_image',
      entity: 'product',
      entityId: id,
      description: `Hapus foto produk ${product.name}`,
      ipAddress: req.ip,
    });

    res.json(updated);
  }),
);

export default router;
