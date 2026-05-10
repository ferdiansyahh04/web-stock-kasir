import { Router } from 'express';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import prisma from '../lib/prisma.js';
import { authorize } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error.js';
import { logActivity } from '../lib/logger.js';
import { ensureUnderQuota, ensureAllowedUserRole } from '../middleware/planGate.js';

const router = Router();

const userSelect = {
  id: true, name: true, username: true, role: true, phone: true,
  isActive: true, mustChangePwd: true, lastLogin: true, createdAt: true,
};

const createSchema = z.object({
  name: z.string().min(1),
  username: z.string().min(3).regex(/^[a-zA-Z0-9_]+$/),
  password: z.string().min(6),
  role: z.enum(['admin', 'kasir', 'gudang']),
  phone: z.string().optional().nullable(),
});

const updateSchema = z.object({
  name: z.string().min(1).optional(),
  role: z.enum(['admin', 'kasir', 'gudang']).optional(),
  phone: z.string().optional().nullable(),
  isActive: z.boolean().optional(),
});

// List (admin)
router.get('/', authorize('admin'), asyncHandler(async (req, res) => {
  const users = await prisma.user.findMany({
    orderBy: { id: 'asc' },
    select: userSelect,
  });
  res.json(users);
}));

// Create (admin)
router.post('/', authorize('admin'), ensureUnderQuota('user'), ensureAllowedUserRole(), asyncHandler(async (req, res) => {
  const data = createSchema.parse(req.body);
  const hash = await bcrypt.hash(data.password, parseInt(process.env.BCRYPT_ROUNDS || '10', 10));
  const user = await prisma.user.create({
    data: {
      name: data.name,
      username: data.username,
      password: hash,
      role: data.role,
      phone: data.phone || null,
      mustChangePwd: true,
      createdById: req.user.id,
    },
    select: userSelect,
  });
  await logActivity({ userId: req.user.id, action: 'create_user', entity: 'user', entityId: user.id, description: `Buat user ${user.username}`, ipAddress: req.ip });
  res.status(201).json(user);
}));

// Update (admin)
router.put('/:id', authorize('admin'), ensureAllowedUserRole(), asyncHandler(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const data = updateSchema.parse(req.body);
  const user = await prisma.user.update({
    where: { id },
    data,
    select: userSelect,
  });
  await logActivity({ userId: req.user.id, action: 'update_user', entity: 'user', entityId: id, description: `Ubah user ${user.username}`, ipAddress: req.ip });
  res.json(user);
}));

// Reset password (admin)
const resetSchema = z.object({ newPassword: z.string().min(6) });
router.post('/:id/reset-password', authorize('admin'), asyncHandler(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const { newPassword } = resetSchema.parse(req.body);
  const hash = await bcrypt.hash(newPassword, parseInt(process.env.BCRYPT_ROUNDS || '10', 10));
  await prisma.user.update({
    where: { id },
    data: { password: hash, mustChangePwd: true },
  });
  await logActivity({ userId: req.user.id, action: 'reset_password', entity: 'user', entityId: id, description: `Reset password user ${id}`, ipAddress: req.ip });
  res.json({ message: 'Password direset, user akan diminta ganti saat login' });
}));

// Toggle aktif (admin)
router.post('/:id/toggle-active', authorize('admin'), asyncHandler(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  if (id === req.user.id) return res.status(400).json({ message: 'Tidak bisa nonaktifkan akun sendiri' });
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) return res.status(404).json({ message: 'User tidak ditemukan' });
  const updated = await prisma.user.update({
    where: { id },
    data: { isActive: !user.isActive },
    select: userSelect,
  });
  await logActivity({ userId: req.user.id, action: 'toggle_active', entity: 'user', entityId: id, description: `${updated.isActive ? 'Aktifkan' : 'Nonaktifkan'} user ${updated.username}`, ipAddress: req.ip });
  res.json(updated);
}));

export default router;
