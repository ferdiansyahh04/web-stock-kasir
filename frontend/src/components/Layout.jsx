import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useEffect } from 'react';
import api from '../lib/api';
import { useAuth } from '../store/auth';
import {
  LayoutDashboard, ShoppingCart, Package, Layers, Boxes, Truck, FileText,
  Users as UsersIcon, Activity, BarChart3, LogOut, KeyRound, Tag, AlertTriangle, Sparkles,
  Settings as SettingsIcon, Wallet, UserCircle, CreditCard
} from 'lucide-react';
import clsx from 'clsx';
import Logo from './Logo';

const menu = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['admin', 'kasir', 'gudang'] },
  { to: '/pos', label: 'Kasir (POS)', icon: ShoppingCart, roles: ['admin', 'kasir'] },
  { to: '/transactions', label: 'Transaksi', icon: FileText, roles: ['admin', 'kasir'] },
  { to: '/cashflow', label: 'Kas Operasional', icon: Wallet, roles: ['admin', 'kasir'] },
  { to: '/customers', label: 'Pelanggan', icon: UserCircle, roles: ['admin', 'kasir'] },
  { to: '/products', label: 'Produk', icon: Package, roles: ['admin', 'kasir', 'gudang'] },
  { to: '/categories', label: 'Kategori', icon: Tag, roles: ['admin'] },
  { to: '/stock', label: 'Stok / Mutasi', icon: Boxes, roles: ['admin', 'gudang'] },
  { to: '/suppliers', label: 'Supplier', icon: Truck, roles: ['admin', 'gudang'] },
  { to: '/purchases', label: 'Pembelian', icon: Layers, roles: ['admin', 'gudang'] },
  { to: '/reports', label: 'Laporan', icon: BarChart3, roles: ['admin'] },
  { to: '/users', label: 'Karyawan', icon: UsersIcon, roles: ['admin'] },
  { to: '/activities', label: 'Aktivitas', icon: Activity, roles: ['admin'] },
  { to: '/billing', label: 'Langganan', icon: CreditCard, roles: ['admin'] },
  { to: '/settings', label: 'Pengaturan', icon: SettingsIcon, roles: ['admin'] },
];

function getTrialBanner(tenant) {
  if (!tenant) return null;
  if (tenant.status === 'SUSPENDED') {
    return {
      tone: 'red',
      icon: AlertTriangle,
      text: 'Akses toko dibekukan. Operasi tulis (simpan/edit) diblokir.',
      cta: { to: '/billing', label: 'Upgrade' },
    };
  }

  // Subscription aktif & mendekati kadaluarsa → ingatkan renewal
  const sub = tenant.subscription;
  if (sub?.isActive && sub.endsAt) {
    const end = new Date(sub.endsAt);
    const days = Math.ceil((end - new Date()) / 86400000);
    if (days >= 0 && days <= 7) {
      return {
        tone: 'amber',
        icon: Sparkles,
        text: `Langganan PRO berakhir dalam ${days} hari. Perpanjang untuk mempertahankan semua fitur.`,
        cta: { to: '/billing', label: 'Perpanjang' },
      };
    }
  }

  // Trial expiring
  if (tenant.status === 'TRIAL' && tenant.trialEndsAt) {
    const end = new Date(tenant.trialEndsAt);
    const ms = end - new Date();
    if (ms < 0) {
      return {
        tone: 'red',
        icon: AlertTriangle,
        text: 'Masa trial sudah habis. Upgrade ke PRO agar bisa lanjut transaksi.',
        cta: { to: '/billing', label: 'Upgrade' },
      };
    }
    const days = Math.ceil(ms / 86400000);
    if (days <= 3) {
      return {
        tone: 'amber',
        icon: Sparkles,
        text: `Trial berakhir dalam ${days} hari. Upgrade agar fitur tetap aktif.`,
        cta: { to: '/billing', label: 'Upgrade' },
      };
    }
  }

  // Tenant baru di-downgrade dari PRO ke FREE karena subscription expired
  if (tenant.plan === 'FREE' && tenant.status === 'ACTIVE') {
    // Cek apakah ada subscription yang pernah aktif tapi sekarang expired
    if (sub && !sub.isActive && sub.endsAt && new Date(sub.endsAt) < new Date()) {
      return {
        tone: 'amber',
        icon: Sparkles,
        text: 'Langganan PRO sudah berakhir. Sekarang di paket FREE dengan batasan. Perpanjang kapan saja.',
        cta: { to: '/billing', label: 'Perpanjang' },
      };
    }
  }

  return null;
}

export default function Layout() {
  const { user, tenant, setTenant, logout } = useAuth();
  const navigate = useNavigate();

  // Refresh tenant info (termasuk limits + usage) tiap mount dan tiap 2 menit
  useEffect(() => {
    const refresh = () => {
      api.get('/tenant').then((r) => setTenant(r.data)).catch(() => {});
    };
    refresh();
    const t = setInterval(refresh, 2 * 60 * 1000);
    return () => clearInterval(t);
  }, [setTenant]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const banner = getTrialBanner(tenant);
  const bannerClass = {
    red: 'bg-red-100 text-red-800 border-red-200',
    amber: 'bg-amber-100 text-amber-800 border-amber-200',
  }[banner?.tone];

  const roleBadge = {
    admin: 'bg-blue-100 text-blue-700',
    kasir: 'bg-amber-100 text-amber-700',
    gudang: 'bg-emerald-100 text-emerald-700',
  }[user?.role] || 'bg-slate-100 text-slate-700';

  return (
    <div className="min-h-screen flex">
      <aside className="w-64 bg-slate-900 text-slate-100 flex flex-col">
        <div className="px-5 py-5 border-b border-slate-800 flex items-center gap-3">
          <Logo size={40} />
          <Link to="/" className="block flex-1 min-w-0">
            <div className="text-sm font-bold tracking-tight truncate">
              {tenant?.name || 'Posiva Kasir'}
            </div>
            <div className="text-xs text-slate-400 font-mono truncate">
              {tenant?.slug ? `@${tenant.slug}` : 'Toko Management'}
            </div>
          </Link>
        </div>

        <nav className="flex-1 overflow-y-auto py-3">
          {menu.filter((m) => m.roles.includes(user?.role)).map((m) => (
            <NavLink
              key={m.to}
              to={m.to}
              className={({ isActive }) => clsx(
                'flex items-center gap-3 px-5 py-2.5 text-sm transition',
                isActive ? 'bg-brand-700 text-white' : 'text-slate-300 hover:bg-slate-800'
              )}
            >
              <m.icon size={18} />
              {m.label}
            </NavLink>
          ))}
        </nav>

        <div className="p-4 border-t border-slate-800">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-9 h-9 rounded-full bg-brand-600 flex items-center justify-center text-sm font-bold">
              {user?.name?.[0]?.toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium truncate">{user?.name}</div>
              <span className={clsx('badge', roleBadge)}>{user?.role}</span>
            </div>
          </div>
          <div className="flex gap-2">
            <Link
              to="/change-password"
              className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs"
              title="Ganti password"
            >
              <KeyRound size={14} /> Password
            </Link>
            <button
              onClick={handleLogout}
              className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-xs"
            >
              <LogOut size={14} /> Keluar
            </button>
          </div>
        </div>
      </aside>

      <main className="flex-1 overflow-auto">
        {banner && (
          <div className={clsx('px-4 py-2 text-sm flex items-center gap-2 border-b', bannerClass)}>
            <banner.icon size={16} />
            <span className="flex-1">{banner.text}</span>
            {banner.cta && user?.role === 'admin' && (
              <Link
                to={banner.cta.to}
                className={clsx(
                  'px-3 py-1 rounded-md text-xs font-semibold transition',
                  banner.tone === 'red'
                    ? 'bg-red-600 text-white hover:bg-red-700'
                    : 'bg-amber-600 text-white hover:bg-amber-700'
                )}
              >
                {banner.cta.label}
              </Link>
            )}
          </div>
        )}
        <Outlet />
      </main>
    </div>
  );
}
