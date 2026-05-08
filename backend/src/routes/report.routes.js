import { Router } from 'express';
import prisma from '../lib/prisma.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error.js';

const router = Router();
router.use(authenticate, authorize('admin'));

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

export default router;
