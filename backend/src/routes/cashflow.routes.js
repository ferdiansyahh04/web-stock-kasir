// Kas Operasional (pemasukan/pengeluaran non-penjualan).
//
// Kasus pakai:
//   - Bayar listrik, beli plastik, ongkir
//   - Setoran kasir ke pemilik
//   - Pinjam/lempar kembalian ke warung sebelah
//   - Modal awal (kas awal hari)
//
// Tidak nyambung ke stok atau transaksi penjualan.
// User biasa (kasir) boleh input; hapus hanya admin, cuma untuk data hari ini
// (mitigasi fraud: kasir tidak bisa hapus history lama).

import { Router } from 'express';
import { z } from 'zod';
import prisma from '../lib/prisma.js';
import { authorize } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error.js';
import { logActivity } from '../lib/logger.js';
import { startOfDay, endOfDay } from '../lib/time.js';
import { parsePagination, paginatedResponse } from '../lib/pagination.js';

const router = Router();

const schema = z.object({
  type: z.enum(['IN', 'OUT']),
  category: z.string().min(1).max(50),
  amount: z.number().positive(),
  note: z.string().max(200).optional().nullable(),
});

// GET list dengan filter
router.get('/', asyncHandler(async (req, res) => {
  const { from, to, type, q } = req.query;
  const where = {};
  if (from || to) {
    where.createdAt = {};
    if (from) where.createdAt.gte = new Date(String(from));
    if (to) where.createdAt.lte = new Date(String(to));
  }
  if (type === 'IN' || type === 'OUT') where.type = type;
  if (q) {
    where.OR = [
      { category: { contains: String(q), mode: 'insensitive' } },
      { note:     { contains: String(q), mode: 'insensitive' } },
    ];
  }

  // Kasir hanya lihat entri miliknya sendiri
  if (req.user.role === 'kasir') where.userId = req.user.id;

  const { page, pageSize, skip, take } = parsePagination(req, { pageSize: 100, max: 500 });
  const [rows, total] = await Promise.all([
    prisma.cashFlow.findMany({
      where,
      include: { user: { select: { id: true, name: true, username: true } } },
      orderBy: { createdAt: 'desc' },
      skip, take,
    }),
    prisma.cashFlow.count({ where }),
  ]);

  if (!req.query.page && !req.query.pageSize && !req.query.paginated) {
    return res.json(rows);
  }
  res.json(paginatedResponse({ rows, total, page, pageSize }));
}));

// GET summary (agregasi harian untuk card dashboard)
router.get('/summary', asyncHandler(async (req, res) => {
  const { from, to } = req.query;
  const where = {};
  if (from || to) {
    where.createdAt = {};
    if (from) where.createdAt.gte = new Date(String(from));
    if (to) where.createdAt.lte = new Date(String(to));
  } else {
    // default: hari ini di zona APP_TIMEZONE
    where.createdAt = { gte: startOfDay(), lte: endOfDay() };
  }

  const rows = await prisma.cashFlow.findMany({ where, select: { type: true, amount: true } });
  const totalIn = rows.filter((r) => r.type === 'IN').reduce((s, r) => s + r.amount, 0);
  const totalOut = rows.filter((r) => r.type === 'OUT').reduce((s, r) => s + r.amount, 0);
  res.json({
    totalIn,
    totalOut,
    net: totalIn - totalOut,
    count: rows.length,
  });
}));

// POST (admin & kasir)
router.post('/', authorize('admin', 'kasir'), asyncHandler(async (req, res) => {
  const data = schema.parse(req.body);
  const entry = await prisma.cashFlow.create({
    data: {
      type: data.type,
      category: data.category.trim(),
      amount: data.amount,
      note: data.note ? data.note.trim() : null,
      userId: req.user.id,
    },
    include: { user: { select: { id: true, name: true, username: true } } },
  });

  await logActivity({
    userId: req.user.id,
    action: 'cashflow_' + data.type.toLowerCase(),
    entity: 'cashflow',
    entityId: entry.id,
    description: `${data.type === 'IN' ? 'Kas masuk' : 'Kas keluar'} ${data.category} Rp${data.amount.toLocaleString('id-ID')}`,
    ipAddress: req.ip,
  });

  res.status(201).json(entry);
}));

// DELETE (admin only, dan hanya kalau dibuat hari ini untuk cegah ubah history)
router.delete('/:id', authorize('admin'), asyncHandler(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const entry = await prisma.cashFlow.findFirst({ where: { id } });
  if (!entry) return res.status(404).json({ message: 'Entri tidak ditemukan' });

  const start = startOfDay();
  if (entry.createdAt < start) {
    return res.status(403).json({
      message: 'Hanya bisa hapus entri kas yang dibuat hari ini. Riwayat lama terkunci demi audit.',
      code: 'cashflow_locked',
    });
  }

  await prisma.cashFlow.delete({ where: { id } });

  await logActivity({
    userId: req.user.id,
    action: 'cashflow_delete',
    entity: 'cashflow',
    entityId: id,
    description: `Hapus kas ${entry.type} ${entry.category} Rp${entry.amount.toLocaleString('id-ID')}`,
    ipAddress: req.ip,
  });

  res.json({ message: 'Entri kas dihapus' });
}));

export default router;
