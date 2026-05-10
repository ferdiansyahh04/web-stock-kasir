// Cache tenant sederhana berbasis Map + TTL.
// Dipakai untuk resolve slug → tenant saat login & endpoint publik,
// supaya tidak hit DB untuk tiap request.

import { rawPrisma } from './prisma.js';

const TTL_MS = 60_000; // 60 detik
const bySlug = new Map(); // slug → { data, expiresAt }
const byId = new Map();   // id   → { data, expiresAt }

function now() { return Date.now(); }

function setBoth(tenant) {
  const entry = { data: tenant, expiresAt: now() + TTL_MS };
  bySlug.set(tenant.slug, entry);
  byId.set(tenant.id, entry);
}

export async function getTenantBySlug(slug) {
  if (!slug) return null;
  const key = String(slug).toLowerCase();
  const cached = bySlug.get(key);
  if (cached && cached.expiresAt > now()) return cached.data;

  const tenant = await rawPrisma.tenant.findUnique({ where: { slug: key } });
  if (tenant) setBoth(tenant);
  return tenant;
}

export async function getTenantById(id) {
  if (!id) return null;
  const cached = byId.get(id);
  if (cached && cached.expiresAt > now()) return cached.data;

  const tenant = await rawPrisma.tenant.findUnique({ where: { id } });
  if (tenant) setBoth(tenant);
  return tenant;
}

export function invalidateTenant(slugOrId) {
  if (typeof slugOrId === 'number') {
    const entry = byId.get(slugOrId);
    if (entry) bySlug.delete(entry.data.slug);
    byId.delete(slugOrId);
  } else if (typeof slugOrId === 'string') {
    const entry = bySlug.get(slugOrId.toLowerCase());
    if (entry) byId.delete(entry.data.id);
    bySlug.delete(slugOrId.toLowerCase());
  }
}

export function invalidateAll() {
  bySlug.clear();
  byId.clear();
}
