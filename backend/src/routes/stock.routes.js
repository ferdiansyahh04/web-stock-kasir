import { Router } from 'express';
import { z } from 'zod';
import prisma from '../lib/prisma.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error.js';
import { logActivity } from '../lib/logger.js';

const router = Router();
router.use(authenticate);

// Riwayat mutasi
router.get('/movements', asyncHandler(async (req, res) => {
  const { productId, type, limit } = req.query;
  const where = {};
  if (productId) where.productId = parseInt(productId, 10);
  if (type) where.type = String(type);
  const movements = await prisma.stockMovement.findMany({
    where,
    include: { product: true, user: { select: { id: true, name: true, username: true } } },
    orderBy: { createdAt: 'desc' },
    take: limit ? parseInt(limit, 10) : 200,
  });
  res.json(movements);
}));

const mutasiSchema = z.object({
  productId: z.number().int(),
  quantity: z.number().int().refine((n) => n !== 0, 'Qty tidak boleh 0'),
  type: z.enum(['IN', 'OUT', 'ADJUST']),
  note: z.string().optional().nullable(),
});

// Input stok masuk/keluar manual (admin & gudang)
router.post('/movement', authorize('admin', 'gudang'), asyncHandler(async (req, res) => {
  const data = mutasiSchema.parse(req.body);
  const product = await prisma.product.findUnique({ where: { id: data.productId } });
  if (!product) return res.status(404).json({ message: 'Produk tidak ditemukan' });

  // Normalisasi: IN -> positif, OUT -> negatif, ADJUST -> pakai tanda yg dikirim
  let qty = Math.abs(data.quantity);
  if (data.type === 'OUT') qty = -qty;
  if (data.type === 'ADJUST') qty = data.quantity;

  const newStock = product.stock + qty;
  if (newStock < 0) return res.status(400).json({ message: 'Stok tidak cukup' });

  const [movement] = await prisma.$transaction([
    prisma.stockMovement.create({
      data: {
        productId: product.id,
        type: data.type,
        quantity: qty,
        note: data.note || null,
        refType: 'manual',
        userId: req.user.id,
      },
    }),
    prisma.product.update({
      where: { id: product.id },
      data: { stock: newStock },
    }),
  ]);

  await logActivity({
    userId: req.user.id,
    action: `stock_${data.type.toLowerCase()}`,
    entity: 'product',
    entityId: product.id,
    description: `${data.type} ${qty} ${product.unit} ${product.name}`,
    ipAddress: req.ip,
  });

  res.status(201).json(movement);
}));

// Ringkasan stok rendah
router.get('/low', asyncHandler(async (req, res) => {
  const all = await prisma.product.findMany({
    where: { isActive: true },
    include: { category: true },
    orderBy: { name: 'asc' },
  });
  res.json(all.filter((p) => p.stock <= p.minStock));
}));

export default router;
