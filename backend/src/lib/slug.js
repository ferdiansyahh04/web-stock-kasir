// Slug tenant: lowercase, 3–40 char, huruf/angka/strip, tidak boleh berawal/akhir strip,
// tidak boleh double strip, dan tidak termasuk reserved list.

const SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])?$/;

export function normalizeSlug(input) {
  if (typeof input !== 'string') return '';
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

export function isValidSlug(slug) {
  if (!slug) return false;
  if (slug.length < 3 || slug.length > 40) return false;
  return SLUG_REGEX.test(slug);
}

export function getReservedSlugs() {
  const raw = process.env.RESERVED_SLUGS || '';
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
}

export function isReservedSlug(slug) {
  return getReservedSlugs().has(String(slug).toLowerCase());
}
