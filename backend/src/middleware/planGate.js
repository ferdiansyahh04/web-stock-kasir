// Middleware untuk enforce batasan plan tenant.
//
// Semua helper di sini mengasumsikan req.tenantId + req.user.tenantId sudah di-set
// oleh authenticate middleware. Harus dipanggil SETELAH authenticate.
//
// Pola penggunaan:
//   router.post('/', requireFeature('canImportExcel'), upload.single('file'), handler);
//   router.post('/', ensureUnderQuota('product'), handler);

import { rawPrisma } from '../lib/prisma.js';
import { getPlanLimits } from '../lib/planLimits.js';

async function getTenantPlan(tenantId) {
  const tenant = await rawPrisma.tenant.findUnique({
    where: { id: tenantId },
    select: { plan: true, status: true },
  });
  return tenant?.plan || 'FREE';
}

/**
 * Blokir kalau fitur tertentu (flag boolean di planLimits) tidak diizinkan.
 * Contoh feature: canExportPdf, canImportExcel.
 */
export function requireFeature(feature) {
  return async (req, res, next) => {
    try {
      const plan = await getTenantPlan(req.tenantId);
      const limits = getPlanLimits(plan);
      if (limits[feature] !== true) {
        return res.status(403).json({
          message: 'Fitur ini tidak tersedia di plan kamu. Upgrade ke PRO untuk membuka.',
          code: 'plan_feature_blocked',
          feature,
          currentPlan: plan,
        });
      }
      next();
    } catch (e) { next(e); }
  };
}

/**
 * Blokir kalau kuota untuk resource tertentu sudah tercapai.
 * resource: 'product' | 'user' | 'transaction_monthly'
 */
export function ensureUnderQuota(resource) {
  return async (req, res, next) => {
    try {
      const plan = await getTenantPlan(req.tenantId);
      const limits = getPlanLimits(plan);

      let limit = null;
      let current = 0;

      if (resource === 'product') {
        limit = limits.maxProducts;
        if (limit == null) return next();
        current = await rawPrisma.product.count({
          where: { tenantId: req.tenantId, isActive: true },
        });
      } else if (resource === 'user') {
        limit = limits.maxUsers;
        if (limit == null) return next();
        current = await rawPrisma.user.count({
          where: { tenantId: req.tenantId, isActive: true },
        });
      } else if (resource === 'transaction_monthly') {
        limit = limits.maxMonthlyTransactions;
        if (limit == null) return next();
        const monthStart = new Date();
        monthStart.setDate(1);
        monthStart.setHours(0, 0, 0, 0);
        current = await rawPrisma.transaction.count({
          where: { tenantId: req.tenantId, createdAt: { gte: monthStart } },
        });
      }

      if (current >= limit) {
        return res.status(403).json({
          message: `Kuota ${resource} tercapai (${current}/${limit}). Upgrade ke PRO untuk unlimited.`,
          code: 'plan_quota_exceeded',
          resource,
          current,
          limit,
          currentPlan: plan,
        });
      }
      next();
    } catch (e) { next(e); }
  };
}

/**
 * Blokir role user baru yang tidak diizinkan di plan saat ini.
 * Dipakai di POST /api/users yang punya body.role.
 */
export function ensureAllowedUserRole() {
  return async (req, res, next) => {
    try {
      const plan = await getTenantPlan(req.tenantId);
      const limits = getPlanLimits(plan);
      const requestedRole = req.body?.role;
      if (!requestedRole) return next(); // biarkan validasi lain handle
      if (!limits.allowedUserRoles.includes(requestedRole)) {
        return res.status(403).json({
          message: `Role "${requestedRole}" tidak tersedia di plan ${plan}. Upgrade ke PRO.`,
          code: 'plan_role_blocked',
          role: requestedRole,
          currentPlan: plan,
          allowedRoles: limits.allowedUserRoles,
        });
      }
      next();
    } catch (e) { next(e); }
  };
}

/**
 * Batasi rentang tanggal query laporan sesuai plan.
 * Kalau user minta from yang lebih lama dari reportRangeDays, auto-clamp atau tolak.
 * Di sini kita TOLAK dengan error jelas supaya user paham harus upgrade.
 */
export function ensureReportRange() {
  return async (req, res, next) => {
    try {
      const plan = await getTenantPlan(req.tenantId);
      const limits = getPlanLimits(plan);
      if (limits.reportRangeDays == null) return next();

      // Tentukan 'from' dari query param (bisa dari ?days atau ?from)
      let fromDate = null;
      if (req.query.from) {
        fromDate = new Date(String(req.query.from));
      } else if (req.query.days) {
        const d = new Date();
        d.setDate(d.getDate() - parseInt(req.query.days, 10) + 1);
        fromDate = d;
      }

      if (fromDate) {
        const maxBack = new Date();
        maxBack.setDate(maxBack.getDate() - limits.reportRangeDays);
        maxBack.setHours(0, 0, 0, 0);
        if (fromDate < maxBack) {
          return res.status(403).json({
            message: `Plan ${plan} hanya bisa lihat laporan ${limits.reportRangeDays} hari terakhir. Upgrade ke PRO.`,
            code: 'plan_report_range_blocked',
            maxRangeDays: limits.reportRangeDays,
            currentPlan: plan,
          });
        }
      }
      next();
    } catch (e) { next(e); }
  };
}
