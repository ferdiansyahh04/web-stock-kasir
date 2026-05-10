import { Router } from 'express';
import { z } from 'zod';
import prisma, { rawPrisma } from '../lib/prisma.js';
import { authorize } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error.js';
import { logActivity } from '../lib/logger.js';
import { ensureUnderQuota } from '../middleware/planGate.js';

const router = Router();

router.get('/', asyncHandler(async (req, res) => {
  const { from, to, userId, customerId, limit } = req.query;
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

  const list = await prisma.transaction.findMany({
    where,
    include: {
      user: { select: { id: true, name: true, username: true } },
      customer: { select: { id: true, name: true, phone: true } },
      items: true,
    },
    orderBy: { createdAt: 'desc' },
    take: limit ? parseInt(limit, 10) : 100,
  });
  res.json(list);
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
  note: z.string().optional().nullable(),
  customerId: z.number().int().positive().optional().nullable(),
  pointsRedeemed: z.number().int().nonnegative().default(0),
});

// Buat transaksi (admin & kasir)
router.post('/', authorize('admin', 'kasir'), ensureUnderQuota('transaction_monthly'), asyncHandler(async (req, res) => {
  const data = trxSchema.parse(req.body);

  // Ambil produk, validasi stok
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

  const code = 'TRX-' + Date.now();

  // Transaksi atomic: buat trx + kurangi stok + catat mutasi + update customer
  const created = await prisma.$transaction(async (tx) => {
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
      await tx.product.update({
        where: { id: it.productId },
        data: { stock: { decrement: it.quantity } },
      });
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
  });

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
