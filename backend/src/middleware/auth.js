import jwt from 'jsonwebtoken';
import prisma from '../lib/prisma.js';

export function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ message: 'Token tidak ada' });

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    req.user = payload; // { id, username, role, name }
    next();
  } catch {
    return res.status(401).json({ message: 'Token tidak valid atau kadaluarsa' });
  }
}

export function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ message: 'Belum login' });
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ message: 'Akses ditolak untuk role ini' });
    }
    next();
  };
}

// Pastikan user masih aktif di DB (dipanggil di endpoint sensitif)
export async function ensureActiveUser(req, res, next) {
  const u = await prisma.user.findUnique({ where: { id: req.user.id } });
  if (!u || !u.isActive) {
    return res.status(401).json({ message: 'Akun tidak aktif' });
  }
  next();
}
