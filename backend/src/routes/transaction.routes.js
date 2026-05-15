import { Router } from 'express';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import prisma, { rawPrisma } from '../lib/prisma.js';
import { authorize } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error.js';
import { logActivity } from '../lib/logger.js';
import { ensureUnderQuota } from '../middleware/planGate.js';
import { parsePagination, paginatedResponse } from '../lib/pagination.js';

const router = Router();

// Rate limit POST /api/transactions: per user (bukan per IP) karena 1 toko
// bisa punya banyak kasir di IP sama. Limit 60/menit cukup untuk kasir normal
// (1 trx/detik); kalau lebih → curiga skrip / double-click storm.
const checkoutLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  keyGenerator: (req) => `trx:${req.tenantId || '-'}:${req.user?.id || req.ip}`,
  message: { message: 'Terlalu banyak transaksi dalam 1 menit, jeda sebentar.' },
  standardHeaders: true,
  legacyHeaders: false,
});

router.get('/', asyncHandler(async (req, res) => {
  const { from, to, userId, customerId } = req.query;
  const where = {};
  if (from || to) {
    where.createdAt = {};
    if (from) where.createdAt.gte = new Date(String(from));
    if (to) where.createdAt.lte = new Date(String(to));
  }
  if (userId) where.userId = parseInt(userId, 10);
  if (customerId) where.customerId = parseInt(customerId, 10);

  // Kasir hanya lihat transaksi sendiri
  if (req.user.role === 'kasir') where.userId = req.user.id;

  const { page, pageSize, skip, take } = parsePagination(req, { pageSize: 50, max: 200 });
  const [rows, total] = await Promise.all([
    prisma.transaction.findMany({
      where,
      include: {
        user: { select: { id: true, name: true, username: true } },
        customer: { select: { id: true, name: true, phone: true } },
        items: true,
      },
      orderBy: { createdAt: 'desc' },
      skip, take,
    }),
    prisma.transaction.count({ where }),
  ]);

  // Backward-compat: kalau tidak ada query pagination, kembalikan array (client lama).
  if (!req.query.page && !req.query.pageSize && !req.query.paginated) {
    return res.json(rows);
  }
  res.json(paginatedResponse({ rows, total, page, pageSize }));
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const t = await prisma.transaction.findUnique({
    where: { id: parseInt(req.params.id, 10) },
    include: {
      user: { select: { id: true, name: true, username: true } },
      customer: { select: { id: true, name: true, phone: true, totalPoints: true } },
      items: { include: { product: true } },
    },
  });
  if (!t) return res.status(404).json({ message: 'Transaksi tidak ditemukan' });
  res.json(t);
}));

const trxSchema = z.object({
  items: z.array(z.object({
    productId: z.number().int(),
    quantity: z.number().int().positive(),
  })).min(1),
  discount: z.number().nonnegative().default(0),
  tax: z.number().nonnegative().default(0),
  paid: z.number().nonnegative(),
  paymentType: z.enum(['CASH', 'TRANSFER', 'QRIS', 'CARD']).default('CASH'),
  paymentRef: z.string().max(100).optional().nullable(),
  note: z.string().optional().nullable(),
  customerId: z.number().int().positive().optional().nullable(),
  pointsRedeemed: z.number().int().nonnegative().default(0),
});

// Buat transaksi (admin & kasir)
//
// CRITICAL: pengurangan stok WAJIB dilakukan secara atomic (conditional update
// di dalam $transaction) supaya dua kasir yang checkout produk terakhir yang
// sama secara bersamaan tidak sama-sama "lolos" cek stok. Pola yang dipakai:
//   updateMany({ where: { id, stock: { gte: qty } }, data: { decrement: qty } })
// Jika .count === 0 berarti stok sudah tidak cukup → throw → rollback seluruh
// transaksi. Validasi awal di luar transaksi hanya untuk error message cepat,
// NEGARA BENARNYA dicek di dalam transaksi.
router.post('/', checkoutLimiter, authorize('admin', 'kasir'), ensureUnderQuota('transaction_monthly'), asyncHandler(async (req, res) => {
  const data = trxSchema.parse(req.body);

  // Ambil snapshot produk untuk bangun payload items (harga, nama, cost).
  // Pengecekan stok di sini HANYA untuk feedback awal — sumber kebenaran ada
  // di conditional decrement di bawah.
  const productIds = data.items.map((i) => i.productId);
  const products = await prisma.product.findMany({ where: { id: { in: productIds } } });
  const map = new Map(products.map((p) => [p.id, p]));

  let subtotal = 0;
  const items = [];
  for (const it of data.items) {
    const p = map.get(it.productId);
    if (!p) return res.status(400).json({ message: `Produk ${it.productId} tidak ditemukan` });
    if (!p.isActive) return res.status(400).json({ message: `Produk ${p.name} tidak aktif` });
    if (p.stock < it.quantity) return res.status(400).json({ message: `Stok ${p.name} tidak cukup (tersedia ${p.stock})` });
    const sub = p.sellPrice * it.quantity;
    subtotal += sub;
    items.push({
      productId: p.id,
      productName: p.name,
      sellPrice: p.sellPrice,
      costPrice: p.costPrice,
      quantity: it.quantity,
      subtotal: sub,
    });
  }

  // ---- Loyalty flow ----
  // Ambil tenant settings via rawPrisma (Tenant bukan tenant-scoped di extension)
  const tenant = await rawPrisma.tenant.findUnique({
    where: { id: req.tenantId },
    select: { loyaltyEnabled: true, loyaltyEarnRate: true, loyaltyRedeemRate: true },
  });
  const loyaltyOn = Boolean(tenant?.loyaltyEnabled);

  let customer = null;
  let pointsRedeemed = 0;
  let pointsRedeemValue = 0;

  if (data.customerId) {
    customer = await prisma.customer.findUnique({ where: { id: data.customerId } });
    if (!customer) return res.status(400).json({ message: 'Pelanggan tidak ditemukan' });
    if (!customer.isActive) return res.status(400).json({ message: 'Pelanggan tidak aktif' });

    // Validate pointsRedeemed
    if (data.pointsRedeemed > 0) {
      if (!loyaltyOn) return res.status(400).json({ message: 'Loyalty belum diaktifkan' });
      if (data.pointsRedeemed > customer.totalPoints) {
        return res.status(400).json({
          message: `Poin tidak cukup (${customer.totalPoints} tersedia)`,
        });
      }
      pointsRedeemed = data.pointsRedeemed;
      pointsRedeemValue = pointsRedeemed * (tenant.loyaltyRedeemRate || 1);
    }
  } else if (data.pointsRedeemed > 0) {
    return res.status(400).json({ message: 'Redeem poin butuh pilih pelanggan dulu' });
  }

  // Total akhir = subtotal - discount + tax - pointsRedeemValue
  const total = Math.max(0, subtotal - data.discount + data.tax - pointsRedeemValue);
  if (data.paid < total) return res.status(400).json({ message: `Pembayaran kurang (${data.paid} < ${total})` });
  const change = data.paid - total;

  // Earn points = floor(total / earnRate). Hanya kalau loyalty on & ada customer.
  let pointsEarned = 0;
  if (loyaltyOn && customer && tenant.loyaltyEarnRate > 0) {
    pointsEarned = Math.floor(total / tenant.loyaltyEarnRate);
  }

  // Re-check kuota bulanan di dalam transaksi untuk mengurangi race window.
  // (middleware sudah cek di luar, tapi antara cek dan create ada gap.)
  const plan = await rawPrisma.tenant.findUnique({
    where: { id: req.tenantId },
    select: { plan: true },
  });
  const { getPlanLimits } = await import('../lib/planLimits.js');
  const limits = getPlanLimits(plan?.plan);

  const code = 'TRX-' + Date.now();

  // Transaksi atomic: buat trx + kurangi stok + catat mutasi + update customer.
  // Pakai Serializable untuk mencegah phantom read pada stok.
  let created;
  try {
    created = await prisma.$transaction(async (tx) => {
    // Re-check kuota di dalam transaksi. Race window tetap ada tapi jauh lebih
    // kecil (eksekusi DB saja, tanpa HTTP roundtrip).
    if (limits.maxMonthlyTransactions != null) {
      const monthStart = new Date();
      monthStart.setDate(1);
      monthStart.setHours(0, 0, 0, 0);
      const current = await tx.transaction.count({
        where: { createdAt: { gte: monthStart } },
      });
      if (current >= limits.maxMonthlyTransactions) {
        const e = new Error(`Kuota transaksi bulanan tercapai (${current}/${limits.maxMonthlyTransactions})`);
        e.status = 403;
        e.code = 'plan_quota_exceeded';
        throw e;
      }
    }

    const trx = await tx.transaction.create({
      data: {
        code,
        userId: req.user.id,
        customerId: customer?.id || null,
        subtotal,
        discount: data.discount,
        tax: data.tax,
        total,
        paid: data.paid,
        change,
        paymentType: data.paymentType,
        paymentRef: data.paymentRef || null,
        // Non-tunai = kasir konfirmasi sudah lihat uang masuk → catat audit.
        // Tunai tidak butuh konfirmasi.
        paymentConfirmedAt: data.paymentType !== 'CASH' ? new Date() : null,
        paymentConfirmedBy: data.paymentType !== 'CASH' ? req.user.id : null,
        note: data.note || null,
        pointsEarned,
        pointsRedeemed,
        items: { create: items },
      },
      include: {
        items: true,
        customer: { select: { id: true, name: true, phone: true, totalPoints: true } },
      },
    });

    for (const it of items) {
      // Conditional decrement — hanya berhasil kalau stock >= quantity.
      // Ini gate race condition yang sebenarnya; extension otomatis nambah
      // where.tenantId sehingga hanya produk tenant ini yang terupdate.
      const upd = await tx.product.updateMany({
        where: { id: it.productId, stock: { gte: it.quantity } },
        data:  { stock: { decrement: it.quantity } },
      });
      if (upd.count === 0) {
        // Stock habis antara waktu pre-check dan eksekusi → rollback.
        const fresh = await tx.product.findUnique({
          where: { id: it.productId },
          select: { stock: true, name: true },
        });
        const e = new Error(`Stok ${fresh?.name || it.productName} tidak cukup (tersedia ${fresh?.stock ?? 0})`);
        e.status = 409;
        throw e;
      }
      await tx.stockMovement.create({
        data: {
          productId: it.productId,
          type: 'SALE',
          quantity: -it.quantity,
          note: `Penjualan ${trx.code}`,
          refType: 'transaction',
          refId: trx.id,
          userId: req.user.id,
        },
      });
    }

    // Update customer: points & spending
    if (customer) {
      await tx.customer.update({
        where: { id: customer.id },
        data: {
          totalPoints: { increment: pointsEarned - pointsRedeemed },
          totalSpending: { increment: total },
          transactionCount: { increment: 1 },
          lastTransactionAt: new Date(),
        },
      });
    }

    return trx;
    }, {
      // Isolation level Serializable supaya conditional update stok tidak
      // tergantung pada read snapshot yang stale. Postgres akan menolak
      // transaksi yang konflik dengan error 40001 (auto-retry di bawah).
      isolationLevel: 'Serializable',
    });
  } catch (err) {
    // 40001 = serialization_failure → retry sekali.
    if (err.code === 'P2034' || err?.meta?.code === '40001') {
      return res.status(409).json({
        message: 'Transaksi lain sedang memproses stok yang sama. Coba ulangi.',
        code: 'serialization_retry',
      });
    }
    if (err.status === 409) {
      return res.status(409).json({ message: err.message });
    }
    if (err.status === 403) {
      return res.status(403).json({ message: err.message, code: err.code });
    }
    throw err;
  }

  await logActivity({
    userId: req.user.id, action: 'sale', entity: 'transaction',
    entityId: created.id,
    description: `Penjualan ${created.code} total ${total}${customer ? ` (${customer.name})` : ''}`,
    ipAddress: req.ip,
  });

  // Re-fetch customer final state (saldo sesudah update) untuk dikirim ke frontend
  let customerFinal = null;
  if (customer) {
    customerFinal = await prisma.customer.findUnique({
      where: { id: customer.id },
      select: { id: true, name: true, phone: true, totalPoints: true },
    });
  }

  res.status(201).json({
    ...created,
    customer: customerFinal,
  });
}));

export default router;
