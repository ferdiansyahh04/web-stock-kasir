// Platform admin endpoints (/api/platform/*).
// Hanya dipakai oleh super-admin operator SaaS di domain admin.<basedomain>.
// Tidak ada tenantContext — semua query pakai rawPrisma.

import { Router } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { rawPrisma } from '../lib/prisma.js';
import { asyncHandler } from '../middleware/error.js';
import { platformAuthenticate, ensureActivePlatformAdmin } from '../middleware/platformAuth.js';
import { invalidateTenant } from '../lib/tenantCache.js';
import { runSubscriptionJob } from '../lib/billingCron.js';

const router = Router();

// ---------- LOGIN ----------
const loginLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  message: { message: 'Terlalu banyak percobaan, coba lagi nanti.' },
});

const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

router.post('/auth/login', loginLimiter, asyncHandler(async (req, res) => {
  const { username, password } = loginSchema.parse(req.body);
  const admin = await rawPrisma.platformAdmin.findUnique({
    where: { username: username.toLowerCase() },
  });
  if (!admin || !admin.isActive) {
    return res.status(401).json({ message: 'Username atau password salah' });
  }
  const ok = await bcrypt.compare(password, admin.password);
  if (!ok) return res.status(401).json({ message: 'Username atau password salah' });

  const token = jwt.sign(
    {
      type: 'platform',
      id: admin.id,
      username: admin.username,
      name: admin.name,
      role: admin.role,
    },
    process.env.JWT_SECRET,
    { expiresIn: '8h' }
  );

  await rawPrisma.platformAdmin.update({
    where: { id: admin.id },
    data: { lastLogin: new Date() },
  });

  res.json({
    token,
    admin: {
      id: admin.id,
      username: admin.username,
      name: admin.name,
      role: admin.role,
      email: admin.email,
    },
  });
}));

router.get('/auth/me', platformAuthenticate, asyncHandler(async (req, res) => {
  const admin = await rawPrisma.platformAdmin.findUnique({
    where: { id: req.platformAdmin.id },
    select: { id: true, username: true, name: true, role: true, email: true, isActive: true },
  });
  if (!admin) return res.status(404).json({ message: 'Admin tidak ditemukan' });
  res.json(admin);
}));

// ---------- GANTI PASSWORD ----------
const changePwdSchema = z.object({
  oldPassword: z.string().min(1),
  newPassword: z.string().min(8, 'Password minimal 8 karakter').max(72),
});

router.post('/auth/change-password', platformAuthenticate, asyncHandler(async (req, res) => {
  const { oldPassword, newPassword } = changePwdSchema.parse(req.body);
  if (oldPassword === newPassword) {
    return res.status(400).json({ message: 'Password baru tidak boleh sama dengan yang lama' });
  }

  const admin = await rawPrisma.platformAdmin.findUnique({
    where: { id: req.platformAdmin.id },
  });
  if (!admin) return res.status(404).json({ message: 'Admin tidak ditemukan' });

  const ok = await bcrypt.compare(oldPassword, admin.password);
  if (!ok) return res.status(400).json({ message: 'Password lama salah' });

  const hash = await bcrypt.hash(newPassword, 10);
  await rawPrisma.platformAdmin.update({
    where: { id: admin.id },
    data: { password: hash },
  });

  // Audit log
  await rawPrisma.platformAction.create({
    data: {
      adminId: admin.id,
      action: 'change_password',
      ipAddress: req.ip,
    },
  });

  res.json({ message: 'Password berhasil diubah. Silakan login ulang.' });
}));

// Semua endpoint di bawah butuh admin aktif
router.use(platformAuthenticate, ensureActivePlatformAdmin);

// ---------- DASHBOARD STATS ----------
router.get('/stats', asyncHandler(async (req, res) => {
  const now = new Date();
  const thirtyDaysAgo = new Date(now);
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const [
    totalTenants,
    activeTenants,
    trialTenants,
    suspendedTenants,
    newTenantsLast30d,
    totalUsers,
    totalProducts,
    totalTransactions,
  ] = await Promise.all([
    rawPrisma.tenant.count(),
    rawPrisma.tenant.count({ where: { status: 'ACTIVE' } }),
    rawPrisma.tenant.count({ where: { status: 'TRIAL' } }),
    rawPrisma.tenant.count({ where: { status: 'SUSPENDED' } }),
    rawPrisma.tenant.count({ where: { createdAt: { gte: thirtyDaysAgo } } }),
    rawPrisma.user.count(),
    rawPrisma.product.count(),
    rawPrisma.transaction.count(),
  ]);

  res.json({
    tenants: {
      total: totalTenants,
      active: activeTenants,
      trial: trialTenants,
      suspended: suspendedTenants,
      newLast30d: newTenantsLast30d,
    },
    usage: {
      totalUsers,
      totalProducts,
      totalTransactions,
    },
  });
}));

// ---------- LIST TENANT ----------
router.get('/tenants', asyncHandler(async (req, res) => {
  const q = String(req.query.q || '').trim();
  const status = String(req.query.status || '').trim();
  const page = Math.max(1, parseInt(req.query.page || '1', 10));
  const pageSize = Math.min(100, Math.max(10, parseInt(req.query.pageSize || '20', 10)));

  const where = {};
  if (status && ['TRIAL', 'ACTIVE', 'SUSPENDED', 'CANCELLED'].includes(status)) {
    where.status = status;
  }
  if (q) {
    where.OR = [
      { slug: { contains: q, mode: 'insensitive' } },
      { name: { contains: q, mode: 'insensitive' } },
      { contactEmail: { contains: q, mode: 'insensitive' } },
    ];
  }

  const [rows, total] = await Promise.all([
    rawPrisma.tenant.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true, slug: true, name: true, status: true, plan: true,
        trialEndsAt: true, contactEmail: true, contactPhone: true, createdAt: true,
        _count: { select: { users: true, products: true, transactions: true } },
      },
    }),
    rawPrisma.tenant.count({ where }),
  ]);

  res.json({ rows, total, page, pageSize });
}));

// ---------- DETAIL TENANT ----------
router.get('/tenants/:id', asyncHandler(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const tenant = await rawPrisma.tenant.findUnique({
    where: { id },
    include: {
      _count: { select: { users: true, products: true, transactions: true, activityLogs: true } },
    },
  });
  if (!tenant) return res.status(404).json({ message: 'Tenant tidak ditemukan' });

  // 5 transaksi terakhir untuk indikator aktivitas
  const lastTrx = await rawPrisma.transaction.findMany({
    where: { tenantId: id },
    orderBy: { createdAt: 'desc' },
    take: 5,
    select: { code: true, total: true, createdAt: true },
  });

  // Total sales all-time (proxy untuk revenue indicator)
  const agg = await rawPrisma.transaction.aggregate({
    where: { tenantId: id },
    _sum: { total: true },
  });

  res.json({ ...tenant, lastTrx, totalSalesAllTime: agg._sum.total || 0 });
}));

// ---------- AKSI TENANT ----------
async function logAction(req, { action, tenantId, metadata }) {
  await rawPrisma.platformAction.create({
    data: {
      adminId: req.platformAdmin.id,
      action,
      tenantId: tenantId || null,
      metadata: metadata ? JSON.stringify(metadata) : null,
      ipAddress: req.ip,
    },
  });
}

router.post('/tenants/:id/suspend', asyncHandler(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const tenant = await rawPrisma.tenant.update({
    where: { id },
    data: { status: 'SUSPENDED' },
  });
  invalidateTenant(tenant.id);
  invalidateTenant(tenant.slug);
  await logAction(req, { action: 'suspend_tenant', tenantId: id });
  res.json(tenant);
}));

router.post('/tenants/:id/reactivate', asyncHandler(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  // Kalau trial sudah lewat, naikkan ke ACTIVE (asumsi paid).
  // Kalau masih di periode trial, balikin ke TRIAL.
  const current = await rawPrisma.tenant.findUnique({ where: { id } });
  if (!current) return res.status(404).json({ message: 'Tidak ditemukan' });

  const nowActive = current.trialEndsAt && current.trialEndsAt < new Date() ? 'ACTIVE' : 'TRIAL';
  const tenant = await rawPrisma.tenant.update({
    where: { id },
    data: { status: nowActive },
  });
  invalidateTenant(tenant.id);
  invalidateTenant(tenant.slug);
  await logAction(req, { action: 'reactivate_tenant', tenantId: id, metadata: { newStatus: nowActive } });
  res.json(tenant);
}));

const extendSchema = z.object({ days: z.number().int().min(1).max(365) });

router.post('/tenants/:id/extend-trial', asyncHandler(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const { days } = extendSchema.parse(req.body);
  const current = await rawPrisma.tenant.findUnique({ where: { id } });
  if (!current) return res.status(404).json({ message: 'Tidak ditemukan' });

  const base = current.trialEndsAt && current.trialEndsAt > new Date() ? current.trialEndsAt : new Date();
  const newEnd = new Date(base);
  newEnd.setDate(newEnd.getDate() + days);

  const tenant = await rawPrisma.tenant.update({
    where: { id },
    data: {
      trialEndsAt: newEnd,
      // Kalau sebelumnya status CANCELLED/SUSPENDED tetap, tidak auto-aktifkan.
      status: current.status === 'SUSPENDED' || current.status === 'CANCELLED' ? current.status : 'TRIAL',
    },
  });
  invalidateTenant(tenant.id);
  invalidateTenant(tenant.slug);
  await logAction(req, { action: 'extend_trial', tenantId: id, metadata: { days, newEnd: newEnd.toISOString() } });
  res.json(tenant);
}));

const planSchema = z.object({ plan: z.enum(['TRIAL', 'FREE', 'PRO']) });

router.post('/tenants/:id/plan', asyncHandler(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const { plan } = planSchema.parse(req.body);
  const tenant = await rawPrisma.tenant.update({
    where: { id },
    data: {
      plan,
      // Kalau upgrade ke PRO/FREE, auto-aktifkan status jadi ACTIVE.
      status: plan === 'TRIAL' ? 'TRIAL' : 'ACTIVE',
    },
  });
  invalidateTenant(tenant.id);
  invalidateTenant(tenant.slug);
  await logAction(req, { action: 'update_plan', tenantId: id, metadata: { plan } });
  res.json(tenant);
}));

// ---- AUDIT LOG ----
router.get('/actions', asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page || '1', 10));
  const pageSize = Math.min(100, Math.max(10, parseInt(req.query.pageSize || '50', 10)));
  const [rows, total] = await Promise.all([
    rawPrisma.platformAction.findMany({
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        admin: { select: { username: true, name: true } },
      },
    }),
    rawPrisma.platformAction.count(),
  ]);

  // Ambil nama tenant untuk tiap action (pakai inList query sekali)
  const tenantIds = [...new Set(rows.map((r) => r.tenantId).filter(Boolean))];
  const tenants = await rawPrisma.tenant.findMany({
    where: { id: { in: tenantIds } },
    select: { id: true, slug: true, name: true },
  });
  const tenantMap = Object.fromEntries(tenants.map((t) => [t.id, t]));

  res.json({
    rows: rows.map((r) => ({ ...r, tenant: r.tenantId ? tenantMap[r.tenantId] || null : null })),
    total, page, pageSize,
  });
}));

// ---- CRON / MAINTENANCE ----
// Trigger subscription job manual (untuk testing atau force-sync setelah intervensi manual).
router.post('/cron/run-subscription-job', asyncHandler(async (req, res) => {
  const summary = await runSubscriptionJob();
  await logAction(req, { action: 'run_subscription_job', metadata: summary });
  res.json({ message: 'Subscription job dijalankan', summary });
}));

export default router;
