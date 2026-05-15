import { Link } from 'react-router-dom';
import { AlertTriangle, LogOut, CreditCard, MailIcon } from 'lucide-react';
import { useAuth } from '../store/auth';
import { logout as doLogout } from '../lib/logout';
import Logo from '../components/Logo';

export default function Suspended() {
  const { tenant, user } = useAuth();
  const canUpgrade = user?.role === 'admin';
  const trialExpired = tenant?.status === 'TRIAL';

  return (
    <div className="min-h-screen auth-hero relative flex items-center justify-center p-4">
      <div className="relative w-full max-w-md animate-fade-in-up">
        <div className="bg-surface text-ink rounded-2xl shadow-lift border border-line p-8 text-center space-y-4">
          <div className="flex justify-center">
            <Logo size={56} />
          </div>
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 mx-auto">
            <AlertTriangle size={30} />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">Akses Toko Dibekukan</h1>
            <p className="text-sm text-ink-muted mt-2 leading-relaxed">
              {trialExpired
                ? 'Masa trial toko Anda sudah berakhir. Upgrade ke PRO untuk melanjutkan memakai semua fitur.'
                : 'Akses toko Anda sedang dibekukan. Upgrade langganan atau hubungi admin platform untuk mengaktifkan kembali.'}
            </p>
          </div>
          {tenant && (
            <div className="text-xs text-ink-muted bg-surface-muted border border-line rounded-lg p-3">
              Toko: <span className="font-semibold text-ink">{tenant.name}</span>
              <span className="text-ink-faint"> · @{tenant.slug}</span>
            </div>
          )}
          {canUpgrade && (
            <Link to="/billing" className="btn-primary btn-lg w-full">
              <CreditCard size={16} /> Upgrade ke PRO
            </Link>
          )}
          <div className="text-sm text-ink-muted flex items-center justify-center gap-2">
            <MailIcon size={14} />
            <a href="mailto:support@posiva.my.id" className="text-brand-600 dark:text-brand-400 hover:underline">
              support@posiva.my.id
            </a>
          </div>
          <div className="flex gap-2 pt-2 border-t border-line">
            <Link to="/login" className="flex-1 btn-secondary text-sm">Login lain</Link>
            <button onClick={doLogout} className="flex-1 btn-danger text-sm">
              <LogOut size={14} /> Keluar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
