import { Router } from 'express';
import { z } from 'zod';
import prisma from '../lib/prisma.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error.js';
import { logActivity } from '../lib/logger.js';

const router = Router();
router.use(authenticate);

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
router.post('/', authorize('admin'), asyncHandler(async (req, res) => {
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

export default router;
