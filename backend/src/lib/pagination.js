// Helper pagination seragam untuk endpoint list.
// Query params yang dikenali:
//   ?page=1&pageSize=50
//   ?limit=50 (legacy — tetap didukung, di-map ke pageSize, page=1)
//
// Return { page, pageSize, skip, take } supaya bisa langsung dipakai ke Prisma.

export function parsePagination(req, defaults = { pageSize: 50, max: 200 }) {
  const rawPage = parseInt(req.query.page || '1', 10);
  const legacyLimit = req.query.limit ? parseInt(req.query.limit, 10) : null;
  const rawSize = parseInt(req.query.pageSize || (legacyLimit ?? defaults.pageSize), 10);

  const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
  const pageSize = Math.min(
    defaults.max,
    Math.max(1, Number.isFinite(rawSize) ? rawSize : defaults.pageSize),
  );
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

/**
 * Wrap list + total ke envelope standar supaya frontend selalu dapat
 * { rows, total, page, pageSize }. Untuk backward-compat, endpoint legacy
 * bisa return array lama kalau req.query.paginated bukan "true".
 */
export function paginatedResponse({ rows, total, page, pageSize }) {
  return { rows, total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}
