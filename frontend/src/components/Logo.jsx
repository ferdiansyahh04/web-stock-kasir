import clsx from 'clsx';

/**
 * Komponen logo Posiva reusable.
 *
 * File sumber: /public/logo.png (square 1:1 — berisi P mark di atas, teks
 * "posiva" di tengah, dan tagline di bawah, dengan background gelap).
 *
 * Strategi: selalu tampilkan logo penuh dengan object-fit: contain supaya
 * proporsi tidak pecah. Background dark matching logo-nya.
 *
 * Props:
 *   size      : number (px) — ukuran sisi (default: 48)
 *   rounded   : boolean — kasih rounded corners (default: true)
 *   className : tambahan class tailwind
 */
export default function Logo({ size = 48, rounded = true, className }) {
  return (
    <div
      className={clsx(
        'inline-flex items-center justify-center shrink-0 bg-[#0a1729]',
        rounded && 'rounded-xl',
        className
      )}
      style={{ width: size, height: size }}
      aria-label="Posiva"
    >
      <img
        src="/logo.png"
        alt=""
        aria-hidden="true"
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'contain',
          display: 'block',
        }}
      />
    </div>
  );
}
