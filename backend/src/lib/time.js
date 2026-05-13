// Helper timezone-aware. Semua "hari ini / bulan ini" di laporan & planGate
// harus lewat file ini supaya konsisten. Default zona: Asia/Jakarta (WIB).
//
// Alasan: kalau server running di UTC dan toko di WIB, toko buka jam 08:00
// sampai 22:00 WIB = 01:00–15:00 UTC. Kalau kita pakai new Date().setHours(0)
// tanpa tz conversion, "hari ini" di server = 07:00 WIB–besok 06:59 WIB → trx
// jam 23:00 WIB masuk "besok" dari sudut pandang kasir.
//
// Tidak pakai dependency eksternal — cukup Intl.DateTimeFormat + offset hack.

const TZ = process.env.APP_TIMEZONE || 'Asia/Jakarta';

/**
 * Hitung offset zona APP_TIMEZONE dari UTC, dalam milidetik, untuk tanggal
 * tertentu. (Perlu per-tanggal untuk zona yang punya DST; WIB tidak DST,
 * tapi code ini jadi future-proof.)
 */
function tzOffsetMs(date) {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hour12: false,
  });
  const parts = dtf.formatToParts(date).reduce((a, p) => {
    if (p.type !== 'literal') a[p.type] = p.value;
    return a;
  }, {});
  const asUTC = Date.UTC(
    parseInt(parts.year, 10),
    parseInt(parts.month, 10) - 1,
    parseInt(parts.day, 10),
    parseInt(parts.hour === '24' ? '0' : parts.hour, 10),
    parseInt(parts.minute, 10),
    parseInt(parts.second, 10),
  );
  return asUTC - date.getTime();
}

/**
 * Awal hari (00:00:00.000) di zona APP_TIMEZONE, dikembalikan sebagai Date
 * absolut (UTC). Bisa dipakai langsung ke Prisma where.gte.
 */
export function startOfDay(date = new Date()) {
  const off = tzOffsetMs(date);
  // Geser ke TZ, reset ke 00:00, lalu geser balik ke UTC.
  const local = new Date(date.getTime() + off);
  local.setUTCHours(0, 0, 0, 0);
  return new Date(local.getTime() - off);
}

export function endOfDay(date = new Date()) {
  const start = startOfDay(date);
  return new Date(start.getTime() + 24 * 60 * 60 * 1000 - 1);
}

/**
 * Awal bulan berjalan di zona APP_TIMEZONE.
 */
export function startOfMonth(date = new Date()) {
  const off = tzOffsetMs(date);
  const local = new Date(date.getTime() + off);
  local.setUTCDate(1);
  local.setUTCHours(0, 0, 0, 0);
  return new Date(local.getTime() - off);
}

/**
 * Awal hari N hari yang lalu (inklusif hari ini).
 * Mis. startOfDaysAgo(13) → awal dari 14 hari terakhir termasuk hari ini.
 */
export function startOfDaysAgo(days, date = new Date()) {
  const start = startOfDay(date);
  return new Date(start.getTime() - days * 24 * 60 * 60 * 1000);
}

/**
 * Format tanggal YYYY-MM-DD dalam zona APP_TIMEZONE.
 * Dipakai untuk key chart harian supaya "hari ini" di chart cocok dengan
 * kalender lokal user.
 */
export function formatDateKey(date) {
  const off = tzOffsetMs(date);
  return new Date(date.getTime() + off).toISOString().slice(0, 10);
}

export function getTimezone() { return TZ; }
