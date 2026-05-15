// Agregasi laporan via SQL (groupBy Postgres) — bukan reduce di Node.
//
// Sebelumnya report.routes.js menarik semua transaction + items lalu
// loop-reduce di JS. Untuk toko aktif 30 hari = 1000+ trx × 5 item = 5000 baris
// di transfer ke Node tiap request laporan, lalu dimasukkan Map. Memory O(N×M),
// latency dominan oleh transfer DB.
//
// Strategi:
//   - Agregasi total/profit/count langsung di SQL, return baris kecil.
//   - Bucket harian pakai DATE_TRUNC ... AT TIME ZONE 'Asia/Jakarta' supaya
//     "1 hari" cocok dengan kalender lokal user, bukan UTC.
//   - Profit dihitung dari (TransactionItem.sellPrice - costPrice) * quantity
//     yang di-snapshot saat transaksi (jadi laporan tetap akurat meski harga
//     berubah kemudian).
//
// Semua fungsi terima tenantId eksplisit — bukan pakai extension auto-inject.
// $queryRaw harus pakai tagged template + Prisma.sql untuk hindari injection.

import { Prisma } from '@prisma/client';
import { rawPrisma } from './prisma.js';

const TZ = process.env.APP_TIMEZONE || 'Asia/Jakarta';

/**
 * Bucket harian: per-tanggal lokal, return [{date, total, profit, count}].
 * Tidak fill missing dates — caller yang isi.
 */
export async function salesDailyAggregate({ tenantId, start, end }) {
  // Trick: AT TIME ZONE pada timestamp UTC convert ke local time tanpa offset,
  // lalu DATE_TRUNC bucket ke awal hari. Cast ke text dengan format ISO.
  const tz = TZ;
  const rows = await rawPrisma.$queryRaw`
    SELECT
      TO_CHAR(("t"."createdAt" AT TIME ZONE ${tz})::date, 'YYYY-MM-DD') AS date,
      COALESCE(SUM("t"."total"), 0)::float8 AS total,
      COALESCE(SUM(("ti"."sellPrice" - "ti"."costPrice") * "ti"."quantity"), 0)::float8 AS profit,
      COUNT(DISTINCT "t"."id")::int AS count
    FROM "Transaction" "t"
    LEFT JOIN "TransactionItem" "ti" ON "ti"."transactionId" = "t"."id"
    WHERE "t"."tenantId" = ${tenantId}
      AND "t"."createdAt" >= ${start}
      AND "t"."createdAt" <= ${end}
    GROUP BY 1
    ORDER BY 1 ASC
  `;
  // BIGINT count → coerce ke Number sudah ditangani ::int cast,
  // tapi belt-and-suspenders kalau driver kembalikan BigInt.
  return rows.map((r) => ({
    date: r.date,
    total: Number(r.total),
    profit: Number(r.profit),
    count: Number(r.count),
  }));
}

/**
 * Ringkasan periode: total trx, sales, profit, discount, tax, breakdown payment.
 * Return single object.
 */
export async function salesSummary({ tenantId, start, end }) {
  const totalsP = rawPrisma.$queryRaw`
    SELECT
      COUNT(DISTINCT "t"."id")::int AS count,
      COALESCE(SUM("t"."total"), 0)::float8 AS total_sales,
      COALESCE(SUM("t"."discount"), 0)::float8 AS total_discount,
      COALESCE(SUM("t"."tax"), 0)::float8 AS total_tax,
      COALESCE(SUM(("ti"."sellPrice" - "ti"."costPrice") * "ti"."quantity"), 0)::float8 AS total_profit
    FROM "Transaction" "t"
    LEFT JOIN "TransactionItem" "ti" ON "ti"."transactionId" = "t"."id"
    WHERE "t"."tenantId" = ${tenantId}
      AND "t"."createdAt" >= ${start}
      AND "t"."createdAt" <= ${end}
  `;

  const byPaymentP = rawPrisma.$queryRaw`
    SELECT
      "paymentType" AS method,
      COALESCE(SUM("total"), 0)::float8 AS amount,
      COUNT(*)::int AS count
    FROM "Transaction"
    WHERE "tenantId" = ${tenantId}
      AND "createdAt" >= ${start}
      AND "createdAt" <= ${end}
    GROUP BY 1
    ORDER BY 2 DESC
  `;

  const [totals, byPayment] = await Promise.all([totalsP, byPaymentP]);
  const t = totals[0] || {};
  return {
    count:          Number(t.count || 0),
    totalSales:     Number(t.total_sales || 0),
    totalProfit:    Number(t.total_profit || 0),
    totalDiscount:  Number(t.total_discount || 0),
    totalTax:       Number(t.total_tax || 0),
    byPayment: byPayment.map((r) => ({
      method: r.method, amount: Number(r.amount), count: Number(r.count),
    })),
  };
}

/**
 * Top produk dalam periode. Sort pakai sortBy: 'qty' | 'sales' | 'profit'.
 */
export async function topProducts({ tenantId, start, end, limit = 10, sortBy = 'sales' }) {
  // Whitelist sortBy supaya tidak bisa di-inject lewat string concat.
  const orderExpr = sortBy === 'qty' ? Prisma.sql`SUM("ti"."quantity") DESC`
                  : sortBy === 'profit' ? Prisma.sql`SUM(("ti"."sellPrice" - "ti"."costPrice") * "ti"."quantity") DESC`
                  : Prisma.sql`SUM("ti"."subtotal") DESC`;

  const rows = await rawPrisma.$queryRaw`
    SELECT
      "ti"."productId"   AS "productId",
      "ti"."productName" AS "productName",
      SUM("ti"."quantity")::int AS qty,
      SUM("ti"."subtotal")::float8 AS sales,
      SUM(("ti"."sellPrice" - "ti"."costPrice") * "ti"."quantity")::float8 AS profit
    FROM "TransactionItem" "ti"
    INNER JOIN "Transaction" "t" ON "t"."id" = "ti"."transactionId"
    WHERE "t"."tenantId" = ${tenantId}
      AND "t"."createdAt" >= ${start}
      AND "t"."createdAt" <= ${end}
    GROUP BY "ti"."productId", "ti"."productName"
    ORDER BY ${orderExpr}
    LIMIT ${limit}
  `;
  return rows.map((r) => ({
    productId:   r.productId,
    productName: r.productName,
    totalQty:    Number(r.qty),
    totalSales:  Number(r.sales),
    totalProfit: Number(r.profit),
  }));
}

/**
 * Cash flow agregat (total IN/OUT) untuk periode.
 */
export async function cashflowTotals({ tenantId, start, end }) {
  const rows = await rawPrisma.$queryRaw`
    SELECT
      "type",
      COALESCE(SUM("amount"), 0)::float8 AS amount,
      COUNT(*)::int AS count
    FROM "CashFlow"
    WHERE "tenantId" = ${tenantId}
      AND "createdAt" >= ${start}
      AND "createdAt" <= ${end}
    GROUP BY "type"
  `;
  const result = { in: 0, out: 0, countIn: 0, countOut: 0 };
  for (const r of rows) {
    if (r.type === 'IN')  { result.in  = Number(r.amount); result.countIn  = Number(r.count); }
    if (r.type === 'OUT') { result.out = Number(r.amount); result.countOut = Number(r.count); }
  }
  return result;
}
