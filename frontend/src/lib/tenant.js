// Helper baca slug tenant dari URL.
// Pola yang didukung (urut prioritas):
//   1. subdomain: <slug>.domain.tld
//   2. path:      /t/<slug>/...
// Dipakai halaman Login/Signup untuk auto-fill "Kode Toko".

const APP_BASE_DOMAIN = (import.meta.env.VITE_APP_BASE_DOMAIN || '').toLowerCase();

// Subdomain di-ignore kalau:
//   - cocok dengan base domain persis
//   - merupakan slug reserved (landing, www)
const IGNORED_SUBDOMAINS = new Set(['', 'www', 'app', 'admin', 'api', 'public']);

export function getSlugFromLocation() {
  // Path: /t/<slug>/...
  const m = window.location.pathname.match(/^\/t\/([a-z0-9-]{3,40})(?:\/|$)/i);
  if (m) return m[1].toLowerCase();

  // Subdomain
  const host = window.location.hostname.toLowerCase();
  if (!host || host === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(host)) return '';

  // Jika APP_BASE_DOMAIN di-set, pakai itu; kalau tidak, fallback ke heuristik (host.split('.') pertama).
  if (APP_BASE_DOMAIN && host.endsWith('.' + APP_BASE_DOMAIN)) {
    const prefix = host.slice(0, -APP_BASE_DOMAIN.length - 1);
    // prefix bisa multi-level (sub.tenant), ambil paling kiri
    const leftmost = prefix.split('.')[0];
    if (IGNORED_SUBDOMAINS.has(leftmost)) return '';
    return leftmost;
  }

  // Heuristik umum: kalau host punya 3+ label, label paling kiri = slug.
  const parts = host.split('.');
  if (parts.length >= 3) {
    const first = parts[0];
    if (IGNORED_SUBDOMAINS.has(first)) return '';
    return first;
  }
  return '';
}

export function buildTenantUrl(slug, path = '/') {
  if (!slug) return path;
  if (APP_BASE_DOMAIN) {
    const scheme = window.location.protocol;
    return `${scheme}//${slug}.${APP_BASE_DOMAIN}${path}`;
  }
  // fallback path-based
  const p = path.startsWith('/') ? path : '/' + path;
  return `/t/${slug}${p}`;
}
