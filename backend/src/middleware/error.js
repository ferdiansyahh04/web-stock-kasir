// Centralized error handler.
//
// Prinsip:
//   - Di development: kirim detail (stack, code) untuk memudahkan debug.
//   - Di production: kirim HANYA message ramah user + code. Stack dicatat
//     ke stderr saja (nanti ditangkap oleh logger infra).
//   - Error yang kita set-up sendiri (err.status, err.code, err.issues)
//     tetap dikirim — itu part of kontrak API.
//
// Jangan pernah kirim err.stack atau err.message mentah dari Prisma ke client —
// bisa membocorkan nama kolom / schema.

import { logger as appLogger } from '../lib/log.js';

const IS_DEV = process.env.NODE_ENV !== 'production';

export function errorHandler(err, req, res, next) {
  // ZodError — validation user input
  if (err.name === 'ZodError') {
    return res.status(400).json({
      message: 'Data tidak valid',
      code: 'validation_error',
      issues: err.issues,
    });
  }

  // Prisma known errors — expose code tapi bukan detail.
  // P2002: unique constraint violation
  // P2025: record not found
  // P2034: serialization failure (retry-able)
  if (err.code === 'P2002') {
    return res.status(409).json({
      message: 'Data duplikat (sudah ada entri dengan kombinasi unik yang sama)',
      code: 'duplicate',
    });
  }
  if (err.code === 'P2025') {
    return res.status(404).json({ message: 'Data tidak ditemukan', code: 'not_found' });
  }
  if (err.code === 'P2034') {
    return res.status(409).json({
      message: 'Terjadi bentrok transaksi, coba ulangi',
      code: 'serialization_retry',
    });
  }

  // Error dengan status eksplisit yang memang sudah di-set handler.
  const status = err.status || 500;

  // Log lengkap ke stderr (tidak ke client).
  if (status >= 500) {
    // Pakai req.log kalau ada (sudah punya reqId/tenantId), fallback ke logger root.
    const log = req.log || appLogger;
    log.error({
      err,
      path: req.originalUrl,
      method: req.method,
      tenantId: req.tenantId,
      userId: req.user?.id,
    }, '[unhandled]');
  }

  const body = {
    message: status >= 500 && !IS_DEV
      ? 'Terjadi kesalahan server'
      : (err.message || 'Terjadi kesalahan server'),
  };
  if (err.code) body.code = err.code;
  if (IS_DEV && status >= 500) body.stack = err.stack;
  res.status(status).json(body);
}

export function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}
