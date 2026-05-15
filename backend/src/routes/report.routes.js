import { Router } from 'express';
import prisma, { rawPrisma } from '../lib/prisma.js';
import { authorize } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error.js';
import { buildXlsx, sendXlsx, streamPdf, pdfHeader, pdfTable, formatIDR } from '../lib/exporters.js';
import { requireFeature, ensureReportRange } from '../middleware/planGate.js';
import { startOfDay, endOfDay, startOfDaysAgo, formatDateKey } from '../lib/time.js';
import {
  salesDailyAggregate,
  salesSummary,
  topProducts as topProductsSQL,
  cashflowTotals,
} from '../lib/reportSQL.js';

const router = Router();
router.use(authorize('admin'));

// ============================================================================
// Helper: parse rentang tanggal dari query.
// Semua batas dihitung di zona APP_TIMEZONE (default Asia/Jakarta) supaya
// "hari ini" konsisten untuk user. Default: 30 hari terakhir.
// ============================================================================
function parseRange(req) {
  const from = req.query.from ? new Date(String(req.query.from) + 'T00:00:00') : null;
  const to = req.query.to ? new Date(String(req.query.to) + 'T23:59:59') : null;

  const start = startOfDay(from || startOfDaysAgo(29));
  const end = endOfDay(to || new Date());
  return { start, end, label: `${formatDateKey(start)} s/d ${formatDateKey(end)}` };
}

// Ambil tenant info (buat header PDF) — pakai rawPrisma karena Tenant bukan tenant-scoped
async function getTenantInfo(req) {
  return rawPrisma.tenant.findUnique({
    where: { id: req.tenantId },
    select: { name: true, receiptAddress: true, receiptPhone: true },
  });
}

// ============================================================================
// Dashboard summary — penjualan hari ini, jumlah transaksi, produk low stock.
// D1: agregasi total + profit hari ini langsung di SQL (1 baris hasil),
// bukan tarik semua transaksi + items + reduce di Node.
// ============================================================================
router.get('/summary', asyncHandler(async (req, res) => {
  const start = startOfDay();
  const end = endOfDay();

  // Sub-query stok pakai SQL aggregate juga untuk hindari pull-all-products.
  const [today, stockStats, totalUsers, totalProducts] = await Promise.all([
    salesSummary({ tenantId: req.tenantId, start, end }),
    rawPrisma.$queryRaw`
      SELECT
        SUM(CASE WHEN "stock" = 0 THEN 1 ELSE 0 END)::int AS out_of_stock,
        SUM(CASE WHEN "stock" <= "minStock" THEN 1 ELSE 0 END)::int AS low_stock
      FROM "Product"
      WHERE "tenantId" = ${req.tenantId} AND "isActive" = true
    `,
    prisma.user.count({ where: { isActive: true } }),
    prisma.product.count({ where: { isActive: true } }),
  ]);

  const stats = stockStats[0] || {};
  res.json({
    todayTransactionCount: today.count,
    todaySales:            today.totalSales,
    todayProfit:           today.totalProfit,
    totalProducts,
    lowStock:    Number(stats.low_stock || 0),
    outOfStock:  Number(stats.out_of_stock || 0),
    totalUsers,
  });
}));

// ============================================================================
// Penjualan harian untuk chart.
// D1: groupBy harian di SQL → return baris kecil (jumlah hari, bukan jumlah trx).
// ============================================================================
router.get('/sales-daily', asyncHandler(async (req, res) => {
  const days = Math.max(1, Math.min(365, parseInt(req.query.days || '14', 10)));
  const start = startOfDaysAgo(days - 1);
  const end = endOfDay();

  const aggregated = await salesDailyAggregate({ tenantId: req.tenantId, start, end });

  // Fill missing dates supaya chart tidak bolong. Index by date key.
  const byDate = new Map(aggregated.map((r) => [r.date, r]));
  const result = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(start.getTime() + i * 24 * 60 * 60 * 1000);
    const key = formatDateKey(d);
    const row = byDate.get(key);
    result.push(row || { date: key, total: 0, profit: 0, count: 0 });
  }
  res.json(result);
}));

// ============================================================================
// Top produk.
//
// D2: terima query ?days=N (default 30) supaya tidak agregat seluruh sejarah.
// Tetap support ?from/?to untuk override eksplisit.
// ============================================================================
router.get('/top-products', asyncHandler(async (req, res) => {
  const limit = Math.max(1, Math.min(100, parseInt(req.query.limit || '10', 10)));

  let start, end;
  if (req.query.from || req.query.to) {
    const r = parseRange(req);
    start = r.start; end = r.end;
  } else {
    const days = Math.max(1, Math.min(365, parseInt(req.query.days || '30', 10)));
    start = startOfDaysAgo(days - 1);
    end = endOfDay();
  }

  const items = await topProductsSQL({
    tenantId: req.tenantId, start, end, limit,
    sortBy: req.query.sortBy === 'qty' || req.query.sortBy === 'profit'
      ? req.query.sortBy : 'qty', // dashboard mau top "qty terjual" — tetap default qty
  });
  res.json(items);
}));

// ============================================================================
// EXPORT ENDPOINTS
// Query params: ?from=YYYY-MM-DD&to=YYYY-MM-DD  (default: 30 hari terakhir)
// ============================================================================

// ---- 1. Penjualan Harian (ringkasan per tanggal) ----
//
// D1: Pakai salesDailyAggregate (SQL groupBy) — data set tetap kecil meski
// rentang setahun.
router.get('/export/sales-daily.xlsx', ensureReportRange(), asyncHandler(async (req, res) => {
  const { start, end } = parseRange(req);
  const rows = await salesDailyAggregate({ tenantId: req.tenantId, start, end });

  const totalPenjualan = rows.reduce((s, r) => s + r.total, 0);
  const totalLaba      = rows.reduce((s, r) => s + r.profit, 0);
  const totalTrx       = rows.reduce((s, r) => s + r.count, 0);

  const data = [
    ['Tanggal', 'Jumlah Transaksi', 'Penjualan (Rp)', 'Laba Kotor (Rp)'],
    ...rows.map((r) => [r.date, r.count, r.total, r.profit]),
    ['TOTAL', totalTrx, totalPenjualan, totalLaba],
  ];

  const buf = buildXlsx([{ name: 'Penjualan Harian', rows: data, colWidths: [15, 18, 18, 18] }]);
  sendXlsx(res, `penjualan-harian-${formatDateKey(start)}-${formatDateKey(end)}.xlsx`, buf);
}));

router.get('/export/sales-daily.pdf', requireFeature('canExportPdf'), ensureReportRange(), asyncHandler(async (req, res) => {
  const { start, end, label } = parseRange(req);
  const tenant = await getTenantInfo(req);
  const rows = await salesDailyAggregate({ tenantId: req.tenantId, start, end });

  const totalPenjualan = rows.reduce((s, r) => s + r.total, 0);
  const totalLaba      = rows.reduce((s, r) => s + r.profit, 0);
  const totalTrx       = rows.reduce((s, r) => s + r.count, 0);

  // Map ke shape pdfTable (transaksi/penjualan/laba) tanpa rebuild data.
  const tableRows = rows.map((r) => ({
    tanggal: r.date, transaksi: r.count, penjualan: r.total, laba: r.profit,
  }));

  streamPdf(res, `penjualan-harian-${formatDateKey(start)}-${formatDateKey(end)}.pdf`, (doc) => {
    pdfHeader(doc, { tenant, title: 'Laporan Penjualan Harian', subtitle: `Periode: ${label}` });
    pdfTable(doc, {
      columns: [
        { label: 'Tanggal', key: 'tanggal', width: 90 },
        { label: 'Trx', key: 'transaksi', width: 50, align: 'right' },
        { label: 'Penjualan', key: 'penjualan', width: 120, align: 'right', format: formatIDR },
        { label: 'Laba Kotor', key: 'laba', width: 120, align: 'right', format: formatIDR },
      ],
      rows: tableRows,
      totalsRow: ['TOTAL', totalTrx, formatIDR(totalPenjualan), formatIDR(totalLaba)],
    });
  });
}));

// ---- 2. Detail Transaksi (list per-trx dalam periode) ----
//
// Tidak di-aggregate — endpoint ini memang harus dump per-trx + per-item.
// Untuk periode panjang, paginate via stream/chunk bisa ditambah nanti.
// Untuk sekarang Prisma findMany dengan select ringan + index (tenantId, createdAt)
// sudah cukup cepat sampai ~10k trx.
router.get('/export/transactions.xlsx', ensureReportRange(), asyncHandler(async (req, res) => {
  const { start, end } = parseRange(req);

  const trx = await prisma.transaction.findMany({
    where: { createdAt: { gte: start, lte: end } },
    include: {
      items: true,
      user: { select: { name: true, username: true } },
    },
    orderBy: { createdAt: 'asc' },
  });

  // Sheet 1: ringkasan per transaksi
  const summaryRows = [
    ['Kode', 'Waktu', 'Kasir', 'Pembayaran', 'Subtotal', 'Diskon', 'Pajak', 'Total', 'Bayar', 'Kembali', 'Catatan'],
    ...trx.map((t) => [
      t.code,
      t.createdAt.toISOString().replace('T', ' ').slice(0, 19),
      t.user?.name || '',
      t.paymentType,
      t.subtotal, t.discount, t.tax, t.total, t.paid, t.change,
      t.note || '',
    ]),
  ];

  // Sheet 2: detail item
  const itemRows = [
    ['Kode Trx', 'Waktu', 'Produk', 'Qty', 'Harga Jual', 'Harga Pokok', 'Subtotal', 'Laba'],
  ];
  for (const t of trx) {
    for (const it of t.items) {
      itemRows.push([
        t.code,
        t.createdAt.toISOString().replace('T', ' ').slice(0, 19),
        it.productName,
        it.quantity,
        it.sellPrice,
        it.costPrice,
        it.subtotal,
        (it.sellPrice - it.costPrice) * it.quantity,
      ]);
    }
  }

  const buf = buildXlsx([
    { name: 'Transaksi', rows: summaryRows, colWidths: [15, 20, 18, 12, 12, 10, 10, 12, 12, 12, 30] },
    { name: 'Detail Item', rows: itemRows, colWidths: [15, 20, 35, 8, 12, 12, 12, 12] },
  ]);
  sendXlsx(res, `transaksi-${formatDateKey(start)}-${formatDateKey(end)}.xlsx`, buf);
}));

// ---- 3. Top Produk (dalam periode) ----
//
// D1: pakai topProductsSQL (groupBy SQL). Tidak ada limit di sini — admin
// kemungkinan butuh full list buat audit; kalau katalog 10k+ produk, tambah
// ?limit nanti.
router.get('/export/top-products.xlsx', ensureReportRange(), asyncHandler(async (req, res) => {
  const { start, end } = parseRange(req);
  const limit = Math.max(1, Math.min(5000, parseInt(req.query.limit || '500', 10)));
  const sorted = await topProductsSQL({
    tenantId: req.tenantId, start, end, limit, sortBy: 'sales',
  });

  const rows = [
    ['Rank', 'Produk', 'Qty Terjual', 'Total Penjualan', 'Laba Kotor'],
    ...sorted.map((r, idx) => [idx + 1, r.productName, r.totalQty, r.totalSales, r.totalProfit]),
  ];
  const buf = buildXlsx([{ name: 'Top Produk', rows, colWidths: [8, 40, 15, 18, 18] }]);
  sendXlsx(res, `top-produk-${formatDateKey(start)}-${formatDateKey(end)}.xlsx`, buf);
}));

// ---- 4. Inventory / Stok Produk (snapshot saat ini) ----
//
// List dump — tidak bisa di-aggregate. Untuk katalog besar, paginate kalau
// perlu. Default: ambil semua produk aktif.
router.get('/export/inventory.xlsx', asyncHandler(async (req, res) => {
  const products = await prisma.product.findMany({
    where: { isActive: true },
    include: { category: true },
    orderBy: { name: 'asc' },
  });

  const rows = [
    ['SKU', 'Barcode', 'Nama', 'Kategori', 'Satuan', 'Harga Beli', 'Harga Jual', 'Stok', 'Min Stok', 'Nilai Stok (Rp)'],
    ...products.map((p) => [
      p.sku,
      p.barcode || '',
      p.name,
      p.category?.name || '',
      p.unit,
      p.costPrice,
      p.sellPrice,
      p.stock,
      p.minStock,
      p.stock * p.costPrice,
    ]),
  ];

  const totalNilai = products.reduce((s, p) => s + p.stock * p.costPrice, 0);
  rows.push(['TOTAL', '', '', '', '', '', '', '', '', totalNilai]);

  const buf = buildXlsx([{ name: 'Inventory', rows, colWidths: [15, 15, 35, 15, 10, 12, 12, 10, 12, 15] }]);
  sendXlsx(res, `inventory-${formatDateKey(new Date())}.xlsx`, buf);
}));

// ---- 5. Kas Operasional ----
router.get('/export/cashflow.xlsx', ensureReportRange(), asyncHandler(async (req, res) => {
  const { start, end } = parseRange(req);
  const rows = await prisma.cashFlow.findMany({
    where: { createdAt: { gte: start, lte: end } },
    include: { user: { select: { name: true } } },
    orderBy: { createdAt: 'asc' },
  });

  // Total IN/OUT via SQL aggregate (1 query, cepat) untuk footer.
  const totals = await cashflowTotals({ tenantId: req.tenantId, start, end });

  const data = [
    ['Tanggal', 'Tipe', 'Kategori', 'Nominal', 'Catatan', 'User'],
    ...rows.map((r) => [
      r.createdAt.toISOString().replace('T', ' ').slice(0, 19),
      r.type === 'IN' ? 'MASUK' : 'KELUAR',
      r.category,
      r.type === 'IN' ? r.amount : -r.amount,
      r.note || '',
      r.user?.name || '',
    ]),
  ];
  data.push(['TOTAL MASUK',  '', '', totals.in,  '', '']);
  data.push(['TOTAL KELUAR', '', '', totals.out, '', '']);
  data.push(['SALDO BERSIH', '', '', totals.in - totals.out, '', '']);

  const buf = buildXlsx([{ name: 'Kas Operasional', rows: data, colWidths: [20, 10, 25, 15, 40, 20] }]);
  sendXlsx(res, `kas-operasional-${formatDateKey(start)}-${formatDateKey(end)}.xlsx`, buf);
}));

// ---- 6. Laporan summary PDF (bulanan) — cocok untuk print ----
//
// D1: salesSummary (1 query) menggantikan tarik semua trx + items + reduce.
router.get('/export/monthly-summary.pdf', requireFeature('canExportPdf'), ensureReportRange(), asyncHandler(async (req, res) => {
  const { start, end, label } = parseRange(req);
  const tenant = await getTenantInfo(req);
  const summary = await salesSummary({ tenantId: req.tenantId, start, end });

  streamPdf(res, `ringkasan-${formatDateKey(start)}-${formatDateKey(end)}.pdf`, (doc) => {
    pdfHeader(doc, { tenant, title: 'Ringkasan Penjualan', subtitle: `Periode: ${label}` });

    // Overview
    doc.font('Helvetica-Bold').fontSize(10).text('Ringkasan Umum');
    doc.moveDown(0.3);
    doc.font('Helvetica').fontSize(10);
    const items = [
      ['Total Transaksi', `${summary.count}`],
      ['Total Penjualan', formatIDR(summary.totalSales)],
      ['Total Diskon',    formatIDR(summary.totalDiscount)],
      ['Total Pajak',     formatIDR(summary.totalTax)],
      ['Laba Kotor',      formatIDR(summary.totalProfit)],
    ];
    for (const [k, v] of items) {
      doc.text(k, { continued: true, width: 250 });
      doc.text(v, { align: 'right' });
    }

    doc.moveDown(0.8);
    doc.font('Helvetica-Bold').fontSize(10).text('Rincian per Metode Pembayaran');
    doc.moveDown(0.3);
    doc.font('Helvetica').fontSize(10);
    if (summary.byPayment.length === 0) {
      doc.text('- tidak ada transaksi di periode ini -', { align: 'center' });
    } else {
      for (const r of summary.byPayment) {
        doc.text(r.method, { continued: true, width: 250 });
        doc.text(formatIDR(r.amount), { align: 'right' });
      }
    }

    doc.moveDown(1);
    doc.font('Helvetica').fontSize(8).fillColor('#999')
      .text(`Laporan digenerate: ${new Date().toLocaleString('id-ID')}`, { align: 'right' });
  });
}));

export default router;
