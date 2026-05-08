import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../store/auth';
import {
  LayoutDashboard, ShoppingCart, Package, Layers, Boxes, Truck, FileText,
  Users as UsersIcon, Activity, BarChart3, LogOut, KeyRound, Tag
} from 'lucide-react';
import clsx from 'clsx';

const menu = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['admin', 'kasir', 'gudang'] },
  { to: '/pos', label: 'Kasir (POS)', icon: ShoppingCart, roles: ['admin', 'kasir'] },
  { to: '/transactions', label: 'Transaksi', icon: FileText, roles: ['admin', 'kasir'] },
  { to: '/products', label: 'Produk', icon: Package, roles: ['admin', 'kasir', 'gudang'] },
  { to: '/categories', label: 'Kategori', icon: Tag, roles: ['admin'] },
  { to: '/stock', label: 'Stok / Mutasi', icon: Boxes, roles: ['admin', 'gudang'] },
  { to: '/suppliers', label: 'Supplier', icon: Truck, roles: ['admin', 'gudang'] },
  { to: '/purchases', label: 'Pembelian', icon: Layers, roles: ['admin', 'gudang'] },
  { to: '/reports', label: 'Laporan', icon: BarChart3, roles: ['admin'] },
  { to: '/users', label: 'Karyawan', icon: UsersIcon, roles: ['admin'] },
  { to: '/activities', label: 'Aktivitas', icon: Activity, roles: ['admin'] },
];

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const roleBadge = {
    admin: 'bg-blue-100 text-blue-700',
    kasir: 'bg-amber-100 text-amber-700',
    gudang: 'bg-emerald-100 text-emerald-700',
  }[user?.role] || 'bg-slate-100 text-slate-700';

  return (
    <div className="min-h-screen flex">
      <aside className="w-64 bg-slate-900 text-slate-100 flex flex-col">
        <div className="px-5 py-5 border-b border-slate-800">
          <Link to="/" className="text-lg font-bold tracking-tight">Stok & Kasir</Link>
          <div className="text-xs text-slate-400 mt-0.5">Toko Management</div>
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
        <Outlet />
      </main>
    </div>
  );
}
