import { Router } from 'express';
import { z } from 'zod';
import prisma from '../lib/prisma.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error.js';

const router = Router();
router.use(authenticate);

router.get('/', asyncHandler(async (req, res) => {
  const categories = await prisma.category.findMany({
    orderBy: { name: 'asc' },
    include: { _count: { select: { products: true } } },
  });
  res.json(categories);
}));

const schema = z.object({ name: z.string().min(1) });

router.post('/', authorize('admin'), asyncHandler(async (req, res) => {
  const { name } = schema.parse(req.body);
  const c = await prisma.category.create({ data: { name } });
  res.status(201).json(c);
}));

router.put('/:id', authorize('admin'), asyncHandler(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const { name } = schema.parse(req.body);
  const c = await prisma.category.update({ where: { id }, data: { name } });
  res.json(c);
}));

router.delete('/:id', authorize('admin'), asyncHandler(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const count = await prisma.product.count({ where: { categoryId: id } });
  if (count > 0) return res.status(400).json({ message: 'Kategori masih dipakai produk' });
  await prisma.category.delete({ where: { id } });
  res.json({ message: 'Kategori dihapus' });
}));

export default router;
