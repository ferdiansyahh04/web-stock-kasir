import { Router } from 'express';
import prisma from '../lib/prisma.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error.js';

const router = Router();
router.use(authenticate, authorize('admin'));

router.get('/', asyncHandler(async (req, res) => {
  const { userId, action, limit } = req.query;
  const where = {};
  if (userId) where.userId = parseInt(userId, 10);
  if (action) where.action = String(action);
  const logs = await prisma.activityLog.findMany({
    where,
    include: { user: { select: { id: true, name: true, username: true, role: true } } },
    orderBy: { createdAt: 'desc' },
    take: limit ? parseInt(limit, 10) : 200,
  });
  res.json(logs);
}));

export default router;
