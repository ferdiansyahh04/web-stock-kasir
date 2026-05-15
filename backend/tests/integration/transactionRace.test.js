// Integration test: stock race condition + idempotency + loyalty redeem race.
//
// Butuh Postgres test DB:
//   $env:TEST_DATABASE_URL="postgresql://kasir:kasir-pass-aman@localhost:5432/kasir_test?schema=public"
//   npx prisma migrate deploy --schema prisma/schema.prisma  (sekali, terhadap test DB)
//   npm run test:int
//
// Skema test:
//   - Setup: tenant + 1 user kasir + 1 produk stok 1.
//   - Test 1: dua POST /transactions paralel rebut produk sama → tepat 1 sukses, 1 gagal.
//   - Test 2: POST sama dengan Idempotency-Key sama dua kali → response sama, hanya 1 row di DB.
//   - Test 3: dua redeem paralel dari customer yang punya 100 poin → tepat 1 sukses.
//
// Tests di-skip kalau TEST_DATABASE_URL tidak di-set.

import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';

const HAS_TEST_DB = Boolean(process.env.TEST_DATABASE_URL);
const d = HAS_TEST_DB ? describe : describe.skip;

let app;
let request;
let rawPrisma;
let token;
let tenantId;
let userId;

async function setup() {
  // Lazy import setelah env override di setup.js sudah jalan.
  const supertest = (await import('supertest')).default;
  rawPrisma = (await import('../../src/lib/prisma.js')).rawPrisma;

  // Bangun express app yang sama dengan server.js, tapi tanpa app.listen() & cron.
  // Daripada refactor server.js, kita bikin builder kecil di test:
  const expressMod = (await import('express')).default;
  const helmet = (await import('helmet')).default;
  const { errorHandler } = await import('../../src/middleware/error.js');
  const { authenticate, enforceTenantStatus } = await import('../../src/middleware/auth.js');
  const transactionRoutes = (await import('../../src/routes/transaction.routes.js')).default;
  const productRoutes = (await import('../../src/routes/product.routes.js')).default;
  const customerRoutes = (await import('../../src/routes/customer.routes.js')).default;
  const { requestIdMiddleware, httpLogger } = await import('../../src/lib/log.js');

  const localApp = expressMod();
  localApp.set('trust proxy', 1);
  localApp.use(helmet());
  localApp.use(expressMod.json({ limit: '1mb' }));
  localApp.use(requestIdMiddleware);
  localApp.use(httpLogger);

  const guarded = expressMod.Router();
  guarded.use(authenticate);
  guarded.use(enforceTenantStatus);
  guarded.use('/transactions', transactionRoutes);
  guarded.use('/products', productRoutes);
  guarded.use('/customers', customerRoutes);
  localApp.use('/api', guarded);
  localApp.use(errorHandler);

  app = localApp;
  request = supertest(app);
}

async function seed() {
  const bcrypt = (await import('bcrypt')).default;
  const jwt = (await import('jsonwebtoken')).default;

  // Bersihkan state — order penting karena FK.
  await rawPrisma.idempotencyKey.deleteMany({});
  await rawPrisma.stockMovement.deleteMany({});
  await rawPrisma.transactionItem.deleteMany({});
  await rawPrisma.transaction.deleteMany({});
  await rawPrisma.customer.deleteMany({});
  await rawPrisma.product.deleteMany({});
  await rawPrisma.activityLog.deleteMany({});
  await rawPrisma.user.deleteMany({});
  await rawPrisma.tenant.deleteMany({});

  const tenant = await rawPrisma.tenant.create({
    data: {
      slug: 'test-toko',
      name: 'Test Toko',
      status: 'ACTIVE',
      plan: 'PRO',
      loyaltyEnabled: true,
      loyaltyEarnRate: 1000,
      loyaltyRedeemRate: 1000,
    },
  });
  const user = await rawPrisma.user.create({
    data: {
      tenantId: tenant.id,
      name: 'Test Kasir',
      username: 'kasir',
      password: await bcrypt.hash('test1234', 4),
      role: 'kasir',
      isActive: true,
    },
  });

  tenantId = tenant.id;
  userId = user.id;
  token = jwt.sign(
    { id: user.id, username: user.username, role: user.role, name: user.name,
      tenantId: tenant.id, tenantSlug: tenant.slug },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
}

d('integration: transaction race & idempotency', () => {
  beforeAll(async () => { await setup(); });
  beforeEach(async () => { await seed(); });
  afterAll(async () => {
    if (rawPrisma) await rawPrisma.$disconnect();
  });

  it('stok 1 + 2 request paralel → tepat 1 transaksi sukses', async () => {
    const product = await rawPrisma.product.create({
      data: { tenantId, sku: 'P1', name: 'Item A', sellPrice: 10000, stock: 1 },
    });

    const body = {
      items: [{ productId: product.id, quantity: 1 }],
      paid: 10000,
      paymentType: 'CASH',
    };

    // Fire dua request bersamaan dengan key beda (idempotency tidak terlibat).
    const [a, b] = await Promise.all([
      request.post('/api/transactions').set('Authorization', `Bearer ${token}`).send(body),
      request.post('/api/transactions').set('Authorization', `Bearer ${token}`).send(body),
    ]);

    const statuses = [a.status, b.status].sort();
    // Salah satunya 201, satunya 409 (stok abis / serialization conflict).
    expect(statuses[0]).toBe(201);
    expect([409]).toContain(statuses[1]);

    // Stok produk pasti 0, bukan -1.
    const fresh = await rawPrisma.product.findUnique({ where: { id: product.id } });
    expect(fresh.stock).toBe(0);

    // Hanya 1 transaksi di DB.
    const trxCount = await rawPrisma.transaction.count({ where: { tenantId } });
    expect(trxCount).toBe(1);
  });

  it('idempotency-key: 2 request dengan key sama → 1 transaksi, response identik', async () => {
    const product = await rawPrisma.product.create({
      data: { tenantId, sku: 'P2', name: 'Item B', sellPrice: 5000, stock: 10 },
    });
    const key = 'idem-test-1234567890abc';

    const body = {
      items: [{ productId: product.id, quantity: 1 }],
      paid: 5000,
      paymentType: 'CASH',
    };

    const a = await request.post('/api/transactions')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', key)
      .send(body);
    expect(a.status).toBe(201);
    const firstId = a.body.id;

    // Retry dengan key sama
    const b = await request.post('/api/transactions')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', key)
      .send(body);
    expect(b.status).toBe(201);
    expect(b.body.id).toBe(firstId);

    // Hanya 1 trx, stok turun 1 (bukan 2)
    expect(await rawPrisma.transaction.count({ where: { tenantId } })).toBe(1);
    expect((await rawPrisma.product.findUnique({ where: { id: product.id } })).stock).toBe(9);
  });

  it('redeem race: customer 100 poin, 2 redeem paralel → tepat 1 sukses', async () => {
    const product = await rawPrisma.product.create({
      data: { tenantId, sku: 'P3', name: 'Item C', sellPrice: 200000, stock: 100 },
    });
    const customer = await rawPrisma.customer.create({
      data: { tenantId, name: 'Pak Budi', phone: '081234567890', totalPoints: 100 },
    });

    const body = {
      items: [{ productId: product.id, quantity: 1 }],
      paid: 100000, // 200000 - 100*1000 = 100000
      paymentType: 'CASH',
      customerId: customer.id,
      pointsRedeemed: 100,
    };

    const [a, b] = await Promise.all([
      request.post('/api/transactions').set('Authorization', `Bearer ${token}`).send(body),
      request.post('/api/transactions').set('Authorization', `Bearer ${token}`).send(body),
    ]);

    const statuses = [a.status, b.status].sort();
    expect(statuses[0]).toBe(201);
    expect([409]).toContain(statuses[1]);

    const fresh = await rawPrisma.customer.findUnique({ where: { id: customer.id } });
    // totalPoints tidak boleh negatif. Yg sukses redeem 100 + earn floor(200000/1000)=200 → 200.
    expect(fresh.totalPoints).toBeGreaterThanOrEqual(0);
    expect(fresh.totalPoints).toBeLessThanOrEqual(200);
  });
});
