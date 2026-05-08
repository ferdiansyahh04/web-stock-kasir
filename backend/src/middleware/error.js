export function errorHandler(err, req, res, next) {
  console.error(err);
  if (err.name === 'ZodError') {
    return res.status(400).json({ message: 'Data tidak valid', issues: err.issues });
  }
  if (err.code === 'P2002') {
    return res.status(409).json({ message: 'Data duplikat (unique constraint)' });
  }
  if (err.code === 'P2025') {
    return res.status(404).json({ message: 'Data tidak ditemukan' });
  }
  res.status(err.status || 500).json({ message: err.message || 'Terjadi kesalahan server' });
}

export function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}
