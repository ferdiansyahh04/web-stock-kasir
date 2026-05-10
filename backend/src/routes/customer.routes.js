import { Router } from 'express';
import { z } from 'zod';
import prisma from '../lib/prisma.js';
import { authorize } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error.js';
import { logActivity } from '../lib/logger.js';

const router = Router();

// Normalisasi phone: hapus spasi/strip, keep digits + leading '+'
function normalizePhone(phone) {
  if (!phone) return '';
  return String(phone).replace(/[^0-9+]/g, '');
}

const customerSchema = z.object({
  name: z.string().min(1).max(100),
  phone: z.string().min(6).max(20),
  email: z.string().email().optional().nullable(),
  address: z.string().max(200).optional().nullable(),
  notes: z.string().max(500).optional().nullable(),
});

// GET list + search
router.get('/', asyncHandler(async (req, res) => {
  const { q, limit } = req.query;
  const where = { isActive: true };
  if (q) {
    const qs = String(q).trim();
    where.OR = [
      { name:  { contains: qs, mode: 'insensitive' } },
      { phone: { contains: normalizePhone(qs) } },
      { email: { contains: qs, mode: 'insensitive' } },
    ];
  }
  const list = await prisma.customer.findMany({
    where,
    orderBy: [{ lastTransactionAt: 'desc' }, { name: 'asc' }],
    take: limit ? parseInt(limit, 10) : 500,
  });
  res.json(list);
}));

// GET by phone (cepat untuk POS)
router.get('/by-phone/:phone', asyncHandler(async (req, res) => {
  const phone = normalizePhone(req.params.phone);
  const customer = await prisma.customer.findFirst({ where: { phone, isActive: true } });
  if (!customer) return res.status(404).json({ message: 'Pelanggan tidak ditemukan' });
  res.json(customer);
}));

// GET detail
router.get('/:id', asyncHandler(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const customer = await prisma.customer.findUnique({
    where: { id },
    include: {
      transactions: {
        take: 10,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true, code: true, total: true, pointsEarned: true,
          pointsRedeemed: true, createdAt: true,
        },
      },
    },
  });
  if (!customer) return res.status(404).json({ message: 'Pelanggan tidak ditemukan' });
  res.json(customer);
}));

// POST create (admin & kasir)
router.post('/', authorize('admin', 'kasir'), asyncHandler(async (req, res) => {
  const data = customerSchema.parse(req.body);
  const phone = normalizePhone(data.phone);
  const customer = await prisma.customer.create({
    data: {
      name: data.name.trim(),
      phone,
      email: data.email || null,
      address: data.address || null,
      notes: data.notes || null,
    },
  });

  await logActivity({
    userId: req.user.id,
    action: 'create_customer',
    entity: 'customer',
    entityId: customer.id,
    description: `Tambah pelanggan ${customer.name} (${customer.phone})`,
    ipAddress: req.ip,
  });

  res.status(201).json(customer);
}));

// PUT update (admin & kasir)
router.put('/:id', authorize('admin', 'kasir'), asyncHandler(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const data = customerSchema.partial().parse(req.body);
  if (data.phone) data.phone = normalizePhone(data.phone);
  const customer = await prisma.customer.update({
    where: { id },
    data,
  });
  await logActivity({
    userId: req.user.id,
    action: 'update_customer',
    entity: 'customer',
    entityId: id,
    description: `Ubah data pelanggan ${customer.name}`,
    ipAddress: req.ip,
  });
  res.json(customer);
}));

// DELETE (soft delete, admin only)
router.delete('/:id', authorize('admin'), asyncHandler(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  await prisma.customer.update({ where: { id }, data: { isActive: false } });
  await logActivity({
    userId: req.user.id,
    action: 'delete_customer',
    entity: 'customer',
    entityId: id,
    description: `Nonaktifkan pelanggan`,
    ipAddress: req.ip,
  });
  res.json({ message: 'Pelanggan dinonaktifkan' });
}));

export default router;
