// Unit test untuk helper timezone-aware (lib/time.js).
// Asumsi: APP_TIMEZONE=Asia/Jakarta (set di tests/setup.js).
import { describe, it, expect } from 'vitest';
import { startOfDay, startOfMonth, startOfDaysAgo, formatDateKey } from '../../src/lib/time.js';

describe('startOfDay (Asia/Jakarta)', () => {
  it('mengembalikan 00:00 lokal WIB untuk timestamp tengah hari', () => {
    // 2026-05-15 12:34 WIB = 2026-05-15 05:34 UTC
    const noon = new Date('2026-05-15T05:34:00.000Z');
    const sod = startOfDay(noon);
    // 00:00 WIB = 17:00 UTC hari sebelumnya (UTC+7)
    expect(sod.toISOString()).toBe('2026-05-14T17:00:00.000Z');
  });

  it('konsisten kalau dipanggil pada 23:30 WIB', () => {
    // 2026-05-15 23:30 WIB = 2026-05-15 16:30 UTC → start of day = 2026-05-14 17:00 UTC
    const lateNight = new Date('2026-05-15T16:30:00.000Z');
    const sod = startOfDay(lateNight);
    expect(sod.toISOString()).toBe('2026-05-14T17:00:00.000Z');
  });

  it('hari berikutnya kalau dipanggil 00:30 WIB hari berikutnya', () => {
    // 2026-05-16 00:30 WIB = 2026-05-15 17:30 UTC
    const earlyMorning = new Date('2026-05-15T17:30:00.000Z');
    const sod = startOfDay(earlyMorning);
    expect(sod.toISOString()).toBe('2026-05-15T17:00:00.000Z');
  });
});

describe('startOfMonth (Asia/Jakarta)', () => {
  it('1 Mei 00:00 WIB untuk tanggal manapun di bulan Mei', () => {
    const mid = new Date('2026-05-15T05:00:00.000Z'); // 12 WIB
    const som = startOfMonth(mid);
    // 1 Mei 00:00 WIB = 30 April 17:00 UTC
    expect(som.toISOString()).toBe('2026-04-30T17:00:00.000Z');
  });
});

describe('startOfDaysAgo', () => {
  it('mengembalikan awal hari N hari lalu', () => {
    const today = new Date('2026-05-15T05:00:00.000Z');
    const sevenAgo = startOfDaysAgo(7, today);
    const sodToday = startOfDay(today);
    expect(sodToday.getTime() - sevenAgo.getTime()).toBe(7 * 24 * 60 * 60 * 1000);
  });
});

describe('formatDateKey', () => {
  it('format YYYY-MM-DD lokal (bukan UTC)', () => {
    // 2026-05-15 23:30 WIB → di UTC 16:30, tapi key harus tetap 2026-05-15
    const lateNight = new Date('2026-05-15T16:30:00.000Z');
    expect(formatDateKey(lateNight)).toBe('2026-05-15');

    // 2026-05-16 00:30 WIB → 2026-05-15 17:30 UTC; key WIB = 2026-05-16
    const earlyMorning = new Date('2026-05-15T17:30:00.000Z');
    expect(formatDateKey(earlyMorning)).toBe('2026-05-16');
  });
});
