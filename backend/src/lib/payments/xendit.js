// Xendit provider — pakai Invoices API (hosted checkout).
// Docs: https://developers.xendit.co/api-reference/#create-invoice
//
// Auth: HTTP Basic dengan secret key sebagai username, password kosong.
// Webhook auth: header `x-callback-token` harus sama dengan
// XENDIT_WEBHOOK_TOKEN yang di-set di dashboard Xendit.

import { logger } from '../log.js';

const XENDIT_API = 'https://api.xendit.co';

function authHeader() {
  const key = process.env.XENDIT_SECRET_KEY;
  if (!key) throw new Error('XENDIT_SECRET_KEY belum di-set di .env');
  const basic = Buffer.from(`${key}:`).toString('base64');
  return `Basic ${basic}`;
}

/**
 * Buat Xendit Invoice (hosted checkout).
 * @returns {{ externalRef: string, checkoutUrl: string, raw: object }}
 */
export async function createInvoice({
  orderId,
  amount,
  description,
  customer,    // { email?, name?, phone? }
  successUrl,
  failureUrl,
  expiresAt,   // Date (opsional)
}) {
  const payload = {
    external_id: orderId,
    amount,
    description,
    success_redirect_url: successUrl,
    failure_redirect_url: failureUrl,
    currency: 'IDR',
    // Xendit pakai durasi dalam detik; fallback 24 jam.
    invoice_duration: expiresAt
      ? Math.max(300, Math.floor((expiresAt.getTime() - Date.now()) / 1000))
      : 24 * 60 * 60,
  };

  if (customer?.email)  payload.payer_email  = customer.email;
  if (customer?.name || customer?.email || customer?.phone) {
    payload.customer = {
      given_names:    customer?.name  || undefined,
      email:          customer?.email || undefined,
      mobile_number:  customer?.phone || undefined,
    };
  }

  const res = await fetch(`${XENDIT_API}/v2/invoices`, {
    method: 'POST',
    headers: {
      'Authorization': authHeader(),
      'Content-Type':  'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.message || data?.error_code || `HTTP ${res.status}`;
    const err = new Error(`Xendit createInvoice gagal: ${msg}`);
    err.status = res.status;
    err.raw = data;
    throw err;
  }

  return {
    externalRef: data.id,
    checkoutUrl: data.invoice_url,
    raw: data,
  };
}

/**
 * Verifikasi signature webhook Xendit via header x-callback-token.
 * Di dev, kalau XENDIT_WEBHOOK_TOKEN kosong, tetap terima (log warning)
 * supaya gampang test tanpa setup dashboard. Di produksi, WAJIB di-set.
 */
export function verifyWebhookSignature(req) {
  const expected = process.env.XENDIT_WEBHOOK_TOKEN;
  const got = req.get('x-callback-token') || '';
  if (!expected) {
    if (process.env.NODE_ENV === 'production') return false;
    // Dev only: log sekali sebagai warning supaya tidak banjir per-webhook.
    if (!verifyWebhookSignature._warned) {
      verifyWebhookSignature._warned = true;
      logger.warn('[xendit] XENDIT_WEBHOOK_TOKEN kosong — webhook tidak diverifikasi (dev mode)');
    }
    return true;
  }
  if (!got) return false;
  // Timing-safe compare
  if (got.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

/**
 * Parse body webhook Xendit → bentuk internal.
 * Xendit mengirim event `invoice.paid`, `invoice.expired`, dll.
 * Field utama: id, external_id, status, amount, payment_method, paid_at.
 */
export function parseWebhook(body) {
  const statusMap = {
    PAID:     'PAID',
    SETTLED:  'PAID',
    EXPIRED:  'EXPIRED',
    FAILED:   'FAILED',
    PENDING:  'PENDING',
  };
  const rawStatus = String(body?.status || '').toUpperCase();
  return {
    externalRef: body?.id || null,
    orderId:     body?.external_id || null,
    status:      statusMap[rawStatus] || 'PENDING',
    amount:      typeof body?.amount === 'number' ? body.amount : null,
    paymentType: body?.payment_method || body?.payment_channel || null,
    paidAt:      body?.paid_at ? new Date(body.paid_at) : null,
    raw:         body,
  };
}
