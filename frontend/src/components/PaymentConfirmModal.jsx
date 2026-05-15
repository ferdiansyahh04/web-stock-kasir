// Modal konfirmasi pembayaran non-tunai (Transfer / QRIS).
// Ditampilkan full-screen di POS sebelum checkout final supaya:
//   1. Pembeli bisa lihat detail rekening / QR untuk bayar.
//   2. Kasir konfirmasi setelah lihat dana masuk → cuma "Sudah Diterima"
//      yang akan trigger checkout. Tidak ada otomasi/integrasi gateway.
//
// Props:
//   open, onClose, onConfirm(paymentRef)
//   paymentType: 'TRANSFER' | 'QRIS'
//   total       : nominal yang harus dibayar (number)
//   tenant      : object tenant (untuk baca rekening/qrisImage)

import { useEffect, useState } from 'react';
import {
  X, Check, Copy, CreditCard, QrCode, Smartphone, AlertCircle, Maximize2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { formatRp } from '../lib/format';

export default function PaymentConfirmModal({
  open, onClose, onConfirm,
  paymentType, total, tenant,
}) {
  const [paymentRef, setPaymentRef] = useState('');
  const [zoomQris, setZoomQris] = useState(false);

  useEffect(() => {
    if (!open) {
      setPaymentRef('');
      setZoomQris(false);
      return;
    }
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
      if (e.key === 'Enter') onConfirm?.(paymentRef.trim() || null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, onConfirm, paymentRef]);

  if (!open) return null;

  const isTransfer = paymentType === 'TRANSFER';
  const isQris = paymentType === 'QRIS';

  const hasBank = tenant?.bankName && tenant?.bankAccountNumber;
  const hasQris = !!tenant?.qrisImageUrl;

  const copy = async (text, label) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} disalin`);
    } catch {
      toast.error('Gagal menyalin');
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-950/70 backdrop-blur-md animate-fade-in"
      role="dialog" aria-modal="true"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-surface text-ink rounded-2xl shadow-lift border border-line animate-scale-in overflow-hidden flex flex-col max-h-[95vh]"
      >
        {/* Header dengan total prominent */}
        <div className="relative px-6 py-5 bg-gradient-to-br from-brand-500 to-brand-700 text-white overflow-hidden">
          <div className="pointer-events-none absolute -top-10 -right-10 w-40 h-40 rounded-full bg-white/10 blur-2xl" />
          <button
            onClick={onClose}
            className="absolute top-3 right-3 w-8 h-8 flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 text-white"
            aria-label="Tutup"
          >
            <X size={18} />
          </button>
          <div className="relative flex items-center gap-2 text-xs uppercase tracking-wider opacity-90">
            {isTransfer && <CreditCard size={14} />}
            {isQris && <QrCode size={14} />}
            <span>{isTransfer ? 'Transfer Bank' : 'Pembayaran QRIS'}</span>
          </div>
          <div className="relative text-3xl font-bold tnum mt-1">{formatRp(total)}</div>
          <div className="relative text-xs opacity-90 mt-0.5">
            Pembeli silakan bayar sesuai nominal di atas.
          </div>
        </div>

        {/* Body */}
        <div className="p-5 lg:p-6 overflow-y-auto">
          {isTransfer && (
            <TransferContent tenant={tenant} total={total} hasBank={hasBank} onCopy={copy} />
          )}
          {isQris && (
            <QrisContent
              tenant={tenant}
              hasQris={hasQris}
              onZoom={() => setZoomQris(true)}
            />
          )}

          {/* Reference number opsional */}
          <div className="mt-5 pt-4 border-t border-line">
            <label className="label flex items-center gap-1">
              <Smartphone size={12} />
              Nomor Referensi <span className="text-ink-faint font-normal normal-case">(opsional)</span>
            </label>
            <input
              type="text"
              className="input"
              value={paymentRef}
              onChange={(e) => setPaymentRef(e.target.value)}
              placeholder={isTransfer ? '4 digit terakhir rekening pengirim' : 'ID transaksi QRIS'}
              maxLength={100}
              autoFocus
            />
            <p className="text-xs text-ink-faint mt-1">
              Untuk audit. Contoh: nomor rekening pengirim (4 digit), atau ID transaksi dari notif QRIS.
            </p>
          </div>
        </div>

        {/* Footer dengan tombol konfirmasi */}
        <div className="px-5 py-4 border-t border-line bg-surface-muted/60 flex items-center justify-between gap-3">
          <div className="text-xs text-ink-muted hidden sm:block">
            Klik <b className="text-ink">"Sudah Diterima"</b> setelah verifikasi dana masuk.
          </div>
          <div className="flex gap-2">
            <button onClick={onClose} className="btn-secondary">Batal</button>
            <button
              onClick={() => onConfirm(paymentRef.trim() || null)}
              className="btn-primary btn-lg"
              disabled={isTransfer && !hasBank}
            >
              <Check size={16} /> Sudah Diterima
            </button>
          </div>
        </div>
      </div>

      {/* Zoom QRIS overlay (untuk customer-facing) */}
      {zoomQris && hasQris && (
        <div
          onClick={() => setZoomQris(false)}
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-white animate-fade-in cursor-zoom-out"
        >
          <div className="text-center max-w-2xl w-full">
            <img
              src={tenant.qrisImageUrl}
              alt="QRIS"
              className="w-full max-h-[80vh] object-contain"
            />
            <div className="mt-4 text-slate-900">
              <div className="text-2xl font-bold tnum">{formatRp(total)}</div>
              <div className="text-sm text-slate-600 mt-1">
                {tenant.qrisMerchantName || tenant.name} — Scan dengan aplikasi pembayaran apapun
              </div>
              <div className="text-xs text-slate-400 mt-3">Klik di mana saja untuk tutup</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function TransferContent({ tenant, total, hasBank, onCopy }) {
  if (!hasBank) {
    return (
      <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 flex gap-3">
        <AlertCircle size={20} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        <div className="text-sm">
          <div className="font-semibold text-amber-700 dark:text-amber-300">Belum ada rekening</div>
          <div className="text-amber-700/80 dark:text-amber-300/80 mt-0.5">
            Tambahkan rekening di <b>Pengaturan → Pengaturan Pembayaran</b> supaya kasir & pembeli bisa lihat detail transfer.
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <div className="text-sm text-ink-muted">Transfer ke rekening berikut:</div>
      <div className="rounded-2xl border border-line bg-surface-muted/60 p-5 space-y-3">
        <Row
          label="Bank"
          value={<span className="font-bold text-lg">{tenant.bankName}</span>}
        />
        <Row
          label="Nomor Rekening"
          value={
            <button
              onClick={() => onCopy(tenant.bankAccountNumber, 'Nomor rekening')}
              className="font-mono font-bold text-lg tnum tracking-wide hover:text-brand-600 dark:hover:text-brand-400 inline-flex items-center gap-1.5 transition"
            >
              {tenant.bankAccountNumber}
              <Copy size={14} className="opacity-60" />
            </button>
          }
        />
        <Row
          label="Atas Nama"
          value={<span className="font-semibold">{tenant.bankAccountHolder || tenant.name}</span>}
        />
        <div className="pt-3 border-t border-line">
          <Row
            label="Jumlah Transfer"
            value={
              <button
                onClick={() => onCopy(String(total), 'Nominal')}
                className="font-bold text-xl tnum text-brand-700 dark:text-brand-300 hover:opacity-80 inline-flex items-center gap-1.5"
              >
                {formatRp(total)}
                <Copy size={14} className="opacity-60" />
              </button>
            }
          />
        </div>
      </div>
      <div className="flex items-start gap-2 text-xs text-ink-muted bg-surface-muted rounded-lg p-3 border border-line">
        <AlertCircle size={14} className="shrink-0 mt-0.5 text-brand-600 dark:text-brand-400" />
        <div>
          Setelah pembeli transfer, cek mBanking / SMS notif. Klik <b className="text-ink">"Sudah Diterima"</b> kalau dana sudah masuk.
        </div>
      </div>
    </div>
  );
}

function QrisContent({ tenant, hasQris, onZoom }) {
  if (!hasQris) {
    return (
      <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 flex gap-3">
        <AlertCircle size={20} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        <div className="text-sm">
          <div className="font-semibold text-amber-700 dark:text-amber-300">Belum ada QRIS</div>
          <div className="text-amber-700/80 dark:text-amber-300/80 mt-0.5">
            Upload gambar QRIS di <b>Pengaturan → Pengaturan Pembayaran</b>. Setelah itu bisa ditampilkan ke pembeli untuk scan.
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <div className="text-sm text-ink-muted">
        Tunjukkan QR berikut ke pembeli untuk scan dengan aplikasi pembayaran apapun (GoPay, OVO, Dana, ShopeePay, BCA Mobile, dll):
      </div>
      <div className="relative">
        <img
          src={tenant.qrisImageUrl}
          alt="QRIS"
          className="w-full max-w-sm mx-auto rounded-xl border border-line bg-white p-3"
        />
        <button
          onClick={onZoom}
          className="absolute top-2 right-2 px-2.5 py-1.5 rounded-lg bg-slate-900/80 text-white text-xs font-semibold hover:bg-slate-900 inline-flex items-center gap-1.5 transition"
          title="Tampilkan layar penuh untuk pembeli"
        >
          <Maximize2 size={12} /> Layar Penuh
        </button>
      </div>
      <div className="text-center text-sm">
        <div className="font-semibold text-ink">{tenant.qrisMerchantName || tenant.name}</div>
        <div className="text-ink-muted">QRIS · National Standard</div>
      </div>
      <div className="flex items-start gap-2 text-xs text-ink-muted bg-surface-muted rounded-lg p-3 border border-line">
        <AlertCircle size={14} className="shrink-0 mt-0.5 text-brand-600 dark:text-brand-400" />
        <div>
          QRIS statis = pembeli ketik nominal sendiri. Setelah notif masuk ke aplikasi merchant, klik <b className="text-ink">"Sudah Diterima"</b>.
        </div>
      </div>
    </div>
  );
}

function Row({ label, value }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-xs uppercase tracking-wider text-ink-muted">{label}</span>
      <div>{value}</div>
    </div>
  );
}
