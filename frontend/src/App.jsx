import { Suspense, lazy } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';

// Halaman yang kecil & selalu dipakai di boot (login flow) → import langsung.
import Login from './pages/Login.jsx';
import Signup from './pages/Signup.jsx';
import Suspended from './pages/Suspended.jsx';

// Halaman authenticated → lazy. Dashboard & POS sering jadi landing,
// tapi tetap OK di-lazy karena mereka di belakang auth; chunk Login tetap
// ringan supaya first paint cepat.
const Dashboard       = lazy(() => import('./pages/Dashboard.jsx'));
const ChangePassword  = lazy(() => import('./pages/ChangePassword.jsx'));
const Pos             = lazy(() => import('./pages/Pos.jsx'));
const Transactions    = lazy(() => import('./pages/Transactions.jsx'));
const Products        = lazy(() => import('./pages/Products.jsx'));
const Categories      = lazy(() => import('./pages/Categories.jsx'));
const Stock           = lazy(() => import('./pages/Stock.jsx'));
const Suppliers       = lazy(() => import('./pages/Suppliers.jsx'));
const PurchaseOrders  = lazy(() => import('./pages/PurchaseOrders.jsx'));
const Users           = lazy(() => import('./pages/Users.jsx'));
const Activities      = lazy(() => import('./pages/Activities.jsx'));
const Reports         = lazy(() => import('./pages/Reports.jsx'));
const CashFlow        = lazy(() => import('./pages/CashFlow.jsx'));
const Customers       = lazy(() => import('./pages/Customers.jsx'));
const Settings        = lazy(() => import('./pages/Settings.jsx'));
const Billing         = lazy(() => import('./pages/Billing.jsx'));

function PageFallback() {
  return (
    <div className="p-10 text-center text-sm text-ink-muted animate-pulse">
      Memuat halaman...
    </div>
  );
}

// F9: Helper untuk wrap route element dengan Suspense + ErrorBoundary.
// Boundary di-scope per-route supaya crash di Reports tidak blank seluruh app —
// sidebar & layout tetap bisa di-pakai untuk navigasi.
function L(Component, name) {
  return (
    <ErrorBoundary name={name || Component.displayName || Component.name}>
      <Suspense fallback={<PageFallback />}>
        <Component />
      </Suspense>
    </ErrorBoundary>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<ErrorBoundary name="Login"><Login /></ErrorBoundary>} />
      <Route path="/signup" element={<ErrorBoundary name="Signup"><Signup /></ErrorBoundary>} />
      <Route path="/suspended" element={<ErrorBoundary name="Suspended"><Suspended /></ErrorBoundary>} />
      <Route path="/t/:slug" element={<Navigate to="/login" replace />} />

      <Route element={<ProtectedRoute><Layout /></ProtectedRoute>}>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={L(Dashboard, 'Dashboard')} />
        <Route path="/change-password" element={L(ChangePassword, 'Ganti Password')} />

        <Route path="/pos" element={
          <ProtectedRoute roles={['admin', 'kasir']}>{L(Pos, 'POS')}</ProtectedRoute>
        } />
        <Route path="/transactions" element={
          <ProtectedRoute roles={['admin', 'kasir']}>{L(Transactions, 'Transaksi')}</ProtectedRoute>
        } />

        <Route path="/products" element={
          <ProtectedRoute roles={['admin', 'kasir', 'gudang']}>{L(Products, 'Produk')}</ProtectedRoute>
        } />
        <Route path="/categories" element={
          <ProtectedRoute roles={['admin']}>{L(Categories, 'Kategori')}</ProtectedRoute>
        } />
        <Route path="/stock" element={
          <ProtectedRoute roles={['admin', 'gudang']}>{L(Stock, 'Stok')}</ProtectedRoute>
        } />
        <Route path="/suppliers" element={
          <ProtectedRoute roles={['admin', 'gudang']}>{L(Suppliers, 'Supplier')}</ProtectedRoute>
        } />
        <Route path="/purchases" element={
          <ProtectedRoute roles={['admin', 'gudang']}>{L(PurchaseOrders, 'Pembelian')}</ProtectedRoute>
        } />

        <Route path="/users" element={
          <ProtectedRoute roles={['admin']}>{L(Users, 'User')}</ProtectedRoute>
        } />
        <Route path="/activities" element={
          <ProtectedRoute roles={['admin']}>{L(Activities, 'Aktivitas')}</ProtectedRoute>
        } />
        <Route path="/reports" element={
          <ProtectedRoute roles={['admin']}>{L(Reports, 'Laporan')}</ProtectedRoute>
        } />
        <Route path="/cashflow" element={
          <ProtectedRoute roles={['admin', 'kasir']}>{L(CashFlow, 'Kas')}</ProtectedRoute>
        } />
        <Route path="/customers" element={
          <ProtectedRoute roles={['admin', 'kasir']}>{L(Customers, 'Pelanggan')}</ProtectedRoute>
        } />
        <Route path="/settings" element={
          <ProtectedRoute roles={['admin']}>{L(Settings, 'Pengaturan')}</ProtectedRoute>
        } />
        <Route path="/billing" element={
          <ProtectedRoute roles={['admin']}>{L(Billing, 'Langganan')}</ProtectedRoute>
        } />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
