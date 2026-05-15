// Logger terstruktur (pino) + correlation ID per-request.
//
// Pemakaian:
//   import { logger, makeRequestLogger, requestIdMiddleware, httpLogger } from '../lib/log.js';
//   logger.info({ tenantId, foo: 'bar' }, 'pesan');
//   req.log.info({ ... }, 'pesan');         // di handler, sudah punya correlation id
//
// Format output: JSON di production (gampang di-grep, di-ingest ke Loki / Cloudwatch).
//                Pretty di dev kalau pino-pretty ter-install (optional).
//
// Konvensi field:
//   tenantId  : Int — selalu di-attach kalau tersedia
//   userId    : Int
//   reqId     : string — UUID singkat per-request (sliced 12 char dari uuid v4 hex)
//   path, method, status, latency_ms : auto dari pino-http
//
// PII redaction: password, token, secret, authorization, cookie, idempotency-key.

import pino from 'pino';
import pinoHttp from 'pino-http';
import crypto from 'node:crypto';

const isProd = process.env.NODE_ENV === 'production';

// Field yang harus di-redact otomatis. Pino mendukung path glob.
const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-callback-token"]',
  'req.body.password',
  'req.body.oldPassword',
  'req.body.newPassword',
  'req.body.token',
  '*.password',
  '*.passwordHash',
  '*.token',
  '*.secret',
];

export const logger = pino({
  level: process.env.LOG_LEVEL || (isProd ? 'info' : 'debug'),
  redact: { paths: REDACT_PATHS, censor: '[REDACTED]' },
  // Time format ISO supaya gampang di-grep / parse.
  timestamp: pino.stdTimeFunctions.isoTime,
  // Base context yang menempel di semua log entry.
  base: {
    app: 'posiva-backend',
    env: process.env.NODE_ENV || 'development',
  },
});

/**
 * Correlation ID middleware. Pasang sebelum semua route handler & sebelum
 * pinoHttp middleware supaya req.id konsisten.
 *
 * Honor header `X-Request-Id` jika dikirim oleh proxy (Caddy/nginx) supaya
 * trace bisa korelasi lintas hop. Kalau tidak ada, generate baru.
 */
export function requestIdMiddleware(req, res, next) {
  const incoming = req.headers['x-request-id'];
  const id = (typeof incoming === 'string' && incoming.length <= 64 && /^[A-Za-z0-9_-]+$/.test(incoming))
    ? incoming
    : crypto.randomBytes(6).toString('hex'); // 12 char hex
  req.id = id;
  res.setHeader('X-Request-Id', id);
  next();
}

/**
 * pino-http middleware. Tetapkan req.log dengan child logger yg punya reqId.
 * Tambah serializer untuk ringkas req/res supaya log tidak banjir field.
 */
export const httpLogger = pinoHttp({
  logger,
  // Pakai req.id yang sudah di-set requestIdMiddleware (jangan re-generate).
  genReqId: (req) => req.id,
  customLogLevel(req, res, err) {
    if (err || res.statusCode >= 500) return 'error';
    if (res.statusCode >= 400) return 'warn';
    return 'info';
  },
  // Tambah field tenantId/userId saat tersedia (di-attach setelah authenticate).
  customProps(req) {
    return {
      tenantId: req.user?.tenantId ?? req.tenantId,
      userId:   req.user?.id,
      tenantSlug: req.tenantSlug,
    };
  },
  serializers: {
    req: (req) => ({
      method: req.method,
      url: req.url,
      remoteAddress: req.remoteAddress || req.ip,
      // Header header sengaja TIDAK di-emit penuh — terlalu noisy + redact path
      // di atas sudah cover authorization/cookie kalau dibutuhkan.
    }),
    res: (res) => ({
      statusCode: res.statusCode,
    }),
    err: pino.stdSerializers.err,
  },
});

/**
 * Helper untuk membuat child logger dengan context tambahan (di tempat di luar
 * request scope — seperti cron, startup, billing webhook side-effect).
 */
export function childLogger(bindings) {
  return logger.child(bindings || {});
}
