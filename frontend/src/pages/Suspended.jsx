import { Link } from 'react-router-dom';
import { AlertTriangle, LogOut, CreditCard } from 'lucide-react';
import { useAuth } from '../store/auth';

export default function Suspended() {
  const { tenant, user, logout } = useAuth();
  const canUpgrade = user?.role === 'admin';

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
      <div className="max-w-md w-full card p-8 text-center space-y-4">
        <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-amber-100 text-amber-600">
          <AlertTriangle size={28} />
        </div>
        <h1 className="text-xl font-bold text-slate-800">Akses Toko Dibekukan</h1>
        <p className="text-slate-600 text-sm leading-relaxed">
          {tenant?.status === 'TRIAL'
            ? 'Masa trial toko Anda sudah berakhir. Upgrade ke PRO untuk melanjutkan memakai semua fitur.'
            : 'Akses toko Anda sedang dibekukan. Upgrade langganan atau hubungi admin platform untuk mengaktifkan kembali.'}
        </p>
        {tenant && (
          <div className="text-xs text-slate-500 bg-slate-100 rounded-lg p-3">
            Toko: <span className="font-semibold">{tenant.name}</span> ({tenant.slug})
          </div>
        )}
        {canUpgrade && (
          <Link
            to="/billing"
            className="btn-primary w-full"
          >
            <CreditCard size={16} /> Upgrade ke PRO
          </Link>
        )}
        <div className="text-sm text-slate-500">
          Kontak: <a href="mailto:support@posiva.my.id" className="text-brand-700 hover:underline">support@posiva.my.id</a>
        </div>
        <div className="flex gap-2 pt-2">
          <Link to="/login" className="flex-1 btn-secondary text-sm">Kembali ke Login</Link>
          <button onClick={logout} className="flex-1 flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm">
            <LogOut size={14} /> Keluar
          </button>
        </div>
      </div>
    </div>
  );
}
