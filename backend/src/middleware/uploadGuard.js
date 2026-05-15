// SEC4: tenant-isolated /uploads serving.
//
// Konteks: file gambar produk + QRIS disimpan di UPLOAD_ROOT/<scope>/<tenantId>/...
// Sebelumnya endpoint /uploads serve publik tanpa auth → tenant lain yang tahu
// (atau tebak) URL bisa GET file tenant lain. Tidak ada PII di gambar produk
// tapi info bisnis (label private, foto resep, merchant QRIS) bisa bocor.
//
// Solusi tanpa breaking client / tanpa migrasi ke object storage:
//   1. Saat login, server set cookie "uploads-tk" — JWT pendek yang punya
//      claim {tenantId, userId}. HttpOnly + SameSite=Lax + Secure (di prod).
//   2. Middleware ini cek setiap GET /uploads/<scope>/<tenantId>/...
//        a. Authorization Bearer valid → pakai claim Bearer.
//        b. Kalau tidak ada Bearer (browser <img src=...>), pakai cookie.
//        c. Kalau dua-duanya tidak ada / mismatch tenantId → 403.
//
// Path traversal (`/uploads/../etc/passwd`) tidak ditangani di sini — sudah
// di-block oleh express.static + path.resolve guard di handler upload.
//
// File yang tidak punya pola tenant prefix yang dikenali (mis. file legacy
// /uploads/foo.png) dilewatkan tanpa pengecekan supaya backward-compat.

import jwt from 'jsonwebtoken';

// Daftar prefix yang punya skema /uploads/<scope>/<tenantId>/...
// Tambah scope baru di sini saat butuh.
const TENANT_SCOPED_SCOPES = new Set(['products', 'qris']);

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function getRequesterTenantId(req) {
  // 1) Bearer (dipakai axios fetch dari frontend).
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) {
    try {
      const decoded = jwt.verify(auth.slice(7), process.env.JWT_SECRET);
      if (decoded && typeof decoded.tenantId === 'number') return decoded.tenantId;
    } catch { /* token invalid → coba cookie */ }
  }
  // 2) Cookie (dipakai browser <img src> yang tidak kirim Authorization).
  const cookies = parseCookies(req.headers.cookie);
  const tk = cookies['uploads-tk'];
  if (tk) {
    try {
      const decoded = jwt.verify(tk, process.env.JWT_SECRET);
      if (decoded && typeof decoded.tenantId === 'number') return decoded.tenantId;
    } catch { /* expired/invalid */ }
  }
  return null;
}

export function uploadAccessGuard(req, res, next) {
  // Path: req.url di sini adalah path setelah mount-point ('/uploads').
  // Contoh: '/products/5/abc-main.webp' atau '/qris/5/foo.webp'.
  const path = req.url.split('?')[0];
  const segs = path.split('/').filter(Boolean); // ['products', '5', 'abc-main.webp']

  if (segs.length < 3 || !TENANT_SCOPED_SCOPES.has(segs[0])) {
    // Bukan pola tenant-scoped (legacy / file di root) → izinkan.
    return next();
  }

  const targetTenantId = parseInt(segs[1], 10);
  if (!Number.isFinite(targetTenantId)) {
    return res.status(404).end();
  }

  const requesterTenantId = getRequesterTenantId(req);
  if (requesterTenantId == null) {
    return res.status(401).end();
  }
  if (requesterTenantId !== targetTenantId) {
    return res.status(403).end();
  }
  next();
}

/**
 * Helper untuk dipanggil di /api/auth/login: buat token pendek + set cookie.
 * Token pakai JWT_SECRET yang sama tapi payload minimal (no role/username),
 * supaya tidak bisa di-replay sebagai access token.
 */
export function setUploadsCookie(res, { tenantId, userId, expiresInSec = 12 * 60 * 60 }) {
  const token = jwt.sign(
    { kind: 'uploads', tenantId, userId },
    process.env.JWT_SECRET,
    { expiresIn: expiresInSec }
  );
  const isProd = process.env.NODE_ENV === 'production';
  const parts = [
    `uploads-tk=${encodeURIComponent(token)}`,
    `Path=/uploads`,
    `Max-Age=${expiresInSec}`,
    'HttpOnly',
    `SameSite=Lax`,
  ];
  if (isProd) parts.push('Secure');
  // Append (jangan overwrite Set-Cookie lain kalau ada).
  const prev = res.getHeader('Set-Cookie');
  const value = parts.join('; ');
  if (Array.isArray(prev)) res.setHeader('Set-Cookie', [...prev, value]);
  else if (prev) res.setHeader('Set-Cookie', [prev, value]);
  else res.setHeader('Set-Cookie', value);
}

export function clearUploadsCookie(res) {
  res.setHeader('Set-Cookie', 'uploads-tk=; Path=/uploads; Max-Age=0; HttpOnly; SameSite=Lax');
}
