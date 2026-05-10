import { Routes, Route, Navigate } from 'react-router-dom';
import { usePlatformAuth } from '../store/platformAuth';
import AdminLogin from './AdminLogin';
import AdminLayout from './AdminLayout';
import AdminDashboard from './AdminDashboard';
import AdminTenants from './AdminTenants';
import AdminTenantDetail from './AdminTenantDetail';
import AdminActions from './AdminActions';
import AdminChangePassword from './AdminChangePassword';

function AdminProtected({ children }) {
  const { token, admin } = usePlatformAuth();
  if (!token || !admin) return <Navigate to="/login" replace />;
  return children;
}

export default function AdminApp() {
  return (
    <Routes>
      <Route path="/login" element={<AdminLogin />} />
      <Route element={<AdminProtected><AdminLayout /></AdminProtected>}>
        <Route path="/" element={<AdminDashboard />} />
        <Route path="/tenants" element={<AdminTenants />} />
        <Route path="/tenants/:id" element={<AdminTenantDetail />} />
        <Route path="/actions" element={<AdminActions />} />
        <Route path="/change-password" element={<AdminChangePassword />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
