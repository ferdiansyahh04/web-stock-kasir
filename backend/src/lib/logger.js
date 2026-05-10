import tenantPrisma, { rawPrisma } from './prisma.js';
import { getTenantContext, getTenantId } from './tenantContext.js';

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
      console.error('[logger] Lewati log karena tenantId tidak diketahui:', action, description);
      return;
    }
    if (!userId) {
      console.error('[logger] Lewati log karena userId tidak diketahui:', action, description);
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
    console.error('logActivity error:', e.message);
  }
}

// Re-export untuk kompatibilitas dengan kode lama yang mungkin butuh tenantPrisma dari logger.
export { tenantPrisma };
