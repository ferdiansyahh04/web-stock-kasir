import clsx from 'clsx';

/**
 * Komponen logo Posiva reusable.
 *
 * File sumber: /public/logo.png (square 1:1 transparent — berisi P mark di
 * atas, teks "posiva" di tengah, dan tagline di bawah).
 *
 * Strategi: tampilkan logo langsung dengan object-fit: contain. Tidak ada
 * background box supaya transparansi PNG-nya kelihatan alami di atas latar
 * apa pun (dark sidebar, gradient login page, dll).
 *
 * Cache-busting: URL-nya ditambahkan query `?v=BUILD_VERSION` yang di-inject
 * Vite saat build (via define). Setiap deploy menghasilkan nilai baru, jadi
 * browser & CDN otomatis fetch versi baru tanpa perlu purge manual.
 *
 * Props:
 *   size      : number (px) — ukuran sisi (default: 48)
 *   className : tambahan class tailwind
 */
// Fallback timestamp saat dev (di production, Vite inject __BUILD_VERSION__).
const BUILD_VERSION = typeof __BUILD_VERSION__ !== 'undefined' ? __BUILD_VERSION__ : 'dev';
const LOGO_SRC = `/logo.png?v=${BUILD_VERSION}`;

export default function Logo({ size = 48, className }) {
  return (
    <img
      src={LOGO_SRC}
      alt="Posiva"
      width={size}
      height={size}
      className={clsx('inline-block shrink-0', className)}
      style={{
        width: size,
        height: size,
        objectFit: 'contain',
      }}
    />
  );
}
