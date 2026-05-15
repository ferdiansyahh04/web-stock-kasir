import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { promises as fsp } from 'node:fs';

import authRoutes from './routes/auth.routes.js';
import publicRoutes from './routes/public.routes.js';
import tenantRoutes from './routes/tenant.routes.js';
import platformRoutes from './routes/platform.routes.js';
import userRoutes from './routes/user.routes.js';
import categoryRoutes from './routes/category.routes.js';
import productRoutes from './routes/product.routes.js';
import stockRoutes from './routes/stock.routes.js';
import supplierRoutes from './routes/supplier.routes.js';
import purchaseRoutes from './routes/purchase.routes.js';
import transactionRoutes from './routes/transaction.routes.js';
import reportRoutes from './routes/report.routes.js';
import activityRoutes from './routes/activity.routes.js';
import cashflowRoutes from './routes/cashflow.routes.js';
import customerRoutes from './routes/customer.routes.js';
import billingRoutes from './routes/billing.routes.js';
import { errorHandler } from './middleware/error.js';
import { authenticate, enforceTenantStatus } from './middleware/auth.js';
import { uploadAccessGuard } from './middleware/uploadGuard.js';
import { runSubscriptionJob } from './lib/billingCron.js';
import { logger, requestIdMiddleware, httpLogger } from './lib/log.js';

// =============================================================================
// SEC1: JWT_SECRET fail-fast.
// Production tidak boleh start dengan secret default / kosong / pendek.
// Default literal "ganti-secret-..." adalah indikasi developer lupa set env.
// =============================================================================
const JWT_SECRET = process.env.JWT_SECRET || '';
const isProd = process.env.NODE_ENV === 'production';
const looksDefault = /^ganti[-_]?(secret|dengan)/i.test(JWT_SECRET);
if (!JWT_SECRET || JWT_SECRET.length < 32 || (isProd && looksDefault)) {
  // Sengaja pakai console.error di sini, BUKAN logger pino — karena fail-fast
  // ini terjadi saat module load, sebelum logger sempat di-flush. process.exit
  // tanpa flush bisa swallow log buffer.
  console.error(
    '[FATAL] JWT_SECRET tidak valid. Wajib di-set ke string acak minimal 32 karakter.\n' +
    '         Gunakan: openssl rand -hex 32   (atau: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))")\n' +
    '         Lalu set di docker-compose .env file: JWT_SECRET=<hasil>'
  );
  process.exit(1);
}

const app = express();

app.set('trust proxy', 1); // di belakang nginx/caddy

// SEC2: Explicit CSP. Helmet default cukup ketat tapi mengizinkan inline
// scripts via 'unsafe-inline' tergantung versi. Kita override secara eksplisit:
//   - script-src 'self' + nonce; tidak ada inline kecuali boot theme di index.html
//     yang tidak butuh CSP karena nonce-nya di-emit kalau frontend butuh nanti.
//   - style-src 'self' + 'unsafe-inline' (Tailwind generated classes,
//     react-hot-toast inline style — mempersempit nanti dengan hashed style).
//   - font-src 'self' + https://rsms.me (Inter variable font CDN).
//   - img-src 'self' + data: (untuk inline icon di lucide) + blob: (download).
//   - connect-src 'self' (axios same-origin / cross-origin tenant subdomains).
//
// Catatan: backend ini tidak serve HTML — frontend di-serve nginx/caddy yang
// punya CSP-nya sendiri. CSP di sini melindungi response API kalau ada
// XSS payload yang ke-render via error message dst.
app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      'default-src':  ["'self'"],
      'script-src':   ["'self'"],
      'style-src':    ["'self'", "'unsafe-inline'", 'https://rsms.me'],
      'font-src':     ["'self'", 'https://rsms.me', 'data:'],
      'img-src':      ["'self'", 'data:', 'blob:'],
      'connect-src':  ["'self'"],
      'frame-ancestors': ["'none'"],
      'base-uri':     ["'self'"],
      'form-action':  ["'self'"],
      'object-src':   ["'none'"],
    },
  },
  // Subdomain *.posiva.my.id → izinkan, tapi cross-origin frame embed tidak.
  crossOriginEmbedderPolicy: false, // helmet 8 default-nya require-corp; pdf/xlsx download butuh longgar.
  crossOriginResourcePolicy: { policy: 'same-site' },
}));

// CORS:
// - mode same-origin (frontend nginx proxy /api): CORS_ORIGIN bisa diisi apa saja, tidak terpakai.
// - mode cross-origin (split deployment): izinkan CORS_ORIGIN (comma separated) + semua subdomain
//   dari APP_BASE_DOMAIN agar setiap tenant subdomain otomatis trusted.
const allowlist = (process.env.CORS_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean);
const baseDomain = (process.env.APP_BASE_DOMAIN || '').trim().toLowerCase();

function originChecker(origin, cb) {
  if (!origin) return cb(null, true); // same-origin / curl
  try {
    const hostname = new URL(origin).hostname.toLowerCase();
    if (allowlist.includes(origin)) return cb(null, true);
    if (baseDomain && (hostname === baseDomain || hostname.endsWith('.' + baseDomain))) {
      return cb(null, true);
    }
    // SEC16: log full origin internally, return generic message ke client.
    // Origin mentah tidak boleh leak ke response — bisa dipakai attacker untuk
    // konfirmasi backend reachable lewat reflection.
    logger.warn({ origin }, '[cors] origin ditolak');
    return cb(new Error('Origin tidak diizinkan'));
  } catch {
    return cb(new Error('Origin tidak valid'));
  }
}

app.use(cors({ origin: originChecker, credentials: true }));
app.use(express.json({ limit: '1mb' }));

// Static serve foto produk & QRIS.
//   URL pattern  : /uploads/<scope>/<tenantId>/<file>.webp
//   Disk path    : UPLOAD_ROOT/<scope>/<tenantId>/<file>.webp (default /app/uploads)
//
// SEC4: Setiap request dilewatkan dulu ke uploadAccessGuard. Guard ini cek
// apakah requester benar-benar member tenant <tenantId> (via Bearer JWT atau
// short-lived "uploads-tk" cookie yang di-set saat login). Tenant lain tidak
// bisa GET file tenant ini meskipun tahu URL-nya. Path traversal tetap
// di-block oleh path.resolve guard.
const UPLOAD_ROOT = process.env.UPLOAD_ROOT || '/app/uploads';
fsp.mkdir(UPLOAD_ROOT, { recursive: true }).catch((e) => {
  logger.warn({ err: e }, '[uploads] Gagal bikin folder upload');
});
app.use('/uploads', uploadAccessGuard, express.static(UPLOAD_ROOT, {
  maxAge: '7d',
  immutable: false,
  fallthrough: true,
  setHeaders: (res) => {
    res.setHeader('Cache-Control', 'private, max-age=604800');
    res.setHeader('X-Content-Type-Options', 'nosniff');
  },
}));

// Logging: correlation ID + structured pino HTTP logger.
// Mount sebelum route handler supaya semua request masuk log.
app.use(requestIdMiddleware);
app.use(httpLogger);

// Rate limit global (endpoint sensitif punya limiter sendiri)
app.use(rateLimit({ windowMs: 60 * 1000, max: 200 }));

app.get('/api/health', (req, res) => res.json({ ok: true, time: new Date().toISOString() }));

// =============================================================================
// F5: API versioning.
// Semua route di-mount di /api/v1/*. Alias /api/* tetap dipasang untuk
// backward compatibility client lama (mobile app, integration partner) sampai
// mereka migrate. Kalau breaking change perlu, tambah /api/v2/* tanpa
// menyentuh /api/v1.
// =============================================================================
function buildApiRouter() {
  const r = express.Router();

  // Public (signup, login, tenant lookup) — TIDAK butuh auth.
  r.use('/public', publicRoutes);
  r.use('/auth', authRoutes);

  // Platform admin — endpoint super-admin operator SaaS.
  // JWT dan middleware-nya terpisah total dari tenant.
  r.use('/platform', platformRoutes);

  // Billing — dipasang SETELAH authenticate tapi SEBELUM enforceTenantStatus.
  // Alasan: user dengan trial/subscription expired justru harus tetap bisa
  // akses halaman billing untuk upgrade. Kalau di-guard di sini, mereka stuck.
  const billingMount = express.Router();
  billingMount.use(authenticate);
  billingMount.use('/', billingRoutes);
  r.use('/billing', billingMount);

  // Semua endpoint berikut butuh auth + cek status tenant untuk operasi write.
  const guarded = express.Router();
  guarded.use(authenticate);
  guarded.use(enforceTenantStatus);

  guarded.use('/users', userRoutes);
  guarded.use('/tenant', tenantRoutes);
  guarded.use('/categories', categoryRoutes);
  guarded.use('/products', productRoutes);
  guarded.use('/stock', stockRoutes);
  guarded.use('/suppliers', supplierRoutes);
  guarded.use('/purchases', purchaseRoutes);
  guarded.use('/transactions', transactionRoutes);
  guarded.use('/reports', reportRoutes);
  guarded.use('/activities', activityRoutes);
  guarded.use('/cashflow', cashflowRoutes);
  guarded.use('/customers', customerRoutes);

  r.use(guarded);
  return r;
}

// /api/v1/* (canonical) — gunakan ini untuk semua client baru.
app.use('/api/v1', buildApiRouter());
// /api/* (legacy alias) — tetap jalan tanpa breaking, akan deprecated kelak.
// Frontend lama yang punya VITE_API_URL=/api otomatis tetap bekerja.
app.use('/api', buildApiRouter());

app.use((req, res) => res.status(404).json({ message: 'Endpoint tidak ditemukan' }));
app.use(errorHandler);

const port = parseInt(process.env.PORT || '4000', 10);
app.listen(port, () => {
  logger.info({ port }, `Backend siap di http://localhost:${port}`);

  // Jadwalkan subscription job: sekali saat startup + tiap SUBSCRIPTION_JOB_INTERVAL_MS.
  // Default 1 jam. Set ke 0 untuk menonaktifkan (misal di test runner).
  const intervalMs = parseInt(process.env.SUBSCRIPTION_JOB_INTERVAL_MS || String(60 * 60 * 1000), 10);
  if (intervalMs > 0) {
    // Delay 5 detik supaya DB siap lebih dulu.
    setTimeout(() => runSubscriptionJob().catch((e) => logger.error({ err: e }, 'billing-cron startup run gagal')), 5000);
    setInterval(() => runSubscriptionJob().catch((e) => logger.error({ err: e }, 'billing-cron tick gagal')), intervalMs);
    logger.info({ intervalMin: Math.round(intervalMs / 60000) }, '[billing-cron] scheduler aktif');
  } else {
    logger.info('[billing-cron] scheduler dimatikan via env SUBSCRIPTION_JOB_INTERVAL_MS=0');
  }
});
