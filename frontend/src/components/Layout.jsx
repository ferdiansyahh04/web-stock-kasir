import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import api from '../lib/api';
import { useAuth } from '../store/auth';
import { logout as doLogout } from '../lib/logout';
import { useTheme } from '../store/theme';
import {
  LayoutDashboard, ShoppingCart, Package, Layers, Boxes, Truck, FileText,
  Users as UsersIcon, Activity, BarChart3, LogOut, KeyRound, Tag, AlertTriangle, Sparkles,
  Settings as SettingsIcon, Wallet, UserCircle, CreditCard, Sun, Moon, Menu, X,
  ChevronRight, Search,
} from 'lucide-react';
import clsx from 'clsx';
import Logo from './Logo';

// Sidebar dikelompokkan dalam section supaya sidebar panjang terasa terorganisir.
const sections = [
  {
    label: 'Utama',
    items: [
      { to: '/dashboard',    label: 'Dashboard',  icon: LayoutDashboard, roles: ['admin', 'kasir', 'gudang'] },
      { to: '/pos',          label: 'Kasir (POS)', icon: ShoppingCart,   roles: ['admin', 'kasir'] },
      { to: '/transactions', label: 'Transaksi',   icon: FileText,       roles: ['admin', 'kasir'] },
      { to: '/cashflow',     label: 'Kas Operasional', icon: Wallet,     roles: ['admin', 'kasir'] },
      { to: '/customers',    label: 'Pelanggan',   icon: UserCircle,     roles: ['admin', 'kasir'] },
    ],
  },
  {
    label: 'Inventori',
    items: [
      { to: '/products',   label: 'Produk',       icon: Package, roles: ['admin', 'kasir', 'gudang'] },
      { to: '/categories', label: 'Kategori',     icon: Tag,     roles: ['admin'] },
      { to: '/stock',      label: 'Stok / Mutasi',icon: Boxes,   roles: ['admin', 'gudang'] },
      { to: '/suppliers',  label: 'Supplier',     icon: Truck,   roles: ['admin', 'gudang'] },
      { to: '/purchases',  label: 'Pembelian',    icon: Layers,  roles: ['admin', 'gudang'] },
    ],
  },
  {
    label: 'Manajemen',
    items: [
      { to: '/reports',    label: 'Laporan',    icon: BarChart3,    roles: ['admin'] },
      { to: '/users',      label: 'Karyawan',   icon: UsersIcon,    roles: ['admin'] },
      { to: '/activities', label: 'Aktivitas',  icon: Activity,     roles: ['admin'] },
      { to: '/billing',    label: 'Langganan',  icon: CreditCard,   roles: ['admin'] },
      { to: '/settings',   label: 'Pengaturan', icon: SettingsIcon, roles: ['admin'] },
    ],
  },
];

// Peta path → label untuk breadcrumb top bar.
const titleMap = Object.fromEntries(
  sections.flatMap((s) => s.items).map((i) => [i.to, i.label])
);
titleMap['/change-password'] = 'Ganti Password';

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
  if (tenant.plan === 'FREE' && tenant.status === 'ACTIVE') {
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
  const { user, tenant, setTenant } = useAuth();
  const { theme, toggle } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  // Refresh tenant info (limits + usage) tiap mount & tiap 2 menit.
  useEffect(() => {
    const refresh = () => { api.get('/tenant').then((r) => setTenant(r.data)).catch(() => {}); };
    refresh();
    const t = setInterval(refresh, 2 * 60 * 1000);
    return () => clearInterval(t);
  }, [setTenant]);

  // Tutup mobile drawer saat pindah halaman.
  useEffect(() => { setMobileOpen(false); }, [location.pathname]);

  const handleLogout = async () => {
    await doLogout();
    navigate('/login');
  };

  const banner = getTrialBanner(tenant);
  const bannerClass = {
    red:   'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30',
    amber: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30',
  }[banner?.tone];

  const roleBadge = {
    admin:  'bg-brand-500/15 text-brand-700 dark:text-brand-300',
    kasir:  'bg-amber-500/15 text-amber-700 dark:text-amber-300',
    gudang: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  }[user?.role] || 'bg-surface-muted text-ink-muted';

  const currentTitle = titleMap[location.pathname] || 'Posiva';

  return (
    <div className="min-h-screen flex bg-surface-muted text-ink">
      {/* ==================== Sidebar ==================== */}
      <aside
        className={clsx(
          'fixed lg:static inset-y-0 left-0 z-40',
          'w-72 flex flex-col',
          'bg-slate-950 text-slate-100',
          'border-r border-white/5',
          'transition-transform duration-300 ease-out',
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        )}
      >
        {/* Glow dekoratif di background sidebar */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -top-24 -left-12 w-64 h-64 bg-brand-600/30 rounded-full blur-3xl" />
          <div className="absolute bottom-32 -right-16 w-72 h-72 bg-cyan-500/10 rounded-full blur-3xl" />
        </div>

        <div className="relative flex flex-col flex-1 min-h-0">
          {/* Brand header */}
          <div className="px-5 py-5 flex items-center gap-3 border-b border-white/5">
            <div className="relative">
              <div className="absolute inset-0 bg-brand-500/30 blur-lg rounded-xl" />
              <div className="relative w-11 h-11 rounded-xl bg-gradient-to-br from-brand-400 to-brand-700 flex items-center justify-center shadow-glow">
                <Logo size={32} />
              </div>
            </div>
            <Link to="/" className="block flex-1 min-w-0">
              <div className="text-sm font-bold tracking-tight truncate">
                {tenant?.name || 'Posiva Kasir'}
              </div>
              <div className="text-[11px] text-slate-400 font-mono truncate">
                {tenant?.slug ? `@${tenant.slug}` : 'Smart POS'}
              </div>
            </Link>
            <button
              onClick={() => setMobileOpen(false)}
              className="lg:hidden p-2 rounded-lg hover:bg-white/10"
              aria-label="Tutup menu"
            >
              <X size={18} />
            </button>
          </div>

          {/* Plan pill */}
          {tenant?.plan && (
            <div className="px-5 py-3">
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white/5 border border-white/5">
                <div className="flex items-center gap-2 min-w-0">
                  <Sparkles size={14} className="text-amber-400 shrink-0" />
                  <span className="text-xs text-slate-300 truncate">Paket aktif</span>
                </div>
                <span className={clsx(
                  'text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded',
                  tenant.plan === 'PRO' && 'bg-gradient-to-r from-amber-400 to-amber-600 text-slate-900',
                  tenant.plan === 'TRIAL' && 'bg-cyan-400/20 text-cyan-300 border border-cyan-400/30',
                  tenant.plan === 'FREE' && 'bg-white/10 text-slate-300 border border-white/10',
                )}>
                  {tenant.plan}
                </span>
              </div>
            </div>
          )}

          {/* Nav */}
          <nav className="flex-1 overflow-y-auto px-3 pb-3 space-y-5">
            {sections.map((section) => {
              const items = section.items.filter((i) => i.roles.includes(user?.role));
              if (items.length === 0) return null;
              return (
                <div key={section.label}>
                  <div className="px-3 mb-1.5 text-[10px] font-semibold tracking-[0.14em] uppercase text-slate-500">
                    {section.label}
                  </div>
                  <div className="space-y-0.5">
                    {items.map((m) => (
                      <NavLink
                        key={m.to}
                        to={m.to}
                        className={({ isActive }) => clsx('nav-link', isActive && 'is-active')}
                      >
                        <m.icon size={17} className="shrink-0 opacity-90" />
                        <span className="flex-1 truncate">{m.label}</span>
                      </NavLink>
                    ))}
                  </div>
                </div>
              );
            })}
          </nav>

          {/* User card */}
          <div className="p-3 border-t border-white/5">
            <div className="flex items-center gap-3 px-3 py-2.5 rounded-xl bg-white/5 border border-white/5">
              <div className="relative">
                <div className="w-9 h-9 rounded-full bg-gradient-to-br from-brand-400 to-brand-700 flex items-center justify-center text-sm font-bold text-white shadow-glow">
                  {user?.name?.[0]?.toUpperCase() || '?'}
                </div>
                <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-400 border-2 border-slate-950" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium truncate">{user?.name}</div>
                <div className={clsx('inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded uppercase font-semibold tracking-wide', roleBadge)}>
                  {user?.role}
                </div>
              </div>
            </div>
            <div className="flex gap-2 mt-2">
              <Link
                to="/change-password"
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-slate-300 hover:text-white transition"
              >
                <KeyRound size={12} /> Password
              </Link>
              <button
                onClick={handleLogout}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 hover:text-rose-200 text-xs transition"
              >
                <LogOut size={12} /> Keluar
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-30 lg:hidden animate-fade-in"
        />
      )}

      {/* ==================== Main area ==================== */}
      <main className="flex-1 min-w-0 flex flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-20 backdrop-blur-xl bg-surface/80 border-b border-line">
          <div className="flex items-center gap-3 px-4 lg:px-6 h-14">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg hover:bg-surface-muted text-ink-muted"
              aria-label="Buka menu"
            >
              <Menu size={20} />
            </button>

            {/* Breadcrumb */}
            <nav className="flex items-center gap-1.5 text-sm min-w-0">
              <Link to="/dashboard" className="text-ink-faint hover:text-ink transition hidden sm:inline">
                Posiva
              </Link>
              <ChevronRight size={14} className="text-ink-faint hidden sm:block" />
              <span className="font-semibold text-ink truncate">{currentTitle}</span>
            </nav>

            <div className="flex-1" />

            {/* Quick actions */}
            <Link
              to="/pos"
              className="hidden md:inline-flex items-center gap-2 btn btn-primary btn-sm shadow-soft"
            >
              <ShoppingCart size={14} />
              Buka Kasir
              <span className="kbd ml-1 bg-white/20 text-white border-white/20">P</span>
            </Link>

            {/* Mobile only: tombol pintas POS yang compact */}
            <Link
              to="/pos"
              className="md:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg bg-gradient-to-b from-brand-500 to-brand-700 text-white shadow-soft"
              aria-label="Buka Kasir"
              title="Buka Kasir"
            >
              <ShoppingCart size={16} />
            </Link>

            <button
              onClick={toggle}
              className="p-2 rounded-lg hover:bg-surface-muted text-ink-muted hover:text-ink transition"
              aria-label="Ganti tema"
              title={theme === 'dark' ? 'Mode terang' : 'Mode gelap'}
            >
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          </div>

          {banner && (
            <div className={clsx('px-4 lg:px-6 py-2 text-sm flex items-center gap-2 border-t', bannerClass)}>
              <banner.icon size={16} className="shrink-0" />
              <span className="flex-1">{banner.text}</span>
              {banner.cta && user?.role === 'admin' && (
                <Link
                  to={banner.cta.to}
                  className={clsx(
                    'px-3 py-1 rounded-md text-xs font-semibold transition shrink-0',
                    banner.tone === 'red'
                      ? 'bg-rose-600 text-white hover:bg-rose-700'
                      : 'bg-amber-600 text-white hover:bg-amber-700'
                  )}
                >
                  {banner.cta.label}
                </Link>
              )}
            </div>
          )}
        </header>

        <div className="flex-1 min-w-0 overflow-auto">
          <Outlet />
        </div>
      </main>
    </div>
  );
}

// Keyboard shortcut: tekan "P" di luar input untuk buka POS.
// Guard: hanya aktif di halaman authenticated (ada token) dan di luar auth page.
if (typeof window !== 'undefined' && !window.__posivaShortcut) {
  window.__posivaShortcut = true;
  window.addEventListener('keydown', (e) => {
    const tag = (e.target?.tagName || '').toLowerCase();
    if (['input', 'textarea', 'select'].includes(tag) || e.target?.isContentEditable) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key?.toLowerCase() !== 'p') return;
    const path = window.location.pathname;
    // Skip kalau di halaman publik atau POS-nya sendiri.
    if (['/login', '/signup', '/suspended', '/pos'].includes(path)) return;
    // Cek token dari localStorage supaya tidak trigger sebelum login (zustand persist).
    try {
      const raw = localStorage.getItem('auth-storage');
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed?.state?.token) return;
    } catch { return; }
    window.location.href = '/pos';
  });
}
