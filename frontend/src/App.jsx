import { Suspense, lazy } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';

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

function L(Component) {
  return <Suspense fallback={<PageFallback />}><Component /></Suspense>;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Signup />} />
      <Route path="/suspended" element={<Suspended />} />
      <Route path="/t/:slug" element={<Navigate to="/login" replace />} />

      <Route element={<ProtectedRoute><Layout /></ProtectedRoute>}>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={L(Dashboard)} />
        <Route path="/change-password" element={L(ChangePassword)} />

        <Route path="/pos" element={
          <ProtectedRoute roles={['admin', 'kasir']}>{L(Pos)}</ProtectedRoute>
        } />
        <Route path="/transactions" element={
          <ProtectedRoute roles={['admin', 'kasir']}>{L(Transactions)}</ProtectedRoute>
        } />

        <Route path="/products" element={
          <ProtectedRoute roles={['admin', 'kasir', 'gudang']}>{L(Products)}</ProtectedRoute>
        } />
        <Route path="/categories" element={
          <ProtectedRoute roles={['admin']}>{L(Categories)}</ProtectedRoute>
        } />
        <Route path="/stock" element={
          <ProtectedRoute roles={['admin', 'gudang']}>{L(Stock)}</ProtectedRoute>
        } />
        <Route path="/suppliers" element={
          <ProtectedRoute roles={['admin', 'gudang']}>{L(Suppliers)}</ProtectedRoute>
        } />
        <Route path="/purchases" element={
          <ProtectedRoute roles={['admin', 'gudang']}>{L(PurchaseOrders)}</ProtectedRoute>
        } />

        <Route path="/users" element={
          <ProtectedRoute roles={['admin']}>{L(Users)}</ProtectedRoute>
        } />
        <Route path="/activities" element={
          <ProtectedRoute roles={['admin']}>{L(Activities)}</ProtectedRoute>
        } />
        <Route path="/reports" element={
          <ProtectedRoute roles={['admin']}>{L(Reports)}</ProtectedRoute>
        } />
        <Route path="/cashflow" element={
          <ProtectedRoute roles={['admin', 'kasir']}>{L(CashFlow)}</ProtectedRoute>
        } />
        <Route path="/customers" element={
          <ProtectedRoute roles={['admin', 'kasir']}>{L(Customers)}</ProtectedRoute>
        } />
        <Route path="/settings" element={
          <ProtectedRoute roles={['admin']}>{L(Settings)}</ProtectedRoute>
        } />
        <Route path="/billing" element={
          <ProtectedRoute roles={['admin']}>{L(Billing)}</ProtectedRoute>
        } />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
