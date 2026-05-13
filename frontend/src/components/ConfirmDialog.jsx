// Confirm dialog — pengganti `window.confirm()` native yang jelek di mobile
// dan tidak ikut tema/dark mode. Bisa dipakai deklaratif via <ConfirmDialog>
// atau imperatif via `confirm()` yang return Promise<boolean>.
//
// Contoh imperatif (paling praktis):
//   if (await confirm({ title: 'Hapus?', message: 'Yakin hapus item ini?' })) {
//     // ... lakukan delete
//   }

import { createRoot } from 'react-dom/client';
import { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';

export default function ConfirmDialog({
  open,
  title = 'Konfirmasi',
  message,
  confirmLabel = 'Ya, lanjutkan',
  cancelLabel = 'Batal',
  tone = 'danger', // danger | warning | primary
  onConfirm,
  onCancel,
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onCancel?.();
      if (e.key === 'Enter')  onConfirm?.();
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onConfirm, onCancel]);

  if (!open) return null;

  const toneMap = {
    danger: {
      icon:   'bg-rose-500/15 text-rose-600 dark:text-rose-400',
      button: 'btn-danger',
    },
    warning: {
      icon:   'bg-amber-500/15 text-amber-600 dark:text-amber-400',
      button: 'btn-primary',
    },
    primary: {
      icon:   'bg-brand-500/15 text-brand-600 dark:text-brand-400',
      button: 'btn-primary',
    },
  }[tone] || { icon: '', button: 'btn-primary' };

  return (
    <div
      onClick={onCancel}
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-fade-in"
      role="dialog"
      aria-modal="true"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-surface text-ink rounded-2xl shadow-lift border border-line animate-scale-in overflow-hidden"
      >
        <div className="flex items-start gap-4 p-5">
          <div className={`shrink-0 w-11 h-11 rounded-xl flex items-center justify-center ${toneMap.icon}`}>
            <AlertTriangle size={20} />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="font-semibold text-ink tracking-tight">{title}</h3>
            {message && <p className="text-sm text-ink-muted mt-1 leading-relaxed">{message}</p>}
          </div>
          <button
            onClick={onCancel}
            className="w-8 h-8 flex items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-muted"
            aria-label="Tutup"
          >
            <X size={16} />
          </button>
        </div>
        <div className="px-5 py-3 border-t border-line bg-surface-muted/50 flex justify-end gap-2">
          <button onClick={onCancel} className="btn-secondary">{cancelLabel}</button>
          <button onClick={onConfirm} className={toneMap.button} autoFocus>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Versi imperatif: `await confirm({...})` → Promise<boolean>.
 * Merender dialog sementara ke <body> lalu auto-cleanup setelah resolve.
 */
export function confirm(options) {
  return new Promise((resolve) => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const cleanup = (result) => {
      root.unmount();
      container.remove();
      resolve(result);
    };

    function Wrapper() {
      const [open, setOpen] = useState(true);
      return (
        <ConfirmDialog
          open={open}
          {...options}
          onCancel={() => { setOpen(false); setTimeout(() => cleanup(false), 160); }}
          onConfirm={() => { setOpen(false); setTimeout(() => cleanup(true), 160); }}
        />
      );
    }
    root.render(<Wrapper />);
  });
}
