// Unit test untuk reportSQL — fokus ke shape mapping (BigInt → Number,
// rename field). Query SQL aktual butuh integration test (di-skip default).
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock rawPrisma sebelum module di-import.
vi.mock('../../src/lib/prisma.js', () => ({
  rawPrisma: { $queryRaw: vi.fn() },
  default: {},
}));

// Setelah mock terdaftar, import modul SUT.
const { rawPrisma } = await import('../../src/lib/prisma.js');
const { salesDailyAggregate, salesSummary, topProducts, cashflowTotals } =
  await import('../../src/lib/reportSQL.js');

describe('salesDailyAggregate', () => {
  beforeEach(() => { rawPrisma.$queryRaw.mockReset(); });

  it('coerce semua angka ke Number (driver kadang return BigInt)', async () => {
    rawPrisma.$queryRaw.mockResolvedValue([
      { date: '2026-05-15', total: 100000n, profit: 30000n, count: 5n },
    ]);
    const r = await salesDailyAggregate({ tenantId: 1, start: new Date(), end: new Date() });
    expect(r).toEqual([{ date: '2026-05-15', total: 100000, profit: 30000, count: 5 }]);
  });

  it('return array kosong kalau tidak ada baris', async () => {
    rawPrisma.$queryRaw.mockResolvedValue([]);
    expect(await salesDailyAggregate({ tenantId: 1, start: new Date(), end: new Date() })).toEqual([]);
  });
});

describe('salesSummary', () => {
  beforeEach(() => { rawPrisma.$queryRaw.mockReset(); });

  it('compose totals + byPayment dari dua query paralel', async () => {
    // Pertama call → totals; kedua call → byPayment.
    rawPrisma.$queryRaw
      .mockResolvedValueOnce([
        { count: 3n, total_sales: 150000, total_discount: 0, total_tax: 0, total_profit: 50000 },
      ])
      .mockResolvedValueOnce([
        { method: 'CASH',  amount: 100000, count: 2n },
        { method: 'QRIS',  amount: 50000,  count: 1n },
      ]);

    const r = await salesSummary({ tenantId: 1, start: new Date(), end: new Date() });
    expect(r.count).toBe(3);
    expect(r.totalSales).toBe(150000);
    expect(r.totalProfit).toBe(50000);
    expect(r.byPayment).toHaveLength(2);
    expect(r.byPayment[0]).toEqual({ method: 'CASH', amount: 100000, count: 2 });
  });

  it('default ke 0 kalau totals kosong', async () => {
    rawPrisma.$queryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);
    const r = await salesSummary({ tenantId: 1, start: new Date(), end: new Date() });
    expect(r).toEqual({
      count: 0, totalSales: 0, totalProfit: 0, totalDiscount: 0, totalTax: 0, byPayment: [],
    });
  });
});

describe('topProducts', () => {
  beforeEach(() => { rawPrisma.$queryRaw.mockReset(); });

  it('rename qty/sales/profit → totalQty/totalSales/totalProfit', async () => {
    rawPrisma.$queryRaw.mockResolvedValue([
      { productId: 1, productName: 'Nasi Goreng', qty: 20n, sales: 200000, profit: 80000 },
    ]);
    const r = await topProducts({ tenantId: 1, start: new Date(), end: new Date(), limit: 10 });
    expect(r[0]).toEqual({
      productId: 1, productName: 'Nasi Goreng',
      totalQty: 20, totalSales: 200000, totalProfit: 80000,
    });
  });
});

describe('cashflowTotals', () => {
  beforeEach(() => { rawPrisma.$queryRaw.mockReset(); });

  it('split type IN/OUT', async () => {
    rawPrisma.$queryRaw.mockResolvedValue([
      { type: 'IN',  amount: 500000, count: 3n },
      { type: 'OUT', amount: 200000, count: 5n },
    ]);
    const r = await cashflowTotals({ tenantId: 1, start: new Date(), end: new Date() });
    expect(r).toEqual({ in: 500000, out: 200000, countIn: 3, countOut: 5 });
  });

  it('default ke 0 kalau salah satu type tidak ada', async () => {
    rawPrisma.$queryRaw.mockResolvedValue([{ type: 'IN', amount: 100, count: 1n }]);
    const r = await cashflowTotals({ tenantId: 1, start: new Date(), end: new Date() });
    expect(r.in).toBe(100);
    expect(r.out).toBe(0);
    expect(r.countOut).toBe(0);
  });
});
