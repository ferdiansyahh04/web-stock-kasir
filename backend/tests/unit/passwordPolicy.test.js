// Unit test untuk SEC7 password policy.
import { describe, it, expect } from 'vitest';
import { validatePassword } from '../../src/lib/passwordPolicy.js';

describe('validatePassword', () => {
  it('terima password valid (huruf+angka, 8+ karakter)', () => {
    expect(validatePassword('rahasia12').ok).toBe(true);
    expect(validatePassword('Password1234').ok).toBe(true);
    expect(validatePassword('Toko-Saya-2026').ok).toBe(true);
  });

  it('tolak password < 8 karakter', () => {
    const r = validatePassword('abc123');
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/8 karakter/);
  });

  it('tolak password tanpa angka', () => {
    const r = validatePassword('passwordsemua');
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/angka/);
  });

  it('tolak password tanpa huruf', () => {
    const r = validatePassword('12345678');
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/huruf/);
  });

  it('tolak password sama dengan username', () => {
    const r = validatePassword('admin1234', { username: 'Admin1234' });
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/username/);
  });

  it('tolak password umum', () => {
    expect(validatePassword('password1').ok).toBe(false);
    expect(validatePassword('admin1234').ok).toBe(false);
    expect(validatePassword('kasir123').ok).toBe(false);
  });

  it('tolak > 72 char (bcrypt limit)', () => {
    expect(validatePassword('a1' + 'b'.repeat(72)).ok).toBe(false);
  });

  it('tolak input non-string', () => {
    expect(validatePassword(null).ok).toBe(false);
    expect(validatePassword(undefined).ok).toBe(false);
    expect(validatePassword(12345678).ok).toBe(false);
  });
});
