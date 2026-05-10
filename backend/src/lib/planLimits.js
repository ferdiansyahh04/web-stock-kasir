// Definisi batasan per-plan untuk SaaS Posiva.
// Central file — diubah sekali, dipakai di backend + dikirim ke frontend
// via GET /api/tenant supaya UI bisa disable/enable fitur.
//
// Konvensi:
//   - null  = unlimited
//   - false = fitur dilarang
//   - true  = fitur diizinkan
//   - number = batas kuantitatif

export const PLAN_LIMITS = {
  FREE: {
    // Batasan kuantitatif
    maxProducts: 100,
    maxUsers: 2,                  // total user termasuk admin
    maxMonthlyTransactions: 300,  // rolling bulan kalender
    reportRangeDays: 7,           // laporan hanya 7 hari terakhir

    // Role yang boleh dibuat di FREE
    allowedUserRoles: ['admin', 'kasir'], // gudang = terkunci

    // Fitur on/off
    canExportPdf: false,
    canImportExcel: false,
    showBranding: true,
  },
  TRIAL: {
    maxProducts: null,
    maxUsers: null,
    maxMonthlyTransactions: null,
    reportRangeDays: null,
    allowedUserRoles: ['admin', 'kasir', 'gudang'],
    canExportPdf: true,
    canImportExcel: true,
    showBranding: false,
  },
  PRO: {
    maxProducts: null,
    maxUsers: null,
    maxMonthlyTransactions: null,
    reportRangeDays: null,
    allowedUserRoles: ['admin', 'kasir', 'gudang'],
    canExportPdf: true,
    canImportExcel: true,
    showBranding: false,
  },
};

export function getPlanLimits(plan) {
  return PLAN_LIMITS[plan] || PLAN_LIMITS.FREE;
}

export function isFeatureAllowed(plan, feature) {
  const limits = getPlanLimits(plan);
  return limits[feature] === true;
}
