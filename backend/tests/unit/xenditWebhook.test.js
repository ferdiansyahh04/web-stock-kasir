// Unit test untuk Xendit webhook signature verification + parse.
// Pakai object req-mock minimal yang punya .get().
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { verifyWebhookSignature, parseWebhook } from '../../src/lib/payments/xendit.js';

function mockReq(headers = {}) {
  return {
    get: (name) => headers[name.toLowerCase()],
  };
}

describe('verifyWebhookSignature', () => {
  let originalToken;
  let originalEnv;
  beforeEach(() => {
    originalToken = process.env.XENDIT_WEBHOOK_TOKEN;
    originalEnv = process.env.NODE_ENV;
  });
  afterEach(() => {
    process.env.XENDIT_WEBHOOK_TOKEN = originalToken || '';
    process.env.NODE_ENV = originalEnv || 'test';
  });

  it('terima kalau token cocok (timing-safe compare)', () => {
    process.env.XENDIT_WEBHOOK_TOKEN = 'abc123secret';
    const req = mockReq({ 'x-callback-token': 'abc123secret' });
    expect(verifyWebhookSignature(req)).toBe(true);
  });

  it('tolak kalau token salah meski panjang sama', () => {
    process.env.XENDIT_WEBHOOK_TOKEN = 'abc123secret';
    const req = mockReq({ 'x-callback-token': 'abc123secrey' });
    expect(verifyWebhookSignature(req)).toBe(false);
  });

  it('tolak kalau token panjang berbeda (tidak masuk loop compare)', () => {
    process.env.XENDIT_WEBHOOK_TOKEN = 'abc123secret';
    const req = mockReq({ 'x-callback-token': 'abc' });
    expect(verifyWebhookSignature(req)).toBe(false);
  });

  it('tolak kalau header tidak ada', () => {
    process.env.XENDIT_WEBHOOK_TOKEN = 'abc123secret';
    const req = mockReq({});
    expect(verifyWebhookSignature(req)).toBe(false);
  });

  it('di production: tolak kalau XENDIT_WEBHOOK_TOKEN kosong', () => {
    process.env.XENDIT_WEBHOOK_TOKEN = '';
    process.env.NODE_ENV = 'production';
    const req = mockReq({ 'x-callback-token': 'anything' });
    expect(verifyWebhookSignature(req)).toBe(false);
  });

  it('di dev: izinkan kalau XENDIT_WEBHOOK_TOKEN kosong (untuk lokal test)', () => {
    process.env.XENDIT_WEBHOOK_TOKEN = '';
    process.env.NODE_ENV = 'development';
    const req = mockReq({});
    expect(verifyWebhookSignature(req)).toBe(true);
  });
});

describe('parseWebhook', () => {
  it('map status PAID/SETTLED → PAID', () => {
    expect(parseWebhook({ status: 'PAID' }).status).toBe('PAID');
    expect(parseWebhook({ status: 'SETTLED' }).status).toBe('PAID');
    expect(parseWebhook({ status: 'paid' }).status).toBe('PAID');
  });
  it('default ke PENDING untuk status tidak dikenal', () => {
    expect(parseWebhook({ status: 'WEIRD' }).status).toBe('PENDING');
    expect(parseWebhook({}).status).toBe('PENDING');
  });
  it('ambil orderId dari external_id', () => {
    expect(parseWebhook({ external_id: 'POSIVA-1-XYZ' }).orderId).toBe('POSIVA-1-XYZ');
  });
  it('parse paid_at ke Date', () => {
    const r = parseWebhook({ paid_at: '2026-05-15T10:00:00.000Z' });
    expect(r.paidAt).toBeInstanceOf(Date);
    expect(r.paidAt.toISOString()).toBe('2026-05-15T10:00:00.000Z');
  });
});
