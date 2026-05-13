import { Router } from 'express';
import prisma from '../lib/prisma.js';
import { authorize } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error.js';
import { parsePagination, paginatedResponse } from '../lib/pagination.js';

const router = Router();
router.use(authorize('admin'));

router.get('/', asyncHandler(async (req, res) => {
  const { userId, action } = req.query;
  const where = {};
  if (userId) where.userId = parseInt(userId, 10);
  if (action) where.action = String(action);

  const { page, pageSize, skip, take } = parsePagination(req, { pageSize: 100, max: 500 });
  const [rows, total] = await Promise.all([
    prisma.activityLog.findMany({
      where,
      include: { user: { select: { id: true, name: true, username: true, role: true } } },
      orderBy: { createdAt: 'desc' },
      skip, take,
    }),
    prisma.activityLog.count({ where }),
  ]);

  if (!req.query.page && !req.query.pageSize && !req.query.paginated) {
    return res.json(rows);
  }
  res.json(paginatedResponse({ rows, total, page, pageSize }));
}));

export default router;
