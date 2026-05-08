import { Router } from 'express';
import { z } from 'zod';
import prisma from '../lib/prisma.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error.js';

const router = Router();
router.use(authenticate);

router.get('/', asyncHandler(async (req, res) => {
  const list = await prisma.supplier.findMany({ orderBy: { name: 'asc' } });
  res.json(list);
}));

const schema = z.object({
  name: z.string().min(1),
  contact: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
});

router.post('/', authorize('admin', 'gudang'), asyncHandler(async (req, res) => {
  const data = schema.parse(req.body);
  const s = await prisma.supplier.create({ data });
  res.status(201).json(s);
}));

router.put('/:id', authorize('admin', 'gudang'), asyncHandler(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const data = schema.partial().parse(req.body);
  const s = await prisma.supplier.update({ where: { id }, data });
  res.json(s);
}));

router.delete('/:id', authorize('admin'), asyncHandler(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  await prisma.supplier.delete({ where: { id } });
  res.json({ message: 'Supplier dihapus' });
}));

export default router;
