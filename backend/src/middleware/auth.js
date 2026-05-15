import jwt from 'jsonwebtoken';
import { rawPrisma } from '../lib/prisma.js';
import { runWithTenantContext } from '../lib/tenantContext.js';
import { getTenantById } from '../lib/tenantCache.js';
import { setUploadsCookie } from './uploadGuard.js';

// authenticate: verifikasi JWT + pasang tenant context (AsyncLocalStorage)
// Semua handler berikutnya di-wrap dalam ALS sehingga Prisma extension
// otomatis meng-inject tenantId ke query.
export function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ message: 'Token tidak ada' });

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ message: 'Token tidak valid atau kadaluarsa' });
  }

  // Payload minimal: { id, username, role, name, tenantId, tenantSlug }
  if (!payload.tenantId) {
    return res.status(401).json({ message: 'Token tidak mengandung tenant' });
  }

  req.user = payload;
  req.tenantId = payload.tenantId;
  req.tenantSlug = payload.tenantSlug;

  // SEC4: refresh uploads cookie sliding-expiration. Setiap request authed
  // akan reset cookie expiry ke 12 jam. Hindari spawn cookie kalau Cookie
  // header sudah punya nilai valid yang masih lama (>1 jam) — jaga agar
  // tidak setiap GET kirim Set-Cookie. Heuristik sederhana: kalau cookie
  // ada di request, skip. Kalau tidak ada, set baru.
  if (!req.headers.cookie || !/(^|;\s*)uploads-tk=/.test(req.headers.cookie)) {
    setUploadsCookie(res, { tenantId: payload.tenantId, userId: payload.id });
  }

  // Bungkus sisa pipeline dalam tenant context.
  runWithTenantContext(
    { tenantId: payload.tenantId, tenantSlug: payload.tenantSlug, userId: payload.id },
    () => next()
  );
}

export function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ message: 'Belum login' });
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ message: 'Akses ditolak untuk role ini' });
    }
    next();
  };
}

/**
 * Re-apply tenant context ke AsyncLocalStorage.
 *
 * Masalah: beberapa middleware stream-based (multer.single/array, busboy,
 * pipeline file upload) memproses body via callback/worker yang kadang
 * terpental keluar dari ALS context yang di-setup `authenticate`.
 * Gejala: request pertama sukses, request berikutnya error
 * "dipanggil tanpa tenant context".
 *
 * Solusi: pasang middleware ini SETELAH multer untuk handler yang akan
 * melakukan query Prisma tenant-scoped. Ia membaca tenantId dari req.user
 * (yang stabil di seluruh lifecycle request) dan re-wrap next() dalam ALS.
 *
 * Pemakaian:
 *   router.post('/foo', upload.single('file'), rebindTenantContext, handler);
 */
export function rebindTenantContext(req, res, next) {
  if (!req.user?.tenantId) {
    return res.status(401).json({ message: 'Token tidak mengandung tenant' });
  }
  runWithTenantContext(
    {
      tenantId: req.user.tenantId,
      tenantSlug: req.user.tenantSlug,
      userId: req.user.id,
    },
    () => next(),
  );
}

// Cek ringan user masih aktif + tenant masih valid.
// Dipanggil opsional di endpoint sensitif.
export async function ensureActiveUser(req, res, next) {
  const u = await rawPrisma.user.findFirst({
    where: { id: req.user.id, tenantId: req.user.tenantId },
    select: { id: true, isActive: true, tenant: { select: { status: true } } },
  });
  if (!u || !u.isActive) return res.status(401).json({ message: 'Akun tidak aktif' });
  if (u.tenant?.status === 'CANCELLED' || u.tenant?.status === 'SUSPENDED') {
    return res.status(403).json({ message: 'Akses toko dibekukan', code: 'tenant_suspended' });
  }
  next();
}

// Blok write untuk tenant yang SUSPENDED atau TRIAL expired.
// Harus dipasang SETELAH authenticate.
//
// L6: Pakai getTenantById() yg in-memory cache (TTL 60 dtk) supaya tidak
// hit DB tiap write. Cache otomatis di-invalidate saat:
//   - Platform admin suspend/reactivate/extend trial/update plan
//   - Webhook payment activate subscription
//   - Tenant update sendiri lewat /api/tenant
// Konsekuensi: window 60 detik suspend tetap bisa write — acceptable
// karena platform admin manual sudah panggil invalidateTenant().
export async function enforceTenantStatus(req, res, next) {
  const isWrite = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
  if (!isWrite) return next();

  const tenant = await getTenantById(req.tenantId);
  if (!tenant) return res.status(403).json({ message: 'Tenant tidak ditemukan', code: 'tenant_missing' });

  if (tenant.status === 'CANCELLED' || tenant.status === 'SUSPENDED') {
    return res.status(403).json({ message: 'Akses toko dibekukan', code: 'tenant_suspended' });
  }
  if (tenant.status === 'TRIAL' && tenant.trialEndsAt && new Date(tenant.trialEndsAt) < new Date()) {
    return res.status(403).json({ message: 'Masa trial sudah habis', code: 'trial_expired' });
  }
  next();
}
