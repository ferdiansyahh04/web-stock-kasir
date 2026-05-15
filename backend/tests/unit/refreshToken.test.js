// Unit tests untuk refresh token primitives — fokus ke wire format,
// hash determinism, cookie helpers. Rotate-flow yang full pakai DB butuh
// integration test (gated TEST_DATABASE_URL).
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock prisma sebelum import SUT.
vi.mock('../../src/lib/prisma.js', () => ({
  rawPrisma: {
    refreshToken: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    $transaction: vi.fn(async (fn) => fn({ refreshToken: { create: vi.fn(), update: vi.fn() } })),
  },
  default: {},
}));

const { rawPrisma } = await import('../../src/lib/prisma.js');
const {
  setRefreshCookie,
  clearRefreshCookie,
  readRefreshCookie,
  findByRawToken,
  rotateRefreshToken,
} = await import('../../src/lib/refreshToken.js');

// =============================================================================
// Cookie helpers
// =============================================================================
function mockRes() {
  let headers = {};
  return {
    setHeader: (k, v) => { headers[k] = v; },
    getHeader: (k) => headers[k],
    headers: () => headers,
  };
}

describe('cookie helpers', () => {
  it('setRefreshCookie pakai HttpOnly + Path=/api', () => {
    const res = mockRes();
    setRefreshCookie(res, 'aaaaaaaaaaaaaaaa.bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      new Date(Date.now() + 60_000));
    const v = String(res.getHeader('Set-Cookie'));
    expect(v).toContain('posiva_rt=');
    expect(v).toContain('Path=/api');
    expect(v).toContain('HttpOnly');
    expect(v).toContain('SameSite=Lax');
  });

  it('clearRefreshCookie set Max-Age=0', () => {
    const res = mockRes();
    clearRefreshCookie(res);
    expect(String(res.getHeader('Set-Cookie'))).toContain('Max-Age=0');
  });

  it('readRefreshCookie ambil nilai dari cookie header', () => {
    const req = { headers: { cookie: 'foo=bar; posiva_rt=abc.def; baz=qux' } };
    expect(readRefreshCookie(req)).toBe('abc.def');
  });

  it('readRefreshCookie return null kalau tidak ada', () => {
    expect(readRefreshCookie({ headers: {} })).toBeNull();
    expect(readRefreshCookie({ headers: { cookie: 'foo=bar' } })).toBeNull();
  });
});

// =============================================================================
// findByRawToken (parser + hash)
// =============================================================================
describe('findByRawToken', () => {
  beforeEach(() => {
    rawPrisma.refreshToken.findUnique.mockReset();
  });

  it('reject string tanpa titik', async () => {
    expect(await findByRawToken('abc')).toBeNull();
  });
  it('reject id panjang salah', async () => {
    expect(await findByRawToken('xyz.abcdef')).toBeNull();
  });
  it('reject karakter non-hex', async () => {
    const id = 'g'.repeat(32);
    const secret = 'h'.repeat(64);
    expect(await findByRawToken(`${id}.${secret}`)).toBeNull();
  });
  it('return null kalau row tidak ada', async () => {
    rawPrisma.refreshToken.findUnique.mockResolvedValue(null);
    const id = 'a'.repeat(32);
    const secret = 'b'.repeat(64);
    expect(await findByRawToken(`${id}.${secret}`)).toBeNull();
  });
  it('return null kalau secret hash tidak cocok', async () => {
    rawPrisma.refreshToken.findUnique.mockResolvedValue({
      id: 'a'.repeat(32),
      secretHash: 'c'.repeat(64),
    });
    const id = 'a'.repeat(32);
    const secret = 'b'.repeat(64);
    expect(await findByRawToken(`${id}.${secret}`)).toBeNull();
  });
  it('return row kalau secret hash cocok', async () => {
    // sha256('b' * 64) hex
    const crypto = await import('node:crypto');
    const secret = 'b'.repeat(64);
    const expectedHash = crypto.createHash('sha256').update(secret, 'utf8').digest('hex');
    const id = 'a'.repeat(32);
    rawPrisma.refreshToken.findUnique.mockResolvedValue({
      id, secretHash: expectedHash, userId: 1, family: 'fam',
    });
    const row = await findByRawToken(`${id}.${secret}`);
    expect(row).not.toBeNull();
    expect(row.userId).toBe(1);
  });
});

// =============================================================================
// rotateRefreshToken — branch testing dengan mock
// =============================================================================
describe('rotateRefreshToken', () => {
  beforeEach(() => {
    rawPrisma.refreshToken.findUnique.mockReset();
    rawPrisma.refreshToken.updateMany.mockReset();
  });

  it('return null untuk token format invalid', async () => {
    expect(await rotateRefreshToken({ rawToken: 'invalid' })).toBeNull();
  });

  it('return null kalau token expired', async () => {
    const crypto = await import('node:crypto');
    const id = 'a'.repeat(32);
    const secret = 'b'.repeat(64);
    rawPrisma.refreshToken.findUnique.mockResolvedValue({
      id,
      secretHash: crypto.createHash('sha256').update(secret).digest('hex'),
      expiresAt: new Date(Date.now() - 1000),
      revokedAt: null,
      rotatedAt: null,
    });
    expect(await rotateRefreshToken({ rawToken: `${id}.${secret}` })).toBeNull();
  });

  it('return null kalau token revoked', async () => {
    const crypto = await import('node:crypto');
    const id = 'a'.repeat(32);
    const secret = 'b'.repeat(64);
    rawPrisma.refreshToken.findUnique.mockResolvedValue({
      id,
      secretHash: crypto.createHash('sha256').update(secret).digest('hex'),
      expiresAt: new Date(Date.now() + 60000),
      revokedAt: new Date(Date.now() - 1000),
      revokedReason: 'logout',
      rotatedAt: null,
    });
    expect(await rotateRefreshToken({ rawToken: `${id}.${secret}` })).toBeNull();
  });

  it('detect reuse setelah grace expired → revoke family', async () => {
    const crypto = await import('node:crypto');
    const id = 'a'.repeat(32);
    const secret = 'b'.repeat(64);
    rawPrisma.refreshToken.findUnique.mockResolvedValue({
      id,
      family: 'fam-x',
      userId: 1,
      secretHash: crypto.createHash('sha256').update(secret).digest('hex'),
      expiresAt: new Date(Date.now() + 60000),
      revokedAt: null,
      // Rotated 5 menit lalu (>> grace 60 detik)
      rotatedAt: new Date(Date.now() - 5 * 60 * 1000),
      replacedById: 'b'.repeat(32),
    });
    rawPrisma.refreshToken.updateMany.mockResolvedValue({ count: 3 });

    const result = await rotateRefreshToken({ rawToken: `${id}.${secret}` });
    expect(result).toEqual({ revoked: true });
    expect(rawPrisma.refreshToken.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { family: 'fam-x', revokedAt: null },
        data: expect.objectContaining({ revokedReason: 'reuse_detected' }),
      })
    );
  });
});
