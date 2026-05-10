// Auth middleware khusus untuk platform admin endpoints (/api/platform/*).
// Sengaja dipisah dari tenant auth:
//   - Tidak menjalankan tenantContext (ALS) karena endpoint platform lintas tenant.
//   - JWT payload.type HARUS 'platform'; token tenant biasa tidak diterima.
//   - Error 401 generic untuk menghindari enumeration.

import jwt from 'jsonwebtoken';
import { rawPrisma } from '../lib/prisma.js';

export function platformAuthenticate(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ message: 'Token tidak ada' });

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ message: 'Token tidak valid' });
  }

  if (payload.type !== 'platform') {
    return res.status(401).json({ message: 'Token bukan untuk platform' });
  }

  req.platformAdmin = payload; // { id, username, name, role, type:'platform' }
  next();
}

// Verifikasi admin masih aktif (dipanggil di endpoint sensitif)
export async function ensureActivePlatformAdmin(req, res, next) {
  const admin = await rawPrisma.platformAdmin.findUnique({
    where: { id: req.platformAdmin.id },
    select: { id: true, isActive: true, role: true },
  });
  if (!admin || !admin.isActive) {
    return res.status(401).json({ message: 'Akun platform tidak aktif' });
  }
  req.platformAdmin.role = admin.role;
  next();
}
