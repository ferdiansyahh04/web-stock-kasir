// Unit test untuk path-pattern parsing di uploadGuard.
// Test di sini fokus ke path matching (tenant scope detection),
// bukan JWT verify (yang butuh integration).
import { describe, it, expect } from 'vitest';

const TENANT_SCOPED_SCOPES = new Set(['products', 'qris']);

function parseTarget(url) {
  const path = url.split('?')[0];
  const segs = path.split('/').filter(Boolean);
  if (segs.length < 3 || !TENANT_SCOPED_SCOPES.has(segs[0])) return null;
  const tid = parseInt(segs[1], 10);
  if (!Number.isFinite(tid)) return null;
  return { scope: segs[0], tenantId: tid, file: segs.slice(2).join('/') };
}

describe('upload path parsing (SEC4)', () => {
  it('mengenali products/<tid>/<file>', () => {
    expect(parseTarget('/products/5/abc-main.webp'))
      .toEqual({ scope: 'products', tenantId: 5, file: 'abc-main.webp' });
  });
  it('mengenali qris/<tid>/<file>', () => {
    expect(parseTarget('/qris/12/qris-foo.webp'))
      .toEqual({ scope: 'qris', tenantId: 12, file: 'qris-foo.webp' });
  });
  it('skip file di root (legacy / non-tenant)', () => {
    expect(parseTarget('/logo.png')).toBeNull();
    expect(parseTarget('/foo/bar.webp')).toBeNull();
  });
  it('skip kalau scope tidak di whitelist', () => {
    expect(parseTarget('/secrets/5/file.webp')).toBeNull();
  });
  it('reject tenantId NaN', () => {
    expect(parseTarget('/products/abc/file.webp')).toBeNull();
  });
  it('handle query string', () => {
    expect(parseTarget('/products/5/file.webp?v=1')?.tenantId).toBe(5);
  });
});
