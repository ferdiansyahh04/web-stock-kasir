import { Router } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import tenantPrisma, { rawPrisma } from '../lib/prisma.js';
import { asyncHandler } from '../middleware/error.js';
import { authenticate } from '../middleware/auth.js';
import { logActivity } from '../lib/logger.js';
import { getTenantBySlug, getTenantById } from '../lib/tenantCache.js';
import { normalizeSlug } from '../lib/slug.js';
import { setUploadsCookie, clearUploadsCookie } from '../middleware/uploadGuard.js';
import { validatePassword } from '../lib/passwordPolicy.js';
import {
  issueRefreshTokenForLogin,
  rotateRefreshToken,
  revokeToken,
  revokeFamily,
  findByRawToken,
  setRefreshCookie,
  clearRefreshCookie,
  readRefreshCookie,
} from '../lib/refreshToken.js';

const router = Router();

// =============================================================================
// SEC9: Per-account lockout policy.
// =============================================================================
const MAX_FAILED_ATTEMPTS = parseInt(process.env.LOGIN_MAX_FAILS || '8', 10);
const LOCKOUT_MINUTES     = parseInt(process.env.LOGIN_LOCKOUT_MIN || '15', 10);

// SEC6: Access token sekarang pendek (15 menit default). RT yg long-lived.
const ACCESS_TTL = process.env.JWT_EXPIRES_IN || '15m';

// Generic 401 message untuk semua kegagalan login.
const GENERIC_401 = { message: 'Kode toko, username, atau password salah' };

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyGenerator: (req) => `${req.ip}:${String(req.body?.slug || '').toLowerCase()}`,
  message: { message: 'Terlalu banyak percobaan login, coba lagi nanti' },
});

const refreshLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30, // ≥ jumlah tab yang masuk akal × refresh per session
  keyGenerator: (req) => req.ip,
  message: { message: 'Terlalu banyak refresh, coba lagi sebentar' },
});

const loginSchema = z.object({
  slug: z.string().min(1, 'Kode toko wajib diisi'),
  username: z.string().min(1),
  password: z.string().min(1),
});

// =============================================================================
// Helpers
// =============================================================================

function buildAccessToken(user, tenant) {
  return jwt.sign(
    {
      id: user.id,
      username: user.username,
      role: user.role,
      name: user.name,
      tenantId: tenant.id,
      tenantSlug: tenant.slug,
    },
    process.env.JWT_SECRET,
    { expiresIn: ACCESS_TTL }
  );
}

function tenantPublicView(tenant) {
  return {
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
  };
}

function userPublicView(user) {
  return {
    id: user.id,
    name: user.name,
    username: user.username,
    role: user.role,
    mustChangePwd: user.mustChangePwd,
  };
}

// SEC6: CSRF defense untuk endpoint refresh.
//
// Refresh token cookie pakai SameSite=Lax — browser modern tidak kirim cookie
// untuk top-level navigation cross-site dengan POST, jadi ini sudah block CSRF
// klasik. Tapi kita add Origin/Referer check sebagai defense-in-depth untuk
// browser lawas + tooling otomatis (puppeteer extension dll).
function checkOrigin(req) {
  const origin = req.headers.origin || '';
  const referer = req.headers.referer || '';
  const baseDomain = (process.env.APP_BASE_DOMAIN || '').toLowerCase();
  const allowed = (process.env.CORS_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean);

  // Same-origin: kalau request datang tanpa Origin (server-to-server / curl /
  // mobile app native), terima saja — RT cookie sudah constraint by Path.
  if (!origin && !referer) return true;

  const tryHost = (urlString) => {
    if (!urlString) return null;
    try { return new URL(urlString).hostname.toLowerCase(); } catch { return null; }
  };

  const host = tryHost(origin) || tryHost(referer);
  if (!host) return false;

  if (allowed.some((u) => tryHost(u) === host)) return true;
  if (baseDomain && (host === baseDomain || host.endsWith('.' + baseDomain))) return true;
  return false;
}

// =============================================================================
// POST /auth/login
// =============================================================================
router.post('/login', loginLimiter, asyncHandler(async (req, res) => {
  const { slug: rawSlug, username, password } = loginSchema.parse(req.body);
  const slug = normalizeSlug(rawSlug);

  const tenant = await getTenantBySlug(slug);
  if (!tenant || tenant.status === 'CANCELLED') {
    return res.status(401).json(GENERIC_401);
  }

  const user = await rawPrisma.user.findFirst({
    where: { tenantId: tenant.id, username: username.toLowerCase() },
  });
  if (!user || !user.isActive) {
    return res.status(401).json(GENERIC_401);
  }

  // SEC9: lockout
  if (user.lockoutUntil && user.lockoutUntil > new Date()) {
    req.log.warn({
      tenantId: tenant.id, userId: user.id, lockoutUntil: user.lockoutUntil,
    }, '[login] blocked: account locked');
    return res.status(401).json(GENERIC_401);
  }

  const ok = await bcrypt.compare(password, user.password);
  if (!ok) {
    const nextAttempts = (user.failedLoginAttempts || 0) + 1;
    const update = { failedLoginAttempts: nextAttempts };
    if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
      update.lockoutUntil = new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000);
      update.failedLoginAttempts = 0;
      req.log.warn({ tenantId: tenant.id, userId: user.id, until: update.lockoutUntil }, '[login] account locked');
      logActivity({
        tenantId: tenant.id,
        userId: user.id,
        action: 'login_locked',
        description: `${user.username} terkunci ${LOCKOUT_MINUTES} menit (gagal ${MAX_FAILED_ATTEMPTS}x)`,
        ipAddress: req.ip,
      }).catch(() => {});
    }
    await rawPrisma.user.update({ where: { id: user.id }, data: update });
    return res.status(401).json(GENERIC_401);
  }

  // SEC8: bcrypt rotate (background)
  const targetRounds = parseInt(process.env.BCRYPT_ROUNDS || '10', 10);
  let storedRounds = 0;
  try { storedRounds = bcrypt.getRounds(user.password); } catch { /* malformed */ }
  if (storedRounds && storedRounds < targetRounds) {
    bcrypt.hash(password, targetRounds).then((newHash) =>
      rawPrisma.user.update({ where: { id: user.id }, data: { password: newHash } })
    ).catch((e) => req.log.warn({ err: e }, '[login] bcrypt rotate gagal'));
  }
  await rawPrisma.user.update({
    where: { id: user.id },
    data: { lastLogin: new Date(), failedLoginAttempts: 0, lockoutUntil: null },
  });

  // SEC6: bikin refresh token + cookie httpOnly
  const rt = await issueRefreshTokenForLogin({
    userId: user.id,
    tenantId: tenant.id,
    ip: req.ip,
    userAgent: req.headers['user-agent'],
  });
  setRefreshCookie(res, rt.token, rt.expiresAt);

  // Access token (memory-only di client)
  const accessToken = buildAccessToken(user, tenant);

  // SEC4: cookie uploads (existing)
  setUploadsCookie(res, { tenantId: tenant.id, userId: user.id });

  await logActivity({
    tenantId: tenant.id,
    userId: user.id,
    action: 'login',
    description: `${user.username} login`,
    ipAddress: req.ip,
  });

  res.json({
    token: accessToken,
    accessTokenExpiresIn: ACCESS_TTL,
    user: userPublicView(user),
    tenant: tenantPublicView(tenant),
  });
}));

// =============================================================================
// POST /auth/refresh
//
// Tukar refresh token (cookie) → access token + RT baru (rotation).
// Endpoint ini sengaja TIDAK pakai authenticate middleware — cookie jadi
// satu-satunya credential. CSRF defense via SameSite=Lax + Origin check.
// =============================================================================
router.post('/refresh', refreshLimiter, asyncHandler(async (req, res) => {
  if (!checkOrigin(req)) {
    req.log.warn({ origin: req.headers.origin, referer: req.headers.referer }, '[refresh] origin denied');
    return res.status(403).json({ message: 'Origin tidak diizinkan' });
  }

  const rawToken = readRefreshCookie(req);
  if (!rawToken) return res.status(401).json({ message: 'Tidak ada session' });

  const result = await rotateRefreshToken({
    rawToken,
    ip: req.ip,
    userAgent: req.headers['user-agent'],
  });

  if (!result) {
    clearRefreshCookie(res);
    clearUploadsCookie(res);
    return res.status(401).json({ message: 'Session tidak valid', code: 'invalid_refresh' });
  }
  if (result.revoked) {
    // Theft detected — family sudah di-revoke di lib.
    clearRefreshCookie(res);
    clearUploadsCookie(res);
    return res.status(401).json({ message: 'Session di-revoke (terdeteksi reuse)', code: 'reuse_detected' });
  }

  // Re-load user + tenant untuk validasi (dia masih aktif?).
  const [user, tenant] = await Promise.all([
    rawPrisma.user.findUnique({ where: { id: result.row.userId } }),
    getTenantById(result.row.tenantId),
  ]);
  if (!user || !user.isActive || !tenant || tenant.status === 'CANCELLED') {
    await revokeToken(result.row.id, 'admin');
    clearRefreshCookie(res);
    clearUploadsCookie(res);
    return res.status(401).json({ message: 'User/tenant tidak aktif', code: 'inactive' });
  }

  setRefreshCookie(res, result.token, result.expiresAt);
  setUploadsCookie(res, { tenantId: tenant.id, userId: user.id });

  const accessToken = buildAccessToken(user, tenant);
  res.json({
    token: accessToken,
    accessTokenExpiresIn: ACCESS_TTL,
    user: userPublicView(user),
    tenant: tenantPublicView(tenant),
  });
}));

// =============================================================================
// POST /auth/logout
// =============================================================================
router.post('/logout', asyncHandler(async (req, res) => {
  const rawToken = readRefreshCookie(req);
  if (rawToken) {
    const row = await findByRawToken(rawToken);
    if (row) {
      await revokeToken(row.id, 'logout');
    }
  }
  clearRefreshCookie(res);
  clearUploadsCookie(res);
  res.json({ message: 'OK' });
}));

// =============================================================================
// POST /auth/logout-all — revoke seluruh session di semua device.
// =============================================================================
router.post('/logout-all', authenticate, asyncHandler(async (req, res) => {
  // Revoke semua RT untuk user ini (lewat semua family).
  const r = await rawPrisma.refreshToken.updateMany({
    where: { userId: req.user.id, revokedAt: null },
    data: { revokedAt: new Date(), revokedReason: 'logout_all' },
  });
  clearRefreshCookie(res);
  clearUploadsCookie(res);

  await logActivity({
    userId: req.user.id,
    action: 'logout_all',
    description: `${req.user.username} logout semua device (${r.count} session)`,
    ipAddress: req.ip,
  });

  res.json({ message: 'OK', revokedCount: r.count });
}));

// =============================================================================
// GET /auth/me
// =============================================================================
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

  setUploadsCookie(res, { tenantId: req.user.tenantId, userId: req.user.id });
  res.json(u);
}));

// =============================================================================
// POST /auth/change-password
// =============================================================================
const changePwdLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  keyGenerator: (req) => `chgpwd:${req.user?.id || req.ip}`,
  message: { message: 'Terlalu banyak percobaan ganti password, coba lagi nanti' },
});

const changePwdSchema = z.object({
  oldPassword: z.string().min(1),
  newPassword: z.string().min(1).max(72),
});

router.post('/change-password', authenticate, changePwdLimiter, asyncHandler(async (req, res) => {
  const { oldPassword, newPassword } = changePwdSchema.parse(req.body);
  const user = await tenantPrisma.user.findUnique({ where: { id: req.user.id } });
  if (!user) return res.status(404).json({ message: 'User tidak ditemukan' });

  const ok = await bcrypt.compare(oldPassword, user.password);
  if (!ok) return res.status(400).json({ message: 'Password lama salah' });

  const policy = validatePassword(newPassword, { username: user.username });
  if (!policy.ok) return res.status(400).json({ message: policy.reason, code: 'weak_password' });

  if (await bcrypt.compare(newPassword, user.password)) {
    return res.status(400).json({ message: 'Password baru tidak boleh sama dengan yang lama' });
  }

  const hash = await bcrypt.hash(newPassword, parseInt(process.env.BCRYPT_ROUNDS || '10', 10));
  await tenantPrisma.user.update({
    where: { id: user.id },
    data: { password: hash, mustChangePwd: false, failedLoginAttempts: 0, lockoutUntil: null },
  });

  // SEC6: ganti password = revoke semua session lain (forced logout di device lain).
  // Session current tetap, RT-nya tidak di-revoke supaya user tidak ke-logout
  // mendadak setelah ganti password.
  const currentToken = readRefreshCookie(req);
  const currentRow = currentToken ? await findByRawToken(currentToken) : null;
  await rawPrisma.refreshToken.updateMany({
    where: {
      userId: user.id,
      revokedAt: null,
      ...(currentRow ? { NOT: { id: currentRow.id } } : {}),
    },
    data: { revokedAt: new Date(), revokedReason: 'password_changed' },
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
