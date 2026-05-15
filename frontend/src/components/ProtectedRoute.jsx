import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../store/auth';

// SEC6: tunggu bootstrap auth selesai sebelum decide redirect.
// Kalau bootstrap masih berjalan, render skeleton — jangan langsung kick ke
// /login (akan flash login screen tiap reload).
function BootstrapSkeleton() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-surface-muted">
      <div className="flex items-center gap-3 text-ink-muted">
        <span className="w-2 h-2 rounded-full bg-brand-500 animate-pulse" />
        <span className="w-2 h-2 rounded-full bg-brand-500 animate-pulse [animation-delay:120ms]" />
        <span className="w-2 h-2 rounded-full bg-brand-500 animate-pulse [animation-delay:240ms]" />
        <span className="text-sm">Memuat session...</span>
      </div>
    </div>
  );
}

export default function ProtectedRoute({ children, roles }) {
  const { token, user, isBootstrapping } = useAuth();
  const location = useLocation();

  if (isBootstrapping) return <BootstrapSkeleton />;

  if (!token || !user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }
  if (roles && !roles.includes(user.role)) {
    return (
      <div className="p-8 text-center">
        <h1 className="text-xl font-semibold text-red-600">Akses ditolak</h1>
        <p className="text-slate-500 mt-2">Role <b>{user.role}</b> tidak punya akses ke halaman ini.</p>
      </div>
    );
  }
  return children;
}
