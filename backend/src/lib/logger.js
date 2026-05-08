import prisma from './prisma.js';

export async function logActivity({ userId, action, entity, entityId, description, ipAddress }) {
  try {
    await prisma.activityLog.create({
      data: { userId, action, entity, entityId, description, ipAddress },
    });
  } catch (e) {
    // jangan gagalkan request cuma karena log gagal
    console.error('logActivity error:', e.message);
  }
}
