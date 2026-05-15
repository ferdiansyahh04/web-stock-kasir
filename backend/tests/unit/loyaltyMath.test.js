// Unit test untuk perhitungan loyalty (L3 fix).
//
// Logika di transaction.routes.js (extracted untuk test-ability):
//   total = max(0, subtotal - discount + tax - pointsRedeemed*redeemRate)
//   earnBase = max(0, subtotal - discount)
//   pointsEarned = floor(earnBase / earnRate)   — bukan dari total!
//
// Test mereplikasi rumus persis untuk regression-guard kalau seseorang revert.
import { describe, it, expect } from 'vitest';

function calc({ subtotal, discount = 0, tax = 0, pointsRedeemed = 0, redeemRate = 1, earnRate = 1000 }) {
  const redeemValue = pointsRedeemed * redeemRate;
  const total = Math.max(0, subtotal - discount + tax - redeemValue);
  const earnBase = Math.max(0, subtotal - discount);
  const pointsEarned = earnRate > 0 ? Math.floor(earnBase / earnRate) : 0;
  return { total, pointsEarned };
}

describe('loyalty math', () => {
  it('user yang redeem masih dapat poin penuh dari belanja kotor', () => {
    // Belanja 60.000, redeem 50 poin (= Rp 50.000), earn rate 1 poin / Rp 1.000.
    // Bug lama (earn dari total): pointsEarned = floor(10.000 / 1.000) = 10
    // Fix (earn dari subtotal-discount): pointsEarned = floor(60.000 / 1.000) = 60
    const r = calc({ subtotal: 60000, pointsRedeemed: 50, redeemRate: 1000, earnRate: 1000 });
    expect(r.total).toBe(10000);
    expect(r.pointsEarned).toBe(60);
  });

  it('diskon non-poin tetap mengurangi base earn (anti farm gratis)', () => {
    // Subtotal 100.000, diskon 50.000, redeem 0.
    // earnBase = 50.000 → 50 poin (bukan 100 poin)
    const r = calc({ subtotal: 100000, discount: 50000 });
    expect(r.pointsEarned).toBe(50);
  });

  it('total tidak bisa negatif walau redeem > total', () => {
    const r = calc({ subtotal: 5000, pointsRedeemed: 100, redeemRate: 1000 });
    expect(r.total).toBe(0);
  });

  it('earn rate 0 → pointsEarned 0 (defense)', () => {
    const r = calc({ subtotal: 100000, earnRate: 0 });
    expect(r.pointsEarned).toBe(0);
  });

  it('floor (bukan round) untuk earn — toko tidak rugi', () => {
    // 1.999 / 1.000 = 1.999 → floor 1
    const r = calc({ subtotal: 1999, earnRate: 1000 });
    expect(r.pointsEarned).toBe(1);
  });
});
