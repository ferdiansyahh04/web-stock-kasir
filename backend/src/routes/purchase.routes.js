import { Router } from 'express';
import { z } from 'zod';
import prisma from '../lib/prisma.js';
import { authorize } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error.js';
import { logActivity } from '../lib/logger.js';

const router = Router();

router.get('/', asyncHandler(async (req, res) => {
  const list = await prisma.purchaseOrder.findMany({
    orderBy: { id: 'desc' },
    include: {
      supplier: true,
      user: { select: { id: true, name: true, username: true } },
      items: { include: { product: true } },
    },
  });
  res.json(list);
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const po = await prisma.purchaseOrder.findUnique({
    where: { id: parseInt(req.params.id, 10) },
    include: {
      supplier: true,
      user: { select: { id: true, name: true, username: true } },
      items: { include: { product: true } },
    },
  });
  if (!po) return res.status(404).json({ message: 'PO tidak ditemukan' });
  res.json(po);
}));

const poSchema = z.object({
  supplierId: z.number().int(),
  note: z.string().optional().nullable(),
  items: z.array(z.object({
    productId: z.number().int(),
    quantity: z.number().int().positive(),
    costPrice: z.number().nonnegative(),
  })).min(1),
});

router.post('/', authorize('admin', 'gudang'), asyncHandler(async (req, res) => {
  const data = poSchema.parse(req.body);
  const total = data.items.reduce((s, it) => s + it.quantity * it.costPrice, 0);
  const code = 'PO-' + Date.now();

  const po = await prisma.purchaseOrder.create({
    data: {
      code,
      supplierId: data.supplierId,
      userId: req.user.id,
      note: data.note || null,
      total,
      items: {
        create: data.items.map((it) => ({
          productId: it.productId,
          quantity: it.quantity,
          costPrice: it.costPrice,
          subtotal: it.quantity * it.costPrice,
        })),
      },
    },
    include: { items: true, supplier: true },
  });

  await logActivity({
    userId: req.user.id, action: 'create_po', entity: 'purchase_order',
    entityId: po.id, description: `Buat PO ${po.code}`, ipAddress: req.ip,
  });

  res.status(201).json(po);
}));

// Terima barang -> stok bertambah (atomic, double-receive guarded)
router.post('/:id/receive', authorize('admin', 'gudang'), asyncHandler(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const po = await prisma.purchaseOrder.findUnique({
    where: { id },
    include: { items: true },
  });
  if (!po) return res.status(404).json({ message: 'PO tidak ditemukan' });
  if (po.status !== 'PENDING') return res.status(400).json({ message: 'PO sudah diproses' });

  try {
    await prisma.$transaction(async (tx) => {
      // Conditional update status PENDING → RECEIVED. Kalau count=0 berarti
      // PO sudah diterima / dibatalkan oleh request lain sebelum kita.
      const claim = await tx.purchaseOrder.updateMany({
        where: { id, status: 'PENDING' },
        data:  { status: 'RECEIVED', receivedAt: new Date() },
      });
      if (claim.count === 0) {
        const e = new Error('PO sudah diproses');
        e.status = 409;
        throw e;
      }

      for (const it of po.items) {
        await tx.product.update({
          where: { id: it.productId },
          data:  { stock: { increment: it.quantity } },
        });
        await tx.stockMovement.create({
          data: {
            productId: it.productId,
            type: 'PURCHASE',
            quantity: it.quantity,
            note: `Penerimaan ${po.code}`,
            refType: 'purchase_order',
            refId: po.id,
            userId: req.user.id,
          },
        });
      }
    }, { isolationLevel: 'Serializable' });
  } catch (err) {
    if (err.status === 409) return res.status(409).json({ message: err.message });
    if (err.code === 'P2034' || err?.meta?.code === '40001') {
      return res.status(409).json({ message: 'Bentrok dengan operasi lain, coba ulangi', code: 'serialization_retry' });
    }
    throw err;
  }

  await logActivity({
    userId: req.user.id, action: 'receive_po', entity: 'purchase_order',
    entityId: id, description: `Terima PO ${po.code}`, ipAddress: req.ip,
  });

  res.json({ message: 'Barang diterima, stok diperbarui' });
}));

router.post('/:id/cancel', authorize('admin'), asyncHandler(async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const po = await prisma.purchaseOrder.update({
    where: { id },
    data: { status: 'CANCELLED' },
  });
  res.json(po);
}));

export default router;
