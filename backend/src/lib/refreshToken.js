// SEC6 + SEC12 — Refresh token primitives.
//
// Token wire format: "<id>.<secret>"
//   - id     : 16-byte random hex (32 char) → primary key di tabel
//   - secret : 32-byte random hex (64 char)  → tidak pernah disimpan,
//              hanya sha256(secret) tersimpan di RefreshToken.secretHash
//
// Constant-time compare lewat crypto.timingSafeEqual saat verifikasi.

import crypto from 'node:crypto';
import { rawPrisma } from './prisma.js';
import { childLogger } from './log.js';

const log = childLogger({ component: 'refresh-token' });

const ID_BYTES         = 16;
const SECRET_BYTES     = 32;
const FAMILY_BYTES     = 16;
const RT_TTL_DAYS      = parseInt(process.env.REFRESH_TOKEN_TTL_DAYS || '30', 10);
const GRACE_SECONDS    = parseInt(process.env.REFRESH_GRACE_SEC || '60', 10);

const COOKIE_NAME      = 'posiva_rt';
const COOKIE_PATH      = '/api'; // dipakai di /api/auth/refresh + logout, juga /api/v1/auth/*

function hexBytes(n) { return crypto.randomBytes(n).toString('hex'); }
function sha256Hex(s) { return crypto.createHash('sha256').update(s, 'utf8').digest('hex'); }

function timingSafeStringEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

/**
 * Issue token baru (login awal). Generate family ID baru.
 * @returns {{token: string, id: string, family: string, expiresAt: Date, row}}
 */
export async function issueRefreshTokenForLogin({ userId, tenantId, ip, userAgent }) {
  return _create({
    family: hexBytes(FAMILY_BYTES),
    userId,
    tenantId,
    ip,
    userAgent,
  });
}

/**
 * Rotate token (refresh request). Inherit family dari token lama supaya
 * theft detection bisa revoke seluruh chain.
 *
 * Returns null kalau token invalid / expired / revoked.
 * Kalau token sudah di-rotate dan grace expired → trigger family revoke.
 */
export async function rotateRefreshToken({ rawToken, ip, userAgent }) {
  const parsed = parseTokenString(rawToken);
  if (!parsed) return null;

  const { id, secret } = parsed;
  const existing = await rawPrisma.refreshToken.findUnique({ where: { id } });
  if (!existing) {
    log.warn({ id }, 'rotate: token not found');
    return null;
  }

  // Constant-time compare hash. Hindari early-return berdasarkan boolean
  // yang langsung exposed via timing.
  const expectedHash = sha256Hex(secret);
  if (!timingSafeStringEqual(existing.secretHash, expectedHash)) {
    log.warn({ id, userId: existing.userId, ip }, 'rotate: secret mismatch');
    return null;
  }

  const now = new Date();
  if (existing.expiresAt <= now) {
    log.info({ id, userId: existing.userId }, 'rotate: token expired');
    return null;
  }
  if (existing.revokedAt) {
    log.warn({ id, userId: existing.userId, reason: existing.revokedReason }, 'rotate: token revoked');
    return null;
  }

  // Reuse detection: kalau token sudah di-rotate, dan kita masih dalam grace,
  // izinkan (untuk multi-tab race). Setelah grace, anggap pencurian.
  if (existing.rotatedAt) {
    const ageMs = now.getTime() - existing.rotatedAt.getTime();
    if (ageMs > GRACE_SECONDS * 1000) {
      // Theft! Revoke whole family.
      await revokeFamily(existing.family, 'reuse_detected');
      log.error({
        id, userId: existing.userId, family: existing.family, ageMs,
      }, 'rotate: REUSE DETECTED, revoking family');
      return { revoked: true };
    }
    // Dalam grace → return existing replacement, jangan bikin RT lagi.
    if (existing.replacedById) {
      const replacement = await rawPrisma.refreshToken.findUnique({
        where: { id: existing.replacedById },
      });
      if (replacement && !replacement.revokedAt && replacement.expiresAt > now) {
        log.debug({ id, replacementId: replacement.id }, 'rotate: serving in-grace replacement');
        // Tidak bisa return token wire-format karena secret-nya hilang —
        // kembalikan flag supaya caller minta client retry. Atau lebih baik:
        // bikin replacement BARU yang inherit family-nya, biar semua jalur
        // konsisten. Kita ambil yang kedua untuk kesederhanaan.
      }
    }
    // Lanjutkan dengan rotate normal (bikin RT baru dengan family yg sama).
  }

  return _create({
    family: existing.family,
    userId: existing.userId,
    tenantId: existing.tenantId,
    ip,
    userAgent,
    previousId: existing.id,
  });
}

/**
 * Verify-only: dipakai logout untuk identify token sebelum revoke.
 */
export async function findByRawToken(rawToken) {
  const parsed = parseTokenString(rawToken);
  if (!parsed) return null;
  const row = await rawPrisma.refreshToken.findUnique({ where: { id: parsed.id } });
  if (!row) return null;
  if (!timingSafeStringEqual(row.secretHash, sha256Hex(parsed.secret))) return null;
  return row;
}

/**
 * Revoke single token (logout dari satu device/session).
 */
export async function revokeToken(id, reason = 'logout') {
  await rawPrisma.refreshToken.update({
    where: { id },
    data: { revokedAt: new Date(), revokedReason: reason },
  });
}

/**
 * Revoke seluruh family (theft detection / "logout dari semua device" UX).
 */
export async function revokeFamily(family, reason) {
  const r = await rawPrisma.refreshToken.updateMany({
    where: { family, revokedAt: null },
    data: { revokedAt: new Date(), revokedReason: reason },
  });
  return r.count;
}

/**
 * Garbage collect token expired & lama revoked. Idempotent — aman dipanggil cron.
 */
export async function pruneExpiredRefreshTokens() {
  const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000); // sisakan 7 hari forensic
  const r = await rawPrisma.refreshToken.deleteMany({
    where: {
      OR: [
        { expiresAt: { lt: new Date() } },
        { revokedAt: { lt: cutoff } },
      ],
    },
  });
  if (r.count > 0) log.info({ deleted: r.count }, 'pruned expired refresh tokens');
  return r.count;
}

// =============================================================================
// Cookie helpers
// =============================================================================

export function setRefreshCookie(res, token, expiresAt) {
  const isProd = process.env.NODE_ENV === 'production';
  // Max-Age dihitung dari sekarang ke expiresAt (detik).
  const maxAgeSec = Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000));
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    `Path=${COOKIE_PATH}`,
    `Max-Age=${maxAgeSec}`,
    'HttpOnly',
    'SameSite=Lax', // Lax cukup; refresh adalah POST → CSRF auto-block by browser
  ];
  if (isProd) parts.push('Secure');
  appendSetCookie(res, parts.join('; '));
}

export function clearRefreshCookie(res) {
  appendSetCookie(res, `${COOKIE_NAME}=; Path=${COOKIE_PATH}; Max-Age=0; HttpOnly; SameSite=Lax`);
}

export function readRefreshCookie(req) {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    if (k === COOKIE_NAME) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return null;
}

// =============================================================================
// Internals
// =============================================================================

function parseTokenString(s) {
  if (typeof s !== 'string') return null;
  const dot = s.indexOf('.');
  if (dot < 0) return null;
  const id = s.slice(0, dot);
  const secret = s.slice(dot + 1);
  if (id.length !== ID_BYTES * 2 || secret.length !== SECRET_BYTES * 2) return null;
  // Hex-only check.
  if (!/^[a-f0-9]+$/.test(id) || !/^[a-f0-9]+$/.test(secret)) return null;
  return { id, secret };
}

async function _create({ family, userId, tenantId, ip, userAgent, previousId }) {
  const id = hexBytes(ID_BYTES);
  const secret = hexBytes(SECRET_BYTES);
  const expiresAt = new Date(Date.now() + RT_TTL_DAYS * 24 * 60 * 60 * 1000);

  const row = await rawPrisma.$transaction(async (tx) => {
    const created = await tx.refreshToken.create({
      data: {
        id,
        family,
        userId,
        tenantId,
        secretHash: sha256Hex(secret),
        expiresAt,
        lastUsedIp: ip || null,
        userAgent: userAgent ? userAgent.slice(0, 200) : null,
      },
    });
    if (previousId) {
      await tx.refreshToken.update({
        where: { id: previousId },
        data: {
          rotatedAt: new Date(),
          replacedById: created.id,
        },
      });
    }
    return created;
  });

  return {
    token: `${id}.${secret}`,
    id: row.id,
    family: row.family,
    expiresAt: row.expiresAt,
    row,
  };
}

function appendSetCookie(res, value) {
  const prev = res.getHeader('Set-Cookie');
  if (Array.isArray(prev)) res.setHeader('Set-Cookie', [...prev, value]);
  else if (prev) res.setHeader('Set-Cookie', [prev, value]);
  else res.setHeader('Set-Cookie', value);
}
