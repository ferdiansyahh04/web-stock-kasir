import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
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
import { runSubscriptionJob } from './lib/billingCron.js';

const app = express();

app.set('trust proxy', 1); // di belakang nginx/caddy

app.use(helmet());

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
    return cb(new Error('Origin tidak diizinkan oleh CORS: ' + origin));
  } catch {
    return cb(new Error('Origin tidak valid'));
  }
}

app.use(cors({ origin: originChecker, credentials: true }));
app.use(express.json({ limit: '1mb' }));

// Static serve foto produk.
//   URL pattern  : /uploads/products/<tenantId>/<file>.webp
//   Disk path    : UPLOAD_ROOT/products/<tenantId>/<file>.webp (default /app/uploads)
// File nama-nya sudah pakai hash random, jadi cukup aman di-serve publik tanpa auth.
// (Tidak ada PII di gambar produk; tenant isolation via subfolder path.)
// Cache 7 hari karena nama berubah setiap upload ulang.
const UPLOAD_ROOT = process.env.UPLOAD_ROOT || '/app/uploads';
fsp.mkdir(UPLOAD_ROOT, { recursive: true }).catch((e) => {
  console.warn('[uploads] Gagal bikin folder upload:', e.message);
});
app.use('/uploads', express.static(UPLOAD_ROOT, {
  maxAge: '7d',
  immutable: false,
  fallthrough: true,
  setHeaders: (res) => {
    res.setHeader('Cache-Control', 'public, max-age=604800');
    res.setHeader('X-Content-Type-Options', 'nosniff');
  },
}));

// Morgan dengan custom token tenant untuk audit-ability.
morgan.token('tenant', (req) => req.tenantSlug || '-');
morgan.token('uid', (req) => String(req.user?.id || '-'));
const morganFormat = process.env.NODE_ENV === 'production'
  ? ':remote-addr - :uid [:tenant] ":method :url" :status :res[content-length] - :response-time ms'
  : 'dev';
app.use(morgan(morganFormat));

// Rate limit global (endpoint sensitif punya limiter sendiri)
app.use(rateLimit({ windowMs: 60 * 1000, max: 200 }));

app.get('/api/health', (req, res) => res.json({ ok: true, time: new Date().toISOString() }));

// Public (signup, login, tenant lookup) — TIDAK butuh auth.
app.use('/api/public', publicRoutes);
app.use('/api/auth', authRoutes);

// Platform admin — endpoint super-admin operator SaaS.
// JWT dan middleware-nya terpisah total dari tenant.
app.use('/api/platform', platformRoutes);

// Billing — dipasang SETELAH authenticate tapi SEBELUM enforceTenantStatus.
// Alasan: user dengan trial/subscription expired justru harus tetap bisa
// akses halaman billing untuk upgrade. Kalau di-guard di sini, mereka stuck.
const billingMount = express.Router();
billingMount.use(authenticate);
billingMount.use('/', billingRoutes);
app.use('/api/billing', billingMount);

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

app.use('/api', guarded);

app.use((req, res) => res.status(404).json({ message: 'Endpoint tidak ditemukan' }));
app.use(errorHandler);

const port = parseInt(process.env.PORT || '4000', 10);
app.listen(port, () => {
  console.log(`Backend siap di http://localhost:${port}`);

  // Jadwalkan subscription job: sekali saat startup + tiap SUBSCRIPTION_JOB_INTERVAL_MS.
  // Default 1 jam. Set ke 0 untuk menonaktifkan (misal di test runner).
  const intervalMs = parseInt(process.env.SUBSCRIPTION_JOB_INTERVAL_MS || String(60 * 60 * 1000), 10);
  if (intervalMs > 0) {
    // Delay 5 detik supaya DB siap lebih dulu.
    setTimeout(() => runSubscriptionJob().catch(() => {}), 5000);
    setInterval(() => runSubscriptionJob().catch(() => {}), intervalMs);
    console.log(`[billing-cron] scheduler aktif (interval ${Math.round(intervalMs / 60000)} menit)`);
  } else {
    console.log('[billing-cron] scheduler dimatikan via env SUBSCRIPTION_JOB_INTERVAL_MS=0');
  }
});
