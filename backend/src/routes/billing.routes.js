// Billing routes (tenant-side):
//   GET  /api/billing/plans              → daftar plan aktif
//   GET  /api/billing/subscription       → subscription + invoice terakhir untuk tenant ini
//   POST /api/billing/checkout           → bikin invoice + redirect ke gateway
//   GET  /api/billing/invoices           → riwayat invoice tenant
//   POST /api/billing/dev/simulate-paid  → NON-PROD ONLY, mark invoice PAID (skip gateway)
//
// Catatan: semua endpoint di sini butuh auth (mount setelah authenticate).
// Webhook publik ada di public.routes.js karena tidak pakai JWT.

import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { rawPrisma } from '../lib/prisma.js';
import { authorize } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error.js';
import { getPaymentProvider } from '../lib/payments/index.js';
import { activateSubscriptionFromInvoice } from '../lib/billing.js';
import { logActivity } from '../lib/logger.js';
import { invalidateTenant } from '../lib/tenantCache.js';

const router = Router();

// ------- GET plans -------
router.get('/plans', asyncHandler(async (req, res) => {
  const plans = await rawPrisma.plan.findMany({
    where: { isActive: true },
    orderBy: { price: 'asc' },
  });
  res.json(plans);
}));

// ------- GET subscription (status langganan tenant sekarang) -------
router.get('/subscription', asyncHandler(async (req, res) => {
  const sub = await rawPrisma.subscription.findUnique({
    where: { tenantId: req.tenantId },
    include: { plan: true },
  });
  const lastInvoice = await rawPrisma.invoice.findFirst({
    where: { tenantId: req.tenantId },
    orderBy: { createdAt: 'desc' },
    include: { plan: { select: { code: true, name: true } } },
  });
  res.json({ subscription: sub, lastInvoice });
}));

// ------- GET invoices history -------
router.get('/invoices', asyncHandler(async (req, res) => {
  const rows = await rawPrisma.invoice.findMany({
    where: { tenantId: req.tenantId },
    orderBy: { createdAt: 'desc' },
    take: 50,
    include: { plan: { select: { code: true, name: true } } },
  });
  res.json(rows);
}));

// ------- POST checkout -------
const checkoutSchema = z.object({
  planCode: z.enum(['PRO_MONTHLY', 'PRO_YEARLY']),
});

router.post('/checkout', authorize('admin'), asyncHandler(async (req, res) => {
  const { planCode } = checkoutSchema.parse(req.body);

  const plan = await rawPrisma.plan.findUnique({ where: { code: planCode } });
  if (!plan || !plan.isActive) {
    return res.status(404).json({ message: 'Plan tidak ditemukan atau tidak aktif' });
  }

  const tenant = await rawPrisma.tenant.findUnique({
    where: { id: req.tenantId },
    select: { id: true, slug: true, name: true, contactEmail: true, contactPhone: true },
  });
  if (!tenant) return res.status(404).json({ message: 'Tenant tidak ditemukan' });

  // Cek duplikat PENDING invoice yang masih hidup untuk plan yang sama.
  // Kalau ada dan masih < 2 jam lama, reuse — hindari spam invoice di dashboard gateway.
  const existingPending = await rawPrisma.invoice.findFirst({
    where: {
      tenantId: tenant.id,
      planCode,
      status: 'PENDING',
      createdAt: { gt: new Date(Date.now() - 2 * 60 * 60 * 1000) },
    },
    orderBy: { createdAt: 'desc' },
  });
  if (existingPending && existingPending.checkoutUrl) {
    return res.json({
      invoiceId: existingPending.id,
      orderId:   existingPending.orderId,
      checkoutUrl: existingPending.checkoutUrl,
      reused: true,
    });
  }

  const orderId = `POSIVA-${tenant.id}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

  const provider = getPaymentProvider();
  const publicAppUrl = (process.env.PUBLIC_APP_URL || 'http://localhost:5173').replace(/\/$/, '');
  const successUrl = `${publicAppUrl}/billing?status=success&order=${encodeURIComponent(orderId)}`;
  const failureUrl = `${publicAppUrl}/billing?status=failed&order=${encodeURIComponent(orderId)}`;

  // Bikin invoice ke provider DULU; kalau sukses baru insert ke DB.
  // Tujuan: tidak meninggalkan baris orphan kalau gateway error.
  let providerResult;
  try {
    providerResult = await provider.createInvoice({
      orderId,
      amount: plan.price,
      description: `Langganan ${plan.name} — ${tenant.name}`,
      customer: {
        email: tenant.contactEmail || undefined,
        name:  tenant.name,
        phone: tenant.contactPhone || undefined,
      },
      successUrl,
      failureUrl,
      expiresAt,
    });
  } catch (err) {
    console.error('[billing] provider.createInvoice gagal:', err.message, err.raw);
    return res.status(502).json({
      message: 'Gagal membuat invoice di payment gateway',
      detail: err.message,
    });
  }

  const invoice = await rawPrisma.invoice.create({
    data: {
      tenantId:        tenant.id,
      planCode:        plan.code,
      amount:          plan.price,
      status:          'PENDING',
      orderId,
      provider:        provider.name,
      externalRef:     providerResult.externalRef,
      checkoutUrl:     providerResult.checkoutUrl,
      expiresAt,
      createdByUserId: req.user.id,
      rawResponse:     providerResult.raw,
    },
  });

  await logActivity({
    userId: req.user.id,
    action: 'billing_checkout',
    entity: 'invoice',
    entityId: invoice.id,
    description: `Buat invoice ${plan.name} (Rp ${plan.price.toLocaleString('id-ID')})`,
    ipAddress: req.ip,
  });

  res.status(201).json({
    invoiceId: invoice.id,
    orderId:   invoice.orderId,
    checkoutUrl: invoice.checkoutUrl,
    reused: false,
  });
}));

// ------- POST dev/simulate-paid (NON-PRODUCTION ONLY) -------
// Dipakai untuk test flow akhir tanpa harus setup tunnel webhook di dev.
router.post('/dev/simulate-paid/:invoiceId', authorize('admin'), asyncHandler(async (req, res) => {
  if (process.env.NODE_ENV === 'production') {
    return res.status(404).json({ message: 'Endpoint tidak tersedia' });
  }
  const invoiceId = parseInt(req.params.invoiceId, 10);
  const invoice = await rawPrisma.invoice.findFirst({
    where: { id: invoiceId, tenantId: req.tenantId },
  });
  if (!invoice) return res.status(404).json({ message: 'Invoice tidak ditemukan' });
  if (invoice.status === 'PAID') {
    return res.status(200).json({ message: 'Invoice sudah PAID', invoice });
  }

  const updated = await activateSubscriptionFromInvoice({
    invoice,
    paymentType: 'DEV_SIMULATED',
    paidAt: new Date(),
    raw: { simulated: true, by: req.user.username },
  });

  invalidateTenant(req.tenantId);

  await logActivity({
    userId: req.user.id,
    action: 'billing_simulate_paid',
    entity: 'invoice',
    entityId: invoice.id,
    description: `[DEV] Simulate PAID invoice ${invoice.orderId}`,
    ipAddress: req.ip,
  });

  res.json({ message: 'Invoice ditandai PAID (dev)', invoice: updated });
}));

export default router;
