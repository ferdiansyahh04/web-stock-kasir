import { Link } from 'react-router-dom';
import { Infinity as InfinityIcon } from 'lucide-react';
import clsx from 'clsx';
import { getQuota } from '../store/auth';

/**
 * Bar progres kuota (produk / user / transaksi bulanan).
 * Auto-hide jika plan unlimited. Mendukung mode compact untuk sidebar.
 */
export default function QuotaBar({ tenant, resource, label, compact = false }) {
  if (!tenant) return null;
  const q = getQuota(tenant, resource);

  if (q.isUnlimited) {
    if (compact) return null;
    return (
      <div className={clsx('text-xs text-ink-muted flex items-center gap-1.5', !compact && 'mt-1')}>
        <InfinityIcon size={12} /> {label}: tanpa batas
      </div>
    );
  }

  const danger = q.percent >= 90;
  const warn = q.percent >= 70;
  const barGradient = danger
    ? 'from-rose-500 to-rose-600'
    : warn
      ? 'from-amber-400 to-amber-600'
      : 'from-brand-500 to-brand-600';

  if (compact) {
    return (
      <div className="text-xs">
        <div className="flex justify-between text-ink-muted mb-0.5">
          <span>{label}</span>
          <span className="tnum">{q.current}/{q.limit}</span>
        </div>
        <div className="h-1 bg-surface-muted rounded overflow-hidden">
          <div
            className={clsx('h-full rounded bg-gradient-to-r transition-all duration-500', barGradient)}
            style={{ width: `${q.percent}%` }}
          />
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex justify-between text-sm mb-1.5">
        <span className="text-ink-muted">{label}</span>
        <span className={clsx('font-semibold tnum', danger ? 'text-rose-600 dark:text-rose-400' : 'text-ink')}>
          {q.current}/{q.limit}
        </span>
      </div>
      <div className="h-2 bg-surface-muted rounded-full overflow-hidden">
        <div
          className={clsx('h-full rounded-full bg-gradient-to-r transition-all duration-500', barGradient)}
          style={{ width: `${q.percent}%` }}
        />
      </div>
      {danger && (
        <div className="text-xs text-rose-600 dark:text-rose-400 mt-1.5">
          Kuota {label.toLowerCase()} hampir habis.{' '}
          <Link to="/billing" className="underline font-semibold">Upgrade ke PRO</Link>
        </div>
      )}
    </div>
  );
}
