import { Router } from 'express';
import { z } from 'zod';
import prisma from '../lib/prisma.js';
import { authorize } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error.js';
import { logActivity } from '../lib/logger.js';
import { parsePagination, paginatedResponse } from '../lib/pagination.js';

const router = Router();

// Riwayat mutasi
router.get('/movements', asyncHandler(async (req, res) => {
  const { productId, type } = req.query;
  const where = {};
  if (productId) where.productId = parseInt(productId, 10);
  if (type) where.type = String(type);

  const { page, pageSize, skip, take } = parsePagination(req, { pageSize: 100, max: 500 });
  const [rows, total] = await Promise.all([
    prisma.stockMovement.findMany({
      where,
      include: { product: true, user: { select: { id: true, name: true, username: true } } },
      orderBy: { createdAt: 'desc' },
      skip, take,
    }),
    prisma.stockMovement.count({ where }),
  ]);

  if (!req.query.page && !req.query.pageSize && !req.query.paginated) {
    return res.json(rows);
  }
  res.json(paginatedResponse({ rows, total, page, pageSize }));
}));

const mutasiSchema = z.object({
  productId: z.number().int(),
  quantity: z.number().int().refine((n) => n !== 0, 'Qty tidak boleh 0'),
  type: z.enum(['IN', 'OUT', 'ADJUST']),
  note: z.string().optional().nullable(),
});

// Input stok masuk/keluar manual (admin & gudang).
//
// CRITICAL: jangan pernah baca stok lalu tulis nilai absolut — dua gudang yang
// adjust bersamaan akan saling menimpa. Pakai conditional { increment } supaya
// update atomic di DB.
router.post('/movement', authorize('admin', 'gudang'), asyncHandler(async (req, res) => {
  const data = mutasiSchema.parse(req.body);
  const product = await prisma.product.findUnique({ where: { id: data.productId } });
  if (!product) return res.status(404).json({ message: 'Produk tidak ditemukan' });

  // Normalisasi: IN -> positif, OUT -> negatif, ADJUST -> pakai tanda yg dikirim
  let qty = Math.abs(data.quantity);
  if (data.type === 'OUT') qty = -qty;
  if (data.type === 'ADJUST') qty = data.quantity;

  // Conditional update: decrement hanya boleh kalau hasil akhirnya tidak negatif.
  // Untuk qty positif (IN) selalu aman. Untuk qty negatif kita butuh gate
  // stock >= |qty|.
  let movement;
  try {
    movement = await prisma.$transaction(async (tx) => {
      if (qty < 0) {
        const upd = await tx.product.updateMany({
          where: { id: product.id, stock: { gte: -qty } },
          data:  { stock: { increment: qty } },
        });
        if (upd.count === 0) {
          const fresh = await tx.product.findUnique({
            where: { id: product.id }, select: { stock: true },
          });
          const e = new Error(`Stok tidak cukup (tersedia ${fresh?.stock ?? 0})`);
          e.status = 400;
          throw e;
        }
      } else {
        await tx.product.update({
          where: { id: product.id },
          data:  { stock: { increment: qty } },
        });
      }
      return tx.stockMovement.create({
        data: {
          productId: product.id,
          type: data.type,
          quantity: qty,
          note: data.note || null,
          refType: 'manual',
          userId: req.user.id,
        },
      });
    }, { isolationLevel: 'Serializable' });
  } catch (err) {
    if (err.status === 400) return res.status(400).json({ message: err.message });
    if (err.code === 'P2034' || err?.meta?.code === '40001') {
      return res.status(409).json({
        message: 'Ada mutasi lain yang bentrok. Coba ulangi.',
        code: 'serialization_retry',
      });
    }
    throw err;
  }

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
