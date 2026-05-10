// AsyncLocalStorage-based tenant context.
// Setiap request akan dibungkus dalam context yang menyimpan { tenantId, tenantSlug, userId }.
// Prisma extension akan membaca tenantId dari sini untuk auto-inject ke query.

import { AsyncLocalStorage } from 'node:async_hooks';

const storage = new AsyncLocalStorage();

export function runWithTenantContext(context, fn) {
  return storage.run(context, fn);
}

export function getTenantContext() {
  return storage.getStore() || null;
}

export function getTenantId() {
  const ctx = storage.getStore();
  return ctx?.tenantId ?? null;
}

export function getTenantSlug() {
  const ctx = storage.getStore();
  return ctx?.tenantSlug ?? null;
}

/**
 * Jalankan callback dengan tenantId sementara di-override.
 * Dipakai oleh seed atau skrip migrasi yang perlu eksekusi operasi lintas tenant.
 */
export function withTenantId(tenantId, fn) {
  const existing = storage.getStore() || {};
  return storage.run({ ...existing, tenantId }, fn);
}

/**
 * Jalankan callback tanpa tenant context (akses raw untuk signup / maintenance).
 * Berbeda dari withTenantId(null) karena extension akan menolak model scoped tanpa tenantId.
 * Pakai rawPrisma langsung di handler.
 */
