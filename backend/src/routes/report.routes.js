import { Router } from 'express';
import prisma, { rawPrisma } from '../lib/prisma.js';
import { authorize } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error.js';
import { buildXlsx, sendXlsx, streamPdf, pdfHeader, pdfTable, formatIDR } from '../lib/exporters.js';
import { requireFeature, ensureReportRange } from '../middleware/planGate.js';

const router = Router();
router.use(authorize('admin'));

// Helper: parse rentang tanggal dari query.
// Default: 30 hari terakhir.
function parseRange(req) {
  const from = req.query.from ? new Date(String(req.query.from)) : null;
  const to = req.query.to ? new Date(String(req.query.to)) : null;

  const start = from || (() => { const d = new Date(); d.setDate(d.getDate() - 29); return d; })();
  const end = to || new Date();
  start.setHours(0, 0, 0, 0);
  end.setHours(23, 59, 59, 999);
  return { start, end, label: `${start.toISOString().slice(0, 10)} s/d ${end.toISOString().slice(0, 10)}` };
}

// Dashboard ringkas: penjualan hari ini, jumlah transaksi, produk low stock
router.get('/summary', asyncHandler(async (req, res) => {
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const end = new Date(); end.setHours(23, 59, 59, 999);

  const [todayTrx, allProducts, totalUsers] = await Promise.all([
    prisma.transaction.findMany({
      where: { createdAt: { gte: start, lte: end } },
      include: { items: true },
    }),
    prisma.product.findMany({ where: { isActive: true } }),
    prisma.user.count({ where: { isActive: true } }),
  ]);

  const todaySales = todayTrx.reduce((s, t) => s + t.total, 0);
  const todayProfit = todayTrx.reduce((s, t) => {
    return s + t.items.reduce((x, it) => x + (it.sellPrice - it.costPrice) * it.quantity, 0);
  }, 0);
  const lowStock = allProducts.filter((p) => p.stock <= p.minStock).length;
  const outOfStock = allProducts.filter((p) => p.stock === 0).length;

  res.json({
    todayTransactionCount: todayTrx.length,
    todaySales,
    todayProfit,
    totalProducts: allProducts.length,
    lowStock,
    outOfStock,
    totalUsers,
  });
}));

// Penjualan harian untuk chart
router.get('/sales-daily', asyncHandler(async (req, res) => {
  const days = parseInt(req.query.days || '14', 10);
  const start = new Date();
  start.setDate(start.getDate() - days + 1);
  start.setHours(0, 0, 0, 0);

  const trx = await prisma.transaction.findMany({
    where: { createdAt: { gte: start } },
    include: { items: true },
    orderBy: { createdAt: 'asc' },
  });

  const map = new Map();
  for (let i = 0; i < days; i++) {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    const key = d.toISOString().slice(0, 10);
    map.set(key, { date: key, total: 0, profit: 0, count: 0 });
  }
  for (const t of trx) {
    const key = t.createdAt.toISOString().slice(0, 10);
    const row = map.get(key);
    if (!row) continue;
    row.total += t.total;
    row.count += 1;
    row.profit += t.items.reduce((x, it) => x + (it.sellPrice - it.costPrice) * it.quantity, 0);
  }
  res.json([...map.values()]);
}));

// Top produk
router.get('/top-products', asyncHandler(async (req, res) => {
  const limit = parseInt(req.query.limit || '10', 10);
  const items = await prisma.transactionItem.groupBy({
    by: ['productId', 'productName'],
    _sum: { quantity: true, subtotal: true },
    orderBy: { _sum: { quantity: 'desc' } },
    take: limit,
  });
  res.json(items.map((i) => ({
    productId: i.productId,
    productName: i.productName,
    totalQty: i._sum.quantity,
    totalSales: i._sum.subtotal,
  })));
}));

// ============================================================================
// EXPORT ENDPOINTS
// Query params:
//   ?from=YYYY-MM-DD&to=YYYY-MM-DD  (default: 30 hari terakhir)
// ============================================================================

// Ambil tenant info (buat header PDF) — pakai rawPrisma karena Tenant bukan tenant-scoped
async function getTenantInfo(req) {
  return rawPrisma.tenant.findUnique({
    where: { id: req.tenantId },
    select: { name: true, receiptAddress: true, receiptPhone: true },
  });
}

// ---- 1. Penjualan Harian (ringkasan per tanggal) ----
router.get('/export/sales-daily.xlsx', ensureReportRange(), asyncHandler(async (req, res) => {
  const { start, end, label } = parseRange(req);

  const trx = await prisma.transaction.findMany({
    where: { createdAt: { gte: start, lte: end } },
    include: { items: true },
    orderBy: { createdAt: 'asc' },
  });

  // Agregasi per tanggal
  const map = new Map();
  for (const t of trx) {
    const key = t.createdAt.toISOString().slice(0, 10);
    const row = map.get(key) || { tanggal: key, transaksi: 0, penjualan: 0, laba: 0 };
    row.transaksi += 1;
    row.penjualan += t.total;
    row.laba += t.items.reduce((x, it) => x + (it.sellPrice - it.costPrice) * it.quantity, 0);
    map.set(key, row);
  }
  const rows = [...map.values()].sort((a, b) => a.tanggal.localeCompare(b.tanggal));
  const totalPenjualan = rows.reduce((s, r) => s + r.penjualan, 0);
  const totalLaba = rows.reduce((s, r) => s + r.laba, 0);
  const totalTrx = rows.reduce((s, r) => s + r.transaksi, 0);

  const data = [
    ['Tanggal', 'Jumlah Transaksi', 'Penjualan (Rp)', 'Laba Kotor (Rp)'],
    ...rows.map((r) => [r.tanggal, r.transaksi, r.penjualan, r.laba]),
    ['TOTAL', totalTrx, totalPenjualan, totalLaba],
  ];

  const buf = buildXlsx([{ name: 'Penjualan Harian', rows: data, colWidths: [15, 18, 18, 18] }]);
  sendXlsx(res, `penjualan-harian-${start.toISOString().slice(0, 10)}-${end.toISOString().slice(0, 10)}.xlsx`, buf);
}));

router.get('/export/sales-daily.pdf', requireFeature('canExportPdf'), ensureReportRange(), asyncHandler(async (req, res) => {
  const { start, end, label } = parseRange(req);
  const tenant = await getTenantInfo(req);

  const trx = await prisma.transaction.findMany({
    where: { createdAt: { gte: start, lte: end } },
    include: { items: true },
    orderBy: { createdAt: 'asc' },
  });

  const map = new Map();
  for (const t of trx) {
    const key = t.createdAt.toISOString().slice(0, 10);
    const row = map.get(key) || { tanggal: key, transaksi: 0, penjualan: 0, laba: 0 };
    row.transaksi += 1;
    row.penjualan += t.total;
    row.laba += t.items.reduce((x, it) => x + (it.sellPrice - it.costPrice) * it.quantity, 0);
    map.set(key, row);
  }
  const rows = [...map.values()].sort((a, b) => a.tanggal.localeCompare(b.tanggal));
  const totalPenjualan = rows.reduce((s, r) => s + r.penjualan, 0);
  const totalLaba = rows.reduce((s, r) => s + r.laba, 0);
  const totalTrx = rows.reduce((s, r) => s + r.transaksi, 0);

  streamPdf(res, `penjualan-harian-${start.toISOString().slice(0, 10)}-${end.toISOString().slice(0, 10)}.pdf`, (doc) => {
    pdfHeader(doc, { tenant, title: 'Laporan Penjualan Harian', subtitle: `Periode: ${label}` });
    pdfTable(doc, {
      columns: [
        { label: 'Tanggal', key: 'tanggal', width: 90 },
        { label: 'Trx', key: 'transaksi', width: 50, align: 'right' },
        { label: 'Penjualan', key: 'penjualan', width: 120, align: 'right', format: formatIDR },
        { label: 'Laba Kotor', key: 'laba', width: 120, align: 'right', format: formatIDR },
      ],
      rows,
      totalsRow: ['TOTAL', totalTrx, formatIDR(totalPenjualan), formatIDR(totalLaba)],
    });
  });
}));

// ---- 2. Detail Transaksi (list per-trx dalam periode) ----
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
  sendXlsx(res, `transaksi-${start.toISOString().slice(0, 10)}-${end.toISOString().slice(0, 10)}.xlsx`, buf);
}));

// ---- 3. Top Produk (dalam periode) ----
router.get('/export/top-products.xlsx', ensureReportRange(), asyncHandler(async (req, res) => {
  const { start, end } = parseRange(req);

  // Groupby transactionItem untuk periode
  const trx = await prisma.transaction.findMany({
    where: { createdAt: { gte: start, lte: end } },
    include: { items: true },
  });
  const map = new Map();
  for (const t of trx) {
    for (const it of t.items) {
      const k = it.productId;
      const row = map.get(k) || { productId: k, productName: it.productName, qty: 0, sales: 0, profit: 0 };
      row.qty += it.quantity;
      row.sales += it.subtotal;
      row.profit += (it.sellPrice - it.costPrice) * it.quantity;
      map.set(k, row);
    }
  }
  const sorted = [...map.values()].sort((a, b) => b.sales - a.sales);
  const rows = [
    ['Rank', 'Produk', 'Qty Terjual', 'Total Penjualan', 'Laba Kotor'],
    ...sorted.map((r, idx) => [idx + 1, r.productName, r.qty, r.sales, r.profit]),
  ];
  const buf = buildXlsx([{ name: 'Top Produk', rows, colWidths: [8, 40, 15, 18, 18] }]);
  sendXlsx(res, `top-produk-${start.toISOString().slice(0, 10)}-${end.toISOString().slice(0, 10)}.xlsx`, buf);
}));

// ---- 4. Inventory / Stok Produk (snapshot saat ini) ----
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
  sendXlsx(res, `inventory-${new Date().toISOString().slice(0, 10)}.xlsx`, buf);
}));

// ---- 5. Kas Operasional ----
router.get('/export/cashflow.xlsx', ensureReportRange(), asyncHandler(async (req, res) => {
  const { start, end } = parseRange(req);
  const rows = await prisma.cashFlow.findMany({
    where: { createdAt: { gte: start, lte: end } },
    include: { user: { select: { name: true } } },
    orderBy: { createdAt: 'asc' },
  });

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
  const totalIn = rows.filter((r) => r.type === 'IN').reduce((s, r) => s + r.amount, 0);
  const totalOut = rows.filter((r) => r.type === 'OUT').reduce((s, r) => s + r.amount, 0);
  data.push(['TOTAL MASUK', '', '', totalIn, '', '']);
  data.push(['TOTAL KELUAR', '', '', totalOut, '', '']);
  data.push(['SALDO BERSIH', '', '', totalIn - totalOut, '', '']);

  const buf = buildXlsx([{ name: 'Kas Operasional', rows: data, colWidths: [20, 10, 25, 15, 40, 20] }]);
  sendXlsx(res, `kas-operasional-${start.toISOString().slice(0, 10)}-${end.toISOString().slice(0, 10)}.xlsx`, buf);
}));

// ---- 6. Laporan summary PDF (bulanan) — cocok untuk print ----
router.get('/export/monthly-summary.pdf', requireFeature('canExportPdf'), ensureReportRange(), asyncHandler(async (req, res) => {
  const { start, end, label } = parseRange(req);
  const tenant = await getTenantInfo(req);

  const trx = await prisma.transaction.findMany({
    where: { createdAt: { gte: start, lte: end } },
    include: { items: true },
  });

  const totalTrx = trx.length;
  const totalSales = trx.reduce((s, t) => s + t.total, 0);
  const totalDiscount = trx.reduce((s, t) => s + t.discount, 0);
  const totalTax = trx.reduce((s, t) => s + t.tax, 0);
  const totalProfit = trx.reduce(
    (s, t) => s + t.items.reduce((x, it) => x + (it.sellPrice - it.costPrice) * it.quantity, 0),
    0
  );

  // Breakdown per payment type
  const byPayment = {};
  for (const t of trx) {
    byPayment[t.paymentType] = (byPayment[t.paymentType] || 0) + t.total;
  }

  streamPdf(res, `ringkasan-${start.toISOString().slice(0, 10)}-${end.toISOString().slice(0, 10)}.pdf`, (doc) => {
    pdfHeader(doc, { tenant, title: 'Ringkasan Penjualan', subtitle: `Periode: ${label}` });

    // Overview
    doc.font('Helvetica-Bold').fontSize(10).text('Ringkasan Umum');
    doc.moveDown(0.3);
    doc.font('Helvetica').fontSize(10);
    const items = [
      ['Total Transaksi', `${totalTrx}`],
      ['Total Penjualan', formatIDR(totalSales)],
      ['Total Diskon', formatIDR(totalDiscount)],
      ['Total Pajak', formatIDR(totalTax)],
      ['Laba Kotor', formatIDR(totalProfit)],
    ];
    for (const [k, v] of items) {
      doc.text(k, { continued: true, width: 250 });
      doc.text(v, { align: 'right' });
    }

    doc.moveDown(0.8);
    doc.font('Helvetica-Bold').fontSize(10).text('Rincian per Metode Pembayaran');
    doc.moveDown(0.3);
    doc.font('Helvetica').fontSize(10);
    for (const [method, amount] of Object.entries(byPayment)) {
      doc.text(method, { continued: true, width: 250 });
      doc.text(formatIDR(amount), { align: 'right' });
    }

    if (Object.keys(byPayment).length === 0) {
      doc.text('- tidak ada transaksi di periode ini -', { align: 'center' });
    }

    doc.moveDown(1);
    doc.font('Helvetica').fontSize(8).fillColor('#999')
      .text(`Laporan digenerate: ${new Date().toLocaleString('id-ID')}`, { align: 'right' });
  });
}));

export default router;
