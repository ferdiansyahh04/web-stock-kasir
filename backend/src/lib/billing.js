// Logika inti billing yang dipakai baik oleh endpoint user (dev simulate)
// maupun webhook publik. Idempotent: aman dipanggil berulang.

import { rawPrisma } from './prisma.js';
import { invalidateTenant } from './tenantCache.js';

/**
 * Tandai invoice PAID, aktifkan/extend subscription, bump Tenant.plan.
 * Semua dibungkus dalam 1 transaksi supaya konsisten.
 *
 * @param {object} opts
 * @param {object} opts.invoice     Row Invoice terbaru (wajib punya id, tenantId, planCode)
 * @param {string} [opts.paymentType]
 * @param {Date}   [opts.paidAt]
 * @param {object} [opts.raw]       Payload mentah (disimpan ke Invoice.rawResponse)
 * @returns invoice row yang sudah di-update (sudah include plan)
 */
export async function activateSubscriptionFromInvoice({ invoice, paymentType, paidAt, raw }) {
  if (invoice.status === 'PAID') {
    // Idempotent — kalau webhook double-fire, ambil row terbaru dan return.
    return rawPrisma.invoice.findUnique({
      where: { id: invoice.id },
      include: { plan: true },
    });
  }

  const plan = await rawPrisma.plan.findUnique({ where: { code: invoice.planCode } });
  if (!plan) throw new Error(`Plan ${invoice.planCode} tidak ditemukan saat aktivasi`);

  const now = paidAt || new Date();

  const result = await rawPrisma.$transaction(async (tx) => {
    // 1. Invoice → PAID
    const updatedInvoice = await tx.invoice.update({
      where: { id: invoice.id },
      data: {
        status:      'PAID',
        paidAt:      now,
        paymentType: paymentType || invoice.paymentType || null,
        rawResponse: raw ?? invoice.rawResponse ?? undefined,
      },
      include: { plan: true },
    });

    // 2. Subscription upsert: kalau sudah ada & masih aktif, extend dari endsAt;
    //    kalau sudah expired, mulai dari sekarang.
    const existing = await tx.subscription.findUnique({ where: { tenantId: invoice.tenantId } });
    const baseStart = existing && existing.endsAt > now ? existing.endsAt : now;
    const newEnd = new Date(baseStart.getTime() + plan.durationDays * 24 * 60 * 60 * 1000);

    if (existing) {
      await tx.subscription.update({
        where: { tenantId: invoice.tenantId },
        data: {
          planCode: plan.code,
          startsAt: existing.startsAt, // tetap tanggal mulai pertama
          endsAt:   newEnd,
          isActive: true,
        },
      });
    } else {
      await tx.subscription.create({
        data: {
          tenantId: invoice.tenantId,
          planCode: plan.code,
          startsAt: now,
          endsAt:   newEnd,
          isActive: true,
        },
      });
    }

    // 3. Bump Tenant plan + status ACTIVE.
    await tx.tenant.update({
      where: { id: invoice.tenantId },
      data: {
        plan:   'PRO',
        status: 'ACTIVE',
      },
    });

    return updatedInvoice;
  });

  // Setelah transaksi commit, hapus entry cache supaya request berikutnya
  // membaca plan/status terbaru dari DB.
  invalidateTenant(invoice.tenantId);
  return result;
}
