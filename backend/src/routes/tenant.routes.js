// Endpoint kelola info tenant sendiri (dipanggil oleh admin toko).
// Tidak menyentuh tabel lain kecuali Tenant.
import { Router } from 'express';
import { z } from 'zod';
import { rawPrisma } from '../lib/prisma.js';
import { authorize } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error.js';
import { invalidateTenant } from '../lib/tenantCache.js';
import { logActivity } from '../lib/logger.js';
import { getPlanLimits } from '../lib/planLimits.js';

const router = Router();

// GET /api/tenant — info tenant untuk dipakai frontend (nama, alamat, footer struk, dll)
router.get('/', asyncHandler(async (req, res) => {
  const tenant = await rawPrisma.tenant.findUnique({
    where: { id: req.tenantId },
    select: {
      id: true, slug: true, name: true, status: true, plan: true, trialEndsAt: true,
      contactEmail: true, contactPhone: true,
      receiptAddress: true, receiptPhone: true, receiptFooter: true, receiptPaper: true,
      loyaltyEnabled: true, loyaltyEarnRate: true, loyaltyRedeemRate: true,
    },
  });
  if (!tenant) return res.status(404).json({ message: 'Tenant tidak ditemukan' });

  // Hitung usage sekarang supaya frontend bisa tampilkan "50/100 produk"
  const [productCount, userCount, monthlyTrxCount, subscription] = await Promise.all([
    rawPrisma.product.count({ where: { tenantId: req.tenantId, isActive: true } }),
    rawPrisma.user.count({ where: { tenantId: req.tenantId, isActive: true } }),
    (() => {
      const m = new Date(); m.setDate(1); m.setHours(0, 0, 0, 0);
      return rawPrisma.transaction.count({
        where: { tenantId: req.tenantId, createdAt: { gte: m } },
      });
    })(),
    rawPrisma.subscription.findUnique({
      where: { tenantId: req.tenantId },
      select: { planCode: true, startsAt: true, endsAt: true, isActive: true },
    }),
  ]);

  const limits = getPlanLimits(tenant.plan);
  res.json({
    ...tenant,
    limits,
    usage: {
      products: productCount,
      users: userCount,
      monthlyTransactions: monthlyTrxCount,
    },
    subscription,
  });
}));

// PUT /api/tenant — update info umum + receipt settings (admin only)
const updateSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  contactEmail: z.string().email().nullable().optional(),
  contactPhone: z.string().min(6).max(20).nullable().optional(),
  receiptAddress: z.string().max(200).nullable().optional(),
  receiptPhone: z.string().max(30).nullable().optional(),
  receiptFooter: z.string().max(200).nullable().optional(),
  receiptPaper: z.enum(['58mm', '80mm']).optional(),
  loyaltyEnabled: z.boolean().optional(),
  loyaltyEarnRate: z.number().int().positive().max(1000000).optional(),
  loyaltyRedeemRate: z.number().int().positive().max(10000).optional(),
});

router.put('/', authorize('admin'), asyncHandler(async (req, res) => {
  const data = updateSchema.parse(req.body);
  const tenant = await rawPrisma.tenant.update({
    where: { id: req.tenantId },
    data,
    select: {
      id: true, slug: true, name: true, status: true, plan: true, trialEndsAt: true,
      contactEmail: true, contactPhone: true,
      receiptAddress: true, receiptPhone: true, receiptFooter: true, receiptPaper: true,
      loyaltyEnabled: true, loyaltyEarnRate: true, loyaltyRedeemRate: true,
    },
  });

  invalidateTenant(tenant.id);
  invalidateTenant(tenant.slug);

  await logActivity({
    userId: req.user.id,
    action: 'update_tenant',
    entity: 'tenant',
    entityId: tenant.id,
    description: 'Ubah pengaturan toko/struk',
    ipAddress: req.ip,
  });

  res.json(tenant);
}));

export default router;
