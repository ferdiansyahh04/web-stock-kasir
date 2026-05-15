import tenantPrisma, { rawPrisma } from './prisma.js';
import { getTenantContext, getTenantId } from './tenantContext.js';
import { logger as appLogger } from './log.js';

/**
 * Tulis baris ActivityLog.
 * - Jika dipanggil dalam tenant context → tenantId otomatis dari context.
 * - Jika dipanggil dari kode sistem (misal signup), sebutkan tenantId secara eksplisit.
 * - Baris tanpa tenantId akan ditolak.
 */
export async function logActivity({
  userId,
  action,
  entity,
  entityId,
  description,
  ipAddress,
  tenantId, // optional override
}) {
  try {
    const ctx = getTenantContext();
    const resolvedTenantId = tenantId ?? getTenantId();

    if (!resolvedTenantId) {
      appLogger.warn({ action, description }, '[logger] Lewati log: tenantId tidak diketahui');
      return;
    }
    if (!userId) {
      appLogger.warn({ action, description }, '[logger] Lewati log: userId tidak diketahui');
      return;
    }

    // Pakai rawPrisma + isi tenantId manual agar tidak tergantung context saat dipanggil dari signup.
    await rawPrisma.activityLog.create({
      data: {
        tenantId: resolvedTenantId,
        userId,
        action,
        entity: entity ?? null,
        entityId: entityId ?? null,
        description: description ?? null,
        ipAddress: ipAddress ?? null,
      },
    });
  } catch (e) {
    appLogger.error({ err: e, action }, 'logActivity error');
  }
}

// Re-export untuk kompatibilitas dengan kode lama yang mungkin butuh tenantPrisma dari logger.
export { tenantPrisma };
