import { Router } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { rawPrisma } from '../lib/prisma.js';
import { asyncHandler } from '../middleware/error.js';
import { normalizeSlug, isValidSlug, isReservedSlug } from '../lib/slug.js';
import { logActivity } from '../lib/logger.js';
import { getPaymentProvider } from '../lib/payments/index.js';
import { activateSubscriptionFromInvoice } from '../lib/billing.js';
import { invalidateTenant } from '../lib/tenantCache.js';

const router = Router();

// Caddy on-demand TLS "ask" endpoint.
// Caddy memanggil `GET /api/public/tls-ask?domain=<host>`. Kita balas:
//   - 200 untuk domain yang valid (root, www, atau slug tenant yang ada / akan dibuat)
//   - 404 kalau tidak diizinkan → Caddy tidak akan issue cert
// Referensi: https://caddyserver.com/docs/caddyfile/options#on_demand-tls
router.get('/tls-ask', asyncHandler(async (req, res) => {
  const domain = String(req.query.domain || '').toLowerCase().trim();
  if (!domain) return res.status(400).end();

  const baseDomain = (process.env.APP_BASE_DOMAIN || '').toLowerCase();
  if (!baseDomain) return res.status(404).end();

  // Root/www
  if (domain === baseDomain || domain === `www.${baseDomain}`) return res.status(200).end();

  // Subdomain *.baseDomain — hanya izinkan label tunggal (tidak multi-level)
  if (!domain.endsWith('.' + baseDomain)) return res.status(404).end();
  const prefix = domain.slice(0, -baseDomain.length - 1);
  if (prefix.includes('.')) return res.status(404).end();

  // Label harus valid slug
  if (!/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])?$/.test(prefix)) return res.status(404).end();

  // Untuk subdomain reserved (www, app, api, admin, dst.) langsung izinkan (frontend handle)
  const reserved = new Set((process.env.RESERVED_SLUGS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
  if (reserved.has(prefix)) return res.status(200).end();

  // Cek tenant ada — tolerate tenant yang masih ACTIVE/TRIAL/SUSPENDED; CANCELLED tolak.
  const tenant = await rawPrisma.tenant.findUnique({ where: { slug: prefix }, select: { status: true } });
  if (!tenant || tenant.status === 'CANCELLED') return res.status(404).end();
  return res.status(200).end();
}));

// Rate limit signup: 20/jam/IP
const signupLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  message: { message: 'Terlalu banyak percobaan signup dari IP ini, coba lagi nanti.' },
});

const signupSchema = z.object({
  tenantName: z.string().min(2).max(100),
  slug: z.string().min(3).max(40),
  ownerName: z.string().min(2).max(100),
  username: z.string().min(3).max(30).regex(/^[a-zA-Z0-9_]+$/, 'Username hanya huruf/angka/garis bawah'),
  password: z.string().min(6).max(72),
  contactEmail: z.string().email().optional().nullable(),
  contactPhone: z.string().min(6).max(20).optional().nullable(),
  // Honeypot anti-bot fields. Bot biasanya auto-fill semua input.
  // - website: field hidden yang harus kosong
  // - formStartedAt: timestamp render form; submit < 2 detik setelah render = bot
  website: z.string().max(0, 'bot').optional().nullable(),
  formStartedAt: z.number().int().positive().optional(),
});

// Cek ketersediaan slug (dipanggil frontend saat user ngetik)
router.get('/check-slug', asyncHandler(async (req, res) => {
  const raw = String(req.query.slug || '');
  const slug = normalizeSlug(raw);
  if (!isValidSlug(slug)) {
    return res.json({ slug, available: false, reason: 'invalid' });
  }
  if (isReservedSlug(slug)) {
    return res.json({ slug, available: false, reason: 'reserved' });
  }
  const existing = await rawPrisma.tenant.findUnique({ where: { slug } });
  if (existing) return res.json({ slug, available: false, reason: 'taken' });
  return res.json({ slug, available: true });
}));

// Info publik tenant (untuk halaman login tenant)
router.get('/tenant/:slug', asyncHandler(async (req, res) => {
  const slug = normalizeSlug(req.params.slug);
  const tenant = await rawPrisma.tenant.findUnique({
    where: { slug },
    select: { slug: true, name: true, status: true },
  });
  if (!tenant) return res.status(404).json({ message: 'Toko tidak ditemukan' });
  res.json(tenant);
}));

// Signup tenant baru + user admin sekaligus.
router.post('/signup', signupLimiter, asyncHandler(async (req, res) => {
  const data = signupSchema.parse(req.body);
  const slug = normalizeSlug(data.slug);

  // Anti-bot check: honeypot + timing.
  // Balik 400 generic supaya bot tidak belajar alasan penolakan.
  if (data.website) {
    console.warn('[signup] rejected: honeypot filled', { ip: req.ip });
    return res.status(400).json({ message: 'Data tidak valid' });
  }
  if (data.formStartedAt && Date.now() - data.formStartedAt < 2000) {
    console.warn('[signup] rejected: too fast', { ip: req.ip, delta: Date.now() - data.formStartedAt });
    return res.status(400).json({ message: 'Data tidak valid' });
  }

  if (!isValidSlug(slug)) {
    return res.status(400).json({ message: 'Kode toko tidak valid (3–40 karakter, huruf kecil/angka/strip)' });
  }
  if (isReservedSlug(slug)) {
    return res.status(400).json({ message: 'Kode toko ini dicadangkan, pilih yang lain' });
  }

  const existing = await rawPrisma.tenant.findUnique({ where: { slug } });
  if (existing) {
    return res.status(409).json({ message: 'Kode toko sudah dipakai' });
  }

  const trialDays = parseInt(process.env.TRIAL_DAYS || '14', 10);
  const trialEndsAt = new Date();
  trialEndsAt.setDate(trialEndsAt.getDate() + trialDays);

  const hash = await bcrypt.hash(data.password, parseInt(process.env.BCRYPT_ROUNDS || '10', 10));

  // Atomic: buat tenant, buat user admin, update ownerUserId.
  const { tenant, user } = await rawPrisma.$transaction(async (tx) => {
    const tenant = await tx.tenant.create({
      data: {
        slug,
        name: data.tenantName,
        status: 'TRIAL',
        plan: 'TRIAL',
        trialEndsAt,
        contactEmail: data.contactEmail || null,
        contactPhone: data.contactPhone || null,
      },
    });

    const user = await tx.user.create({
      data: {
        tenantId: tenant.id,
        name: data.ownerName,
        username: data.username.toLowerCase(),
        password: hash,
        role: 'admin',
        isActive: true,
        mustChangePwd: false,
      },
    });

    await tx.tenant.update({
      where: { id: tenant.id },
      data: { ownerUserId: user.id },
    });

    return { tenant, user };
  });

  // Log signup
  await logActivity({
    tenantId: tenant.id,
    userId: user.id,
    action: 'tenant_signup',
    entity: 'tenant',
    entityId: tenant.id,
    description: `Signup toko ${tenant.slug} oleh ${user.username}`,
    ipAddress: req.ip,
  });

  const token = jwt.sign(
    {
      id: user.id,
      username: user.username,
      role: user.role,
      name: user.name,
      tenantId: tenant.id,
      tenantSlug: tenant.slug,
    },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '12h' }
  );

  res.status(201).json({
    token,
    user: {
      id: user.id,
      name: user.name,
      username: user.username,
      role: user.role,
      mustChangePwd: user.mustChangePwd,
    },
    tenant: {
      id: tenant.id,
      slug: tenant.slug,
      name: tenant.name,
      status: tenant.status,
      plan: tenant.plan,
      trialEndsAt: tenant.trialEndsAt,
    },
  });
}));

// =====================================================================
// Billing webhook (publik, signature-verified).
// Mount: POST /api/public/billing/webhook/:provider
// Xendit akan POST ke sini dengan header x-callback-token.
// =====================================================================
router.post('/billing/webhook/:provider', asyncHandler(async (req, res) => {
  const provider = getPaymentProvider(req.params.provider);

  if (!provider.verifyWebhookSignature(req)) {
    console.warn('[webhook] signature invalid', { provider: provider.name, ip: req.ip });
    return res.status(401).json({ message: 'Signature tidak valid' });
  }

  const parsed = provider.parseWebhook(req.body);
  if (!parsed.orderId && !parsed.externalRef) {
    return res.status(400).json({ message: 'Payload tidak dikenali' });
  }

  // Cari invoice berdasarkan orderId (primary) atau externalRef (fallback).
  const invoice = await rawPrisma.invoice.findFirst({
    where: parsed.orderId
      ? { orderId: parsed.orderId }
      : { provider: provider.name, externalRef: parsed.externalRef },
  });

  if (!invoice) {
    console.warn('[webhook] invoice tidak ditemukan', parsed);
    // Balas 200 supaya Xendit tidak retry terus untuk invoice yang memang
    // tidak ada di sistem kita (misal test kirim manual dari dashboard).
    return res.status(200).json({ message: 'Invoice tidak ditemukan, diabaikan' });
  }

  // Sanity check jumlah kalau provider kasih.
  if (parsed.amount && parsed.amount !== invoice.amount) {
    console.warn('[webhook] jumlah berbeda', { invoice: invoice.amount, gotten: parsed.amount });
  }

  if (parsed.status === 'PAID') {
    await activateSubscriptionFromInvoice({
      invoice,
      paymentType: parsed.paymentType,
      paidAt: parsed.paidAt || new Date(),
      raw: parsed.raw,
    });
    invalidateTenant(invoice.tenantId);
  } else if (parsed.status === 'EXPIRED' || parsed.status === 'FAILED') {
    await rawPrisma.invoice.update({
      where: { id: invoice.id },
      data: {
        status: parsed.status,
        paymentType: parsed.paymentType || invoice.paymentType,
        rawResponse: parsed.raw,
      },
    });
  }
  // status PENDING → biar saja, nothing to do.

  res.json({ received: true });
}));

export default router;
