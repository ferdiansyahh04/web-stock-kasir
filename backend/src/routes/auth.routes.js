import { Router } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import tenantPrisma, { rawPrisma } from '../lib/prisma.js';
import { asyncHandler } from '../middleware/error.js';
import { authenticate } from '../middleware/auth.js';
import { logActivity } from '../lib/logger.js';
import { getTenantBySlug } from '../lib/tenantCache.js';
import { normalizeSlug } from '../lib/slug.js';

const router = Router();

// Rate limit login: 10/15menit, composite key = ip:slug supaya salah satu tenant
// tidak memblokir tenant lain dari IP yang sama (office sharing).
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyGenerator: (req) => `${req.ip}:${String(req.body?.slug || '').toLowerCase()}`,
  message: { message: 'Terlalu banyak percobaan login, coba lagi nanti' },
});

const loginSchema = z.object({
  slug: z.string().min(1, 'Kode toko wajib diisi'),
  username: z.string().min(1),
  password: z.string().min(1),
});

router.post('/login', loginLimiter, asyncHandler(async (req, res) => {
  const { slug: rawSlug, username, password } = loginSchema.parse(req.body);
  const slug = normalizeSlug(rawSlug);

  const tenant = await getTenantBySlug(slug);
  // Generic 401 untuk hindari enumerasi slug.
  if (!tenant || tenant.status === 'CANCELLED') {
    return res.status(401).json({ message: 'Kode toko, username, atau password salah' });
  }

  const user = await rawPrisma.user.findFirst({
    where: { tenantId: tenant.id, username: username.toLowerCase() },
  });
  if (!user || !user.isActive) {
    return res.status(401).json({ message: 'Kode toko, username, atau password salah' });
  }

  const ok = await bcrypt.compare(password, user.password);
  if (!ok) return res.status(401).json({ message: 'Kode toko, username, atau password salah' });

  const token = jwt.sign(
    {
      id: user.id,
      username: user.username,
      role: user.role,
      name: user.name,
      tenantId: tenant.id,
      tenantSlug: tenant.slug,
    },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '12h' }
  );

  await rawPrisma.user.update({
    where: { id: user.id },
    data: { lastLogin: new Date() },
  });

  await logActivity({
    tenantId: tenant.id,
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
    tenant: {
      id: tenant.id,
      slug: tenant.slug,
      name: tenant.name,
      status: tenant.status,
      plan: tenant.plan,
      trialEndsAt: tenant.trialEndsAt,
      receiptAddress: tenant.receiptAddress,
      receiptPhone: tenant.receiptPhone,
      receiptFooter: tenant.receiptFooter,
      receiptPaper: tenant.receiptPaper,
    },
  });
}));

router.get('/me', authenticate, asyncHandler(async (req, res) => {
  const u = await tenantPrisma.user.findUnique({
    where: { id: req.user.id },
    select: {
      id: true, name: true, username: true, role: true, phone: true,
      mustChangePwd: true, isActive: true,
      tenant: {
        select: {
          id: true, slug: true, name: true, status: true, plan: true, trialEndsAt: true,
          receiptAddress: true, receiptPhone: true, receiptFooter: true, receiptPaper: true,
        },
      },
    },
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
  const user = await tenantPrisma.user.findUnique({ where: { id: req.user.id } });
  if (!user) return res.status(404).json({ message: 'User tidak ditemukan' });
  const ok = await bcrypt.compare(oldPassword, user.password);
  if (!ok) return res.status(400).json({ message: 'Password lama salah' });

  const hash = await bcrypt.hash(newPassword, parseInt(process.env.BCRYPT_ROUNDS || '10', 10));
  await tenantPrisma.user.update({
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
