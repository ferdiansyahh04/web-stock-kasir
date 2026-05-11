// Provider-agnostic payment layer.
//
// Interface:
//   createInvoice({ orderId, amount, description, customer, successUrl, failureUrl })
//     → { externalRef, checkoutUrl, raw }
//
//   verifyWebhookSignature(req) → boolean
//
//   parseWebhook(body) → { externalRef, orderId, status, amount, paymentType, raw }
//     status: 'PAID' | 'EXPIRED' | 'FAILED' | 'PENDING'
//
// Provider di-pilih via env PAYMENT_PROVIDER. Default: xendit.

import * as xendit from './xendit.js';

const PROVIDERS = {
  xendit,
  // midtrans: (nyusul)
};

export function getPaymentProvider(name) {
  const key = (name || process.env.PAYMENT_PROVIDER || 'xendit').toLowerCase();
  const provider = PROVIDERS[key];
  if (!provider) {
    throw new Error(`Payment provider tidak dikenal: ${key}`);
  }
  return { name: key, ...provider };
}
