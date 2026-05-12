import { Link } from 'react-router-dom';
import { Infinity as InfinityIcon } from 'lucide-react';
import clsx from 'clsx';
import { getQuota } from '../store/auth';

/**
 * Tampilkan 1 progress bar kuota (produk / user / transaksi bulanan).
 * Auto-hide kalau tenant plan punya limit null (unlimited).
 *
 * Props:
 *   tenant    — object tenant dari /api/tenant (harus include limits + usage)
 *   resource  — 'product' | 'user' | 'transaction'
 *   label     — teks label
 *   compact   — mode inline kecil untuk sidebar (default false = card full)
 */
export default function QuotaBar({ tenant, resource, label, compact = false }) {
  if (!tenant) return null;
  const q = getQuota(tenant, resource);

  if (q.isUnlimited) {
    if (compact) return null; // sembunyikan di mode compact kalau unlimited
    return (
      <div className={clsx('text-xs text-slate-500 flex items-center gap-1.5', !compact && 'mt-1')}>
        <InfinityIcon size={12} /> {label}: tanpa batas
      </div>
    );
  }

  const danger = q.percent >= 90;
  const warn = q.percent >= 70;
  const barColor = danger ? 'bg-red-500' : warn ? 'bg-amber-500' : 'bg-emerald-500';

  if (compact) {
    return (
      <div className="text-xs">
        <div className="flex justify-between text-slate-400 mb-0.5">
          <span>{label}</span>
          <span>{q.current}/{q.limit}</span>
        </div>
        <div className="h-1 bg-slate-700 rounded overflow-hidden">
          <div className={clsx('h-full transition-all', barColor)} style={{ width: `${q.percent}%` }} />
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex justify-between text-sm mb-1">
        <span className="text-slate-600">{label}</span>
        <span className={clsx('font-semibold', danger ? 'text-red-600' : 'text-slate-700')}>
          {q.current}/{q.limit}
        </span>
      </div>
      <div className="h-2 bg-slate-100 rounded overflow-hidden">
        <div className={clsx('h-full transition-all', barColor)} style={{ width: `${q.percent}%` }} />
      </div>
      {danger && (
        <div className="text-xs text-red-600 mt-1">
          Kuota {label.toLowerCase()} hampir habis.{' '}
          <Link to="/billing" className="underline font-semibold">Upgrade ke PRO</Link>
        </div>
      )}
    </div>
  );
}
