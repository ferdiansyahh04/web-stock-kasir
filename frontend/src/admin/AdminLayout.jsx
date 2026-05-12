import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { LayoutDashboard, Users, Activity, LogOut, KeyRound } from 'lucide-react';
import clsx from 'clsx';
import { usePlatformAuth } from '../store/platformAuth';
import Logo from '../components/Logo';

const menu = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, exact: true },
  { to: '/tenants', label: 'Tenants', icon: Users },
  { to: '/actions', label: 'Audit Log', icon: Activity },
];

export default function AdminLayout() {
  const { admin, logout } = usePlatformAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen flex bg-slate-100">
      <aside className="w-60 bg-slate-900 text-slate-100 flex flex-col">
        <div className="px-5 py-5 border-b border-slate-800 flex items-center gap-3">
          <Logo size={40} />
          <div className="flex-1 min-w-0">
            <div className="font-bold tracking-tight truncate">Posiva Platform</div>
            <div className="text-xs text-slate-400">Super-admin</div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto py-3">
          {menu.map((m) => (
            <NavLink
              key={m.to}
              to={m.to}
              end={m.exact}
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
          <div className="text-sm font-medium truncate">{admin?.name}</div>
          <div className="text-xs text-slate-400 mb-3">@{admin?.username} · {admin?.role}</div>
          <div className="flex gap-2">
            <Link to="/change-password"
              className="flex-1 flex items-center justify-center gap-1 px-2 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs"
              title="Ganti password">
              <KeyRound size={14} /> Password
            </Link>
            <button onClick={handleLogout}
              className="flex-1 flex items-center justify-center gap-1 px-2 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-xs">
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
