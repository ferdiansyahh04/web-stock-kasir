import { Router } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import prisma from '../lib/prisma.js';
import { asyncHandler } from '../middleware/error.js';
import { authenticate } from '../middleware/auth.js';
import { logActivity } from '../lib/logger.js';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { message: 'Terlalu banyak percobaan login, coba lagi nanti' },
});

const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

router.post('/login', loginLimiter, asyncHandler(async (req, res) => {
  const { username, password } = loginSchema.parse(req.body);
  const user = await prisma.user.findUnique({ where: { username } });
  if (!user || !user.isActive) {
    return res.status(401).json({ message: 'Username atau password salah' });
  }
  const ok = await bcrypt.compare(password, user.password);
  if (!ok) return res.status(401).json({ message: 'Username atau password salah' });

  const token = jwt.sign(
    { id: user.id, username: user.username, role: user.role, name: user.name },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '8h' }
  );

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLogin: new Date() },
  });

  await logActivity({
    userId: user.id,
    action: 'login',
    description: `${user.username} login`,
    ipAddress: req.ip,
  });

  res.json({
    token,
    user: {
      id: user.id,
      name: user.name,
      username: user.username,
      role: user.role,
      mustChangePwd: user.mustChangePwd,
    },
  });
}));

router.get('/me', authenticate, asyncHandler(async (req, res) => {
  const u = await prisma.user.findUnique({
    where: { id: req.user.id },
    select: { id: true, name: true, username: true, role: true, phone: true, mustChangePwd: true, isActive: true },
  });
  if (!u) return res.status(404).json({ message: 'User tidak ditemukan' });
  res.json(u);
}));

const changePwdSchema = z.object({
  oldPassword: z.string().min(1),
  newPassword: z.string().min(6),
});

router.post('/change-password', authenticate, asyncHandler(async (req, res) => {
  const { oldPassword, newPassword } = changePwdSchema.parse(req.body);
  const user = await prisma.user.findUnique({ where: { id: req.user.id } });
  if (!user) return res.status(404).json({ message: 'User tidak ditemukan' });
  const ok = await bcrypt.compare(oldPassword, user.password);
  if (!ok) return res.status(400).json({ message: 'Password lama salah' });

  const hash = await bcrypt.hash(newPassword, parseInt(process.env.BCRYPT_ROUNDS || '10', 10));
  await prisma.user.update({
    where: { id: user.id },
    data: { password: hash, mustChangePwd: false },
  });

  await logActivity({
    userId: user.id,
    action: 'change_password',
    description: `${user.username} ganti password`,
    ipAddress: req.ip,
  });

  res.json({ message: 'Password berhasil diubah' });
}));

export default router;
