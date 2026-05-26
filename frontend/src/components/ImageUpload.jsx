// Image upload picker dengan drag-drop, preview, dan tombol hapus.
// Dipakai di form produk. Mengelola upload + delete ke backend via props callback.
//
// Props:
//   value    — URL gambar existing (nullable)
//   onUpload — async (File) → Promise<{ imageUrl, imageThumbUrl }>  (caller lakukan POST)
//   onDelete — async () → Promise<void>                               (caller lakukan DELETE)
//   disabled — disable saat belum ada productId (product baru)
//   hint     — teks hint kecil di bawah picker

import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Upload, X, ImageIcon, Loader2 } from 'lucide-react';

export default function ImageUpload({ value, onUpload, onDelete, disabled, hint }) {
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const pick = () => inputRef.current?.click();

  const handleFile = async (file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      return toast.error('File harus gambar (JPG / PNG / WEBP)');
    }
    if (file.size > 6 * 1024 * 1024) {
      return toast.error('Ukuran maksimum 6 MB');
    }
    setBusy(true);
    try {
      await onUpload(file);
    } catch (err) {
      // caller sudah toast kalau gagal; fallback di sini
      const msg = err?.response?.data?.message || 'Gagal upload gambar';
      toast.error(msg);
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const onDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    if (disabled || busy) return;
    const file = e.dataTransfer?.files?.[0];
    handleFile(file);
  };

  const onRemove = async () => {
    if (!onDelete) return;
    setBusy(true);
    try {
      await onDelete();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Gagal hapus foto');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      {value ? (
        <div className="relative group inline-block">
          <img
            src={value}
            alt="Foto produk"
            className="w-40 h-40 object-cover rounded-xl border border-line bg-surface-muted"
            loading="lazy"
          />
          {/* Desktop: muncul saat hover. Touch device tidak punya hover, jadi
              tombol Ganti/Hapus juga ditampilkan permanen sebagai tombol kecil
              di bawah preview. */}
          <div className="absolute inset-0 bg-slate-950/0 group-hover:bg-slate-950/40 transition rounded-xl flex items-center justify-center gap-2 opacity-0 group-hover:opacity-100 pointer-events-none group-hover:pointer-events-auto">
            <button
              type="button"
              onClick={pick}
              disabled={busy || disabled}
              className="px-3 py-1.5 bg-white text-slate-900 rounded-lg text-xs font-semibold hover:bg-slate-100 disabled:opacity-50"
            >
              Ganti
            </button>
            <button
              type="button"
              onClick={onRemove}
              disabled={busy || disabled}
              className="px-3 py-1.5 bg-rose-600 text-white rounded-lg text-xs font-semibold hover:bg-rose-700 disabled:opacity-50"
            >
              Hapus
            </button>
          </div>
          {busy && (
            <div className="absolute inset-0 bg-white/60 rounded-xl flex items-center justify-center">
              <Loader2 size={22} className="animate-spin text-brand-600" />
            </div>
          )}
          {/* Tombol fallback untuk touch device (selalu kelihatan). */}
          <div className="flex gap-2 mt-2 sm:hidden">
            <button
              type="button"
              onClick={pick}
              disabled={busy || disabled}
              className="flex-1 px-3 py-1.5 bg-surface border border-line rounded-lg text-xs font-semibold text-ink hover:bg-surface-muted disabled:opacity-50"
            >
              Ganti
            </button>
            <button
              type="button"
              onClick={onRemove}
              disabled={busy || disabled}
              className="flex-1 px-3 py-1.5 bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30 rounded-lg text-xs font-semibold hover:bg-rose-500/25 disabled:opacity-50"
            >
              Hapus
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={pick}
          onDragEnter={(e) => { e.preventDefault(); setDragActive(true); }}
          onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
          onDragLeave={() => setDragActive(false)}
          onDrop={onDrop}
          disabled={busy || disabled}
          className={`w-40 h-40 rounded-xl border-2 border-dashed flex flex-col items-center justify-center gap-2 text-sm transition
            ${dragActive
              ? 'border-brand-500 bg-brand-500/10 text-brand-700 dark:text-brand-300'
              : 'border-line hover:border-brand-500/60 hover:bg-surface-muted text-ink-muted'}
            ${(busy || disabled) ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
        >
          {busy ? (
            <>
              <Loader2 size={22} className="animate-spin" />
              <span className="text-xs">Mengunggah...</span>
            </>
          ) : (
            <>
              <div className="w-10 h-10 rounded-lg bg-surface-muted flex items-center justify-center">
                <ImageIcon size={18} />
              </div>
              <div className="font-semibold text-xs">Pilih / seret foto</div>
              <div className="text-[10px] text-ink-faint">JPG · PNG · WEBP · max 6MB</div>
            </>
          )}
        </button>
      )}
      {hint && <div className="text-xs text-ink-faint mt-1.5">{hint}</div>}

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />
    </div>
  );
}
