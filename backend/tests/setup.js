// Setup file untuk vitest. Load env minimal yang dibutuhkan unit tests.
//
// Untuk integration tests, set TEST_DATABASE_URL di shell sebelum jalankan:
//   $env:TEST_DATABASE_URL="postgresql://kasir:kasir-pass-aman@localhost:5432/kasir_test?schema=public"

import 'dotenv/config';

// Default test env supaya modul yang fail-fast (server.js) tidak meledak
// saat di-import oleh test.
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  process.env.JWT_SECRET = '0'.repeat(64); // 64 zeros → 64 char, lolos length check
}
if (!process.env.NODE_ENV) process.env.NODE_ENV = 'test';
if (!process.env.LOG_LEVEL) process.env.LOG_LEVEL = 'silent';
if (!process.env.APP_TIMEZONE) process.env.APP_TIMEZONE = 'Asia/Jakarta';

// Kalau integration test, override DATABASE_URL pakai TEST_DATABASE_URL.
if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}
