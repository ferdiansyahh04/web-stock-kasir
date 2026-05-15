// Endpoint kelola info tenant sendiri (dipanggil oleh admin toko).
// Termasuk upload gambar QRIS statis untuk display di POS.
import { Router } from 'express';
import { z } from 'zod';
import multer from 'multer';
import crypto from 'node:crypto';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import sharp from 'sharp';
import { rawPrisma } from '../lib/prisma.js';
import { authorize, rebindTenantContext } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error.js';
import { invalidateTenant } from '../lib/tenantCache.js';
import { logActivity } from '../lib/logger.js';
import { getPlanLimits } from '../lib/planLimits.js';
import { startOfMonth } from '../lib/time.js';
import { validateImageUpload } from '../lib/imageDetect.js';

const router = Router();

const UPLOAD_ROOT = process.env.UPLOAD_ROOT || '/app/uploads';

const TENANT_PUBLIC_FIELDS = {
  id: true, slug: true, name: true, status: true, plan: true, trialEndsAt: true,
  contactEmail: true, contactPhone: true,
  receiptAddress: true, receiptPhone: true, receiptFooter: true, receiptPaper: true,
  loyaltyEnabled: true, loyaltyEarnRate: true, loyaltyRedeemRate: true,
  bankName: true, bankAccountNumber: true, bankAccountHolder: true,
  qrisImageUrl: true, qrisMerchantName: true,
};

// GET /api/tenant — info tenant untuk dipakai frontend (nama, alamat, footer struk, dll)
router.get('/', asyncHandler(async (req, res) => {
  const tenant = await rawPrisma.tenant.findUnique({
    where: { id: req.tenantId },
    select: TENANT_PUBLIC_FIELDS,
  });
  if (!tenant) return res.status(404).json({ message: 'Tenant tidak ditemukan' });

  // Hitung usage sekarang supaya frontend bisa tampilkan "50/100 produk"
  const [productCount, userCount, monthlyTrxCount, subscription] = await Promise.all([
    rawPrisma.product.count({ where: { tenantId: req.tenantId, isActive: true } }),
    rawPrisma.user.count({ where: { tenantId: req.tenantId, isActive: true } }),
    rawPrisma.transaction.count({
      where: { tenantId: req.tenantId, createdAt: { gte: startOfMonth() } },
    }),
    rawPrisma.subscription.findUnique({
      where: { tenantId: req.tenantId },
      select: { planCode: true, startsAt: true, endsAt: true, isActive: true },
    }),
  ]);

  const limits = getPlanLimits(tenant.plan);
  res.json({
    ...tenant,
    limits,
    usage: {
      products: productCount,
      users: userCount,
      monthlyTransactions: monthlyTrxCount,
    },
    subscription,
  });
}));

// PUT /api/tenant — update info umum + receipt + payment settings (admin only).
const updateSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  contactEmail: z.string().email().nullable().optional(),
  contactPhone: z.string().min(6).max(20).nullable().optional(),
  receiptAddress: z.string().max(200).nullable().optional(),
  receiptPhone: z.string().max(30).nullable().optional(),
  receiptFooter: z.string().max(200).nullable().optional(),
  receiptPaper: z.enum(['58mm', '80mm']).optional(),
  loyaltyEnabled: z.boolean().optional(),
  loyaltyEarnRate: z.number().int().positive().max(1000000).optional(),
  loyaltyRedeemRate: z.number().int().positive().max(10000).optional(),

  // Payment settings
  bankName:          z.string().max(50).nullable().optional(),
  bankAccountNumber: z.string().max(50).nullable().optional(),
  bankAccountHolder: z.string().max(100).nullable().optional(),
  qrisMerchantName:  z.string().max(100).nullable().optional(),
});

router.put('/', authorize('admin'), asyncHandler(async (req, res) => {
  const data = updateSchema.parse(req.body);
  const tenant = await rawPrisma.tenant.update({
    where: { id: req.tenantId },
    data,
    select: TENANT_PUBLIC_FIELDS,
  });

  invalidateTenant(tenant.id);
  invalidateTenant(tenant.slug);

  await logActivity({
    userId: req.user.id,
    action: 'update_tenant',
    entity: 'tenant',
    entityId: tenant.id,
    description: 'Ubah pengaturan toko/struk/pembayaran',
    ipAddress: req.ip,
  });

  res.json(tenant);
}));

// =============================================================================
// QRIS image upload
//
// POST   /api/tenant/qris-image  (multipart "file")
// DELETE /api/tenant/qris-image
//
// Konvensi: file disimpan ke UPLOAD_ROOT/qris/<tenantId>/<hash>.webp
// URL relatif /uploads/qris/<tenantId>/<file>.webp
// =============================================================================

const ACCEPTED_IMAGE_MIME = new Set([
  'image/jpeg', 'image/pjpeg', 'image/png', 'image/webp', 'image/gif',
]);

const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 6 * 1024 * 1024 },
});

function qrisDir(tenantId) {
  return path.join(UPLOAD_ROOT, 'qris', String(tenantId));
}

async function deleteLocalFileByUrl(urlPath) {
  if (!urlPath || !urlPath.startsWith('/uploads/')) return;
  const rel = urlPath.replace(/^\/uploads\//, '');
  const abs = path.join(UPLOAD_ROOT, rel);
  const absResolved = path.resolve(abs);
  const rootResolved = path.resolve(UPLOAD_ROOT);
  if (!absResolved.startsWith(rootResolved + path.sep)) return;
  try { await fs.unlink(absResolved); } catch { /* abaikan */ }
}

router.post('/qris-image',
  authorize('admin'),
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

    const tenant = await rawPrisma.tenant.findUnique({
      where: { id: req.tenantId },
      select: { qrisImageUrl: true },
    });
    if (!tenant) return res.status(404).json({ message: 'Tenant tidak ditemukan' });

    const dir = qrisDir(req.tenantId);
    await fs.mkdir(dir, { recursive: true });

    const hash = crypto.randomBytes(6).toString('hex');
    const fileName = `qris-${hash}.webp`;
    const fileAbs = path.join(dir, fileName);

    try {
      // QRIS code butuh kontras tinggi — pakai resize sedang (1024 max),
      // quality tinggi (90), tidak crop. Auto-rotate kalau foto HP.
      await sharp(req.file.buffer, { failOn: 'none' })
        .rotate()
        .resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 90 })
        .toFile(fileAbs);
    } catch (e) {
      await fs.unlink(fileAbs).catch(() => {});
      return res.status(400).json({ message: 'Gambar QRIS tidak valid', detail: e.message });
    }

    // Hapus QRIS lama kalau ada
    deleteLocalFileByUrl(tenant.qrisImageUrl).catch(() => {});

    const qrisUrl = `/uploads/qris/${req.tenantId}/${fileName}`;
    const updated = await rawPrisma.tenant.update({
      where: { id: req.tenantId },
      data: { qrisImageUrl: qrisUrl },
      select: TENANT_PUBLIC_FIELDS,
    });

    invalidateTenant(updated.id);
    invalidateTenant(updated.slug);

    await logActivity({
      userId: req.user.id,
      action: 'upload_qris',
      entity: 'tenant',
      entityId: updated.id,
      description: 'Upload gambar QRIS toko',
      ipAddress: req.ip,
    });

    res.json(updated);
  }),
);

router.delete('/qris-image', authorize('admin'), asyncHandler(async (req, res) => {
  const tenant = await rawPrisma.tenant.findUnique({
    where: { id: req.tenantId },
    select: { qrisImageUrl: true },
  });
  if (!tenant) return res.status(404).json({ message: 'Tenant tidak ditemukan' });
  if (tenant.qrisImageUrl) {
    await deleteLocalFileByUrl(tenant.qrisImageUrl);
  }

  const updated = await rawPrisma.tenant.update({
    where: { id: req.tenantId },
    data: { qrisImageUrl: null },
    select: TENANT_PUBLIC_FIELDS,
  });

  invalidateTenant(updated.id);
  invalidateTenant(updated.slug);

  await logActivity({
    userId: req.user.id,
    action: 'delete_qris',
    entity: 'tenant',
    entityId: updated.id,
    description: 'Hapus gambar QRIS toko',
    ipAddress: req.ip,
  });

  res.json(updated);
}));

export default router;
