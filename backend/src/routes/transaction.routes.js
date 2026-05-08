import { Router } from 'express';
import { z } from 'zod';
import prisma from '../lib/prisma.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error.js';
import { logActivity } from '../lib/logger.js';

const router = Router();
router.use(authenticate);

router.get('/', asyncHandler(async (req, res) => {
  const { from, to, userId, limit } = req.query;
  const where = {};
  if (from || to) {
    where.createdAt = {};
    if (from) where.createdAt.gte = new Date(String(from));
    if (to) where.createdAt.lte = new Date(String(to));
  }
  if (userId) where.userId = parseInt(userId, 10);

  // Kasir hanya lihat transaksi sendiri
  if (req.user.role === 'kasir') where.userId = req.user.id;

  const list = await prisma.transaction.findMany({
    where,
    include: {
      user: { select: { id: true, name: true, username: true } },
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
});

// Buat transaksi (admin & kasir)
router.post('/', authorize('admin', 'kasir'), asyncHandler(async (req, res) => {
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

  const total = Math.max(0, subtotal - data.discount + data.tax);
  if (data.paid < total) return res.status(400).json({ message: `Pembayaran kurang (${data.paid} < ${total})` });
  const change = data.paid - total;
  const code = 'TRX-' + Date.now();

  // Transaksi atomic: buat trx + kurangi stok + catat mutasi
  const created = await prisma.$transaction(async (tx) => {
    const trx = await tx.transaction.create({
      data: {
        code,
        userId: req.user.id,
        subtotal,
        discount: data.discount,
        tax: data.tax,
        total,
        paid: data.paid,
        change,
        paymentType: data.paymentType,
        note: data.note || null,
        items: { create: items },
      },
      include: { items: true },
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
    return trx;
  });

  await logActivity({
    userId: req.user.id, action: 'sale', entity: 'transaction',
    entityId: created.id, description: `Penjualan ${created.code} total ${total}`,
    ipAddress: req.ip,
  });

  res.status(201).json(created);
}));

export default router;
