// Job berkala untuk maintain state subscription tenant.
//
// Dipanggil otomatis setiap SUBSCRIPTION_JOB_INTERVAL_MS di server.js,
// dan bisa di-trigger manual via POST /api/platform/cron/run-subscription-job.
//
// Multi-instance safety (L1): pakai Postgres advisory lock untuk memastikan
// hanya satu instance yang eksekusi per tick. Kalau lock tidak didapat, instance
// ini skip diam-diam — instance lain sudah handle. Lock di-release otomatis
// saat session berakhir; di sini kita pakai pg_try_advisory_lock + pg_advisory_unlock
// supaya release deterministic.
//
// Performance (L2): batch via updateMany alih-alih per-row $transaction.
// 5000 subscription expired = 1 query updateMany (subscription) + 1 updateMany
// (tenant) + 1 invoice cleanup, bukan 5000 transaksi serial.
//
// Semua operasi idempotent — aman dipanggil berulang.

import { rawPrisma } from './prisma.js';
import { invalidateTenant } from './tenantCache.js';
import { childLogger } from './log.js';
import { pruneExpiredRefreshTokens } from './refreshToken.js';

const log = childLogger({ component: 'billing-cron' });

// Lock key: stable 64-bit hash dari string. Pakai literal int yang dipilih
// arbitrer (bisa juga hashtext, tapi literal lebih portable).
const ADVISORY_LOCK_KEY = 729103847n; // sembarang BigInt, fit di bigint.

/**
 * Scan subscription yang sudah endsAt < now dan masih aktif.
 * Tindakan:
 *   - Subscription.isActive = false
 *   - Tenant.plan = 'FREE'  (kecuali Tenant sudah SUSPENDED/CANCELLED)
 *   - Tenant.status tidak di-ubah ke SUSPENDED — user boleh tetap pakai FREE tier.
 *
 * Optimasi: batch updateMany alih-alih loop per-subscription. Ribuan subscription
 * yang expired (cron mati seminggu) selesai dalam beberapa query, bukan ribuan trx.
 *
 * Return: ringkasan hasil { expiredCount, downgradedCount }
 */
export async function expireOverdueSubscriptions() {
  const now = new Date();

  // 1. Cari subscription overdue + tenant info dalam satu query.
  //    Hanya ambil yang tenant-nya masih boleh di-downgrade (ACTIVE/TRIAL).
  const overdue = await rawPrisma.subscription.findMany({
    where: { isActive: true, endsAt: { lt: now } },
    select: { id: true, tenantId: true, tenant: { select: { plan: true, status: true } } },
  });

  if (overdue.length === 0) {
    return { expiredCount: 0, downgradedCount: 0 };
  }

  const subIds = overdue.map((s) => s.id);
  // Tenant yang harus di-downgrade: status ACTIVE/TRIAL DAN plan != FREE.
  const downgradeTenantIds = overdue
    .filter((s) => s.tenant && s.tenant.plan !== 'FREE'
      && s.tenant.status !== 'SUSPENDED' && s.tenant.status !== 'CANCELLED')
    .map((s) => s.tenantId);

  // 2. Batch deactivate subscription.
  await rawPrisma.subscription.updateMany({
    where: { id: { in: subIds } },
    data: { isActive: false },
  });

  // 3. Batch downgrade tenant ke FREE.
  let downgradedCount = 0;
  if (downgradeTenantIds.length > 0) {
    const r = await rawPrisma.tenant.updateMany({
      where: { id: { in: downgradeTenantIds } },
      data: { plan: 'FREE' },
    });
    downgradedCount = r.count;
  }

  // 4. Invalidate cache untuk semua tenant yang berubah.
  for (const tid of downgradeTenantIds) invalidateTenant(tid);

  return { expiredCount: overdue.length, downgradedCount };
}

/**
 * Tandai invoice PENDING yang sudah expiresAt < now sebagai EXPIRED.
 * Biasanya webhook Xendit akan kirim `invoice.expired` juga, tapi ini sebagai
 * fallback kalau webhook gagal dikirim atau verification token belum di-set.
 */
export async function expireStaleInvoices() {
  const now = new Date();
  const result = await rawPrisma.invoice.updateMany({
    where: {
      status: 'PENDING',
      expiresAt: { lt: now },
    },
    data: { status: 'EXPIRED' },
  });
  return { expiredInvoiceCount: result.count };
}

/**
 * Runner yang dipanggil scheduler. Menyatukan semua sub-job supaya
 * log/monitoring gampang.
 *
 * Multi-instance safety: kunci dengan pg_try_advisory_lock. Kalau lock tidak
 * didapat (instance lain sedang jalan), skip tick ini diam-diam.
 */
export async function runSubscriptionJob() {
  const startedAt = Date.now();

  // Coba ambil advisory lock. Postgres support; SQLite/lainnya skip lock
  // (single-instance dev anyway).
  let locked = false;
  try {
    const res = await rawPrisma.$queryRaw`SELECT pg_try_advisory_lock(${ADVISORY_LOCK_KEY}) AS got`;
    locked = Boolean(res?.[0]?.got);
  } catch (e) {
    // Bukan postgres atau extension belum ada → fallback: jalan tanpa lock.
    log.debug({ err: e.message }, 'advisory_lock unavailable, running without lock');
    locked = true;
  }

  if (!locked) {
    log.debug('skip tick: instance lain memegang lock');
    return { skipped: true };
  }

  try {
    const subResult = await expireOverdueSubscriptions();
    const invResult = await expireStaleInvoices();
    const rtPruned  = await pruneExpiredRefreshTokens();
    const durationMs = Date.now() - startedAt;

    const summary = { ...subResult, ...invResult, refreshTokensPruned: rtPruned, durationMs };

    if (subResult.expiredCount > 0 || invResult.expiredInvoiceCount > 0 || rtPruned > 0) {
      log.info(summary, '[billing-cron] tick');
    }
    return summary;
  } catch (err) {
    log.error({ err }, '[billing-cron] gagal');
    throw err;
  } finally {
    // Best-effort release. Kalau ini gagal, lock akan auto-release saat
    // session connection di-recycle oleh prisma pool.
    try {
      await rawPrisma.$queryRaw`SELECT pg_advisory_unlock(${ADVISORY_LOCK_KEY})`;
    } catch { /* ignore */ }
  }
}
