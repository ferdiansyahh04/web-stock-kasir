// Job berkala untuk maintain state subscription tenant.
//
// Dipanggil otomatis setiap SUBSCRIPTION_JOB_INTERVAL_MS di server.js,
// dan bisa di-trigger manual via POST /api/platform/cron/run-subscription-job.
//
// Semua operasi idempotent — aman dipanggil berulang.

import { rawPrisma } from './prisma.js';
import { invalidateTenant } from './tenantCache.js';

/**
 * Scan subscription yang sudah endsAt < now dan masih aktif.
 * Tindakan:
 *   - Subscription.isActive = false
 *   - Tenant.plan = 'FREE'  (kecuali Tenant sudah SUSPENDED/CANCELLED)
 *   - Tenant.status tidak di-ubah ke SUSPENDED — user boleh tetap pakai FREE tier.
 *
 * Return: ringkasan hasil { expiredCount, downgradedTenantIds }
 */
export async function expireOverdueSubscriptions() {
  const now = new Date();

  const overdue = await rawPrisma.subscription.findMany({
    where: {
      isActive: true,
      endsAt: { lt: now },
    },
    select: { id: true, tenantId: true, planCode: true, endsAt: true },
  });

  if (overdue.length === 0) {
    return { expiredCount: 0, downgradedTenantIds: [] };
  }

  const downgraded = [];

  for (const sub of overdue) {
    await rawPrisma.$transaction(async (tx) => {
      // Mark subscription inactive
      await tx.subscription.update({
        where: { id: sub.id },
        data: { isActive: false },
      });

      // Downgrade tenant ke FREE kecuali sudah di-suspend manual
      const tenant = await tx.tenant.findUnique({
        where: { id: sub.tenantId },
        select: { id: true, plan: true, status: true },
      });
      if (!tenant) return;
      if (tenant.status === 'SUSPENDED' || tenant.status === 'CANCELLED') return;
      if (tenant.plan === 'FREE') return;

      await tx.tenant.update({
        where: { id: sub.tenantId },
        data: { plan: 'FREE' },
      });
      downgraded.push(sub.tenantId);
    });

    invalidateTenant(sub.tenantId);
  }

  return { expiredCount: overdue.length, downgradedTenantIds: downgraded };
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
 */
export async function runSubscriptionJob() {
  const startedAt = Date.now();
  try {
    const subResult = await expireOverdueSubscriptions();
    const invResult = await expireStaleInvoices();
    const durationMs = Date.now() - startedAt;

    const summary = { ...subResult, ...invResult, durationMs };

    if (subResult.expiredCount > 0 || invResult.expiredInvoiceCount > 0) {
      console.log('[billing-cron] tick', summary);
    }
    return summary;
  } catch (err) {
    console.error('[billing-cron] gagal:', err);
    throw err;
  }
}
