// Unit test pattern validasi Idempotency-Key header.
// Validator inline di transaction.routes.js, kita re-test pattern yang sama.
import { describe, it, expect } from 'vitest';

const KEY_RE = /^[A-Za-z0-9_-]{16,128}$/;

describe('Idempotency-Key validator', () => {
  it('terima UUID v4 (36 chars)', () => {
    expect(KEY_RE.test('550e8400-e29b-41d4-a716-446655440000')).toBe(true);
  });
  it('terima format custom trx-<ts>-<rand>', () => {
    expect(KEY_RE.test('trx-1234567890-abc123def0')).toBe(true);
  });
  it('tolak terlalu pendek (<16)', () => {
    expect(KEY_RE.test('short-key')).toBe(false);
  });
  it('tolak karakter aneh', () => {
    expect(KEY_RE.test('key with space 1234567890abc')).toBe(false);
    expect(KEY_RE.test('key/with/slash/1234567890abc')).toBe(false);
    expect(KEY_RE.test('<script>alert(1)</script>x')).toBe(false);
  });
  it('tolak terlalu panjang (>128)', () => {
    expect(KEY_RE.test('a'.repeat(129))).toBe(false);
  });
  it('tolak string kosong', () => {
    expect(KEY_RE.test('')).toBe(false);
  });
});
