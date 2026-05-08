import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../store/auth';

export default function ProtectedRoute({ children, roles }) {
  const { token, user } = useAuth();
  const location = useLocation();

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
