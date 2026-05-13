// Helper tunggal untuk tampilkan error dari API call ke toast.
//
// Kenapa perlu helper ini (bukan toast.error langsung):
//  - Plan-error (403 plan_*) sudah di-toast oleh interceptor di api.js.
//    Page handler kalau ikut toast lagi → muncul 2 kali.
//  - Kalau user klik tombol berulang kali dan semua request gagal,
//    tanpa `id` toast akan numpuk puluhan. Helper ini pakai id stabil
//    (method+url+status) supaya auto-dedupe.
//
// Dipakai di semua catch handler (tenant & platform admin).

import toast from 'react-hot-toast';

export function toastApiError(err, fallback = 'Terjadi kesalahan') {
  if (err?.isPlanError) return; // interceptor sudah toast
  const message = err?.response?.data?.message || fallback;
  const cfg = err?.config || {};
  const status = err?.response?.status || 'net';
  const id = `api-${cfg.method || 'req'}-${cfg.url || '?'}-${status}`;
  toast.error(message, { id, duration: 4000 });
}
