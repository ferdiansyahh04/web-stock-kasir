import { Routes, Route, Navigate } from 'react-router-dom';
import Login from './pages/Login.jsx';
import Signup from './pages/Signup.jsx';
import Suspended from './pages/Suspended.jsx';
import ChangePassword from './pages/ChangePassword.jsx';
import Layout from './components/Layout.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Products from './pages/Products.jsx';
import Categories from './pages/Categories.jsx';
import Stock from './pages/Stock.jsx';
import Pos from './pages/Pos.jsx';
import Transactions from './pages/Transactions.jsx';
import Suppliers from './pages/Suppliers.jsx';
import PurchaseOrders from './pages/PurchaseOrders.jsx';
import Users from './pages/Users.jsx';
import Activities from './pages/Activities.jsx';
import Reports from './pages/Reports.jsx';
import CashFlow from './pages/CashFlow.jsx';
import Customers from './pages/Customers.jsx';
import Settings from './pages/Settings.jsx';
import Billing from './pages/Billing.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Signup />} />
      <Route path="/suspended" element={<Suspended />} />

      {/* Path-based tenant fallback: /t/<slug>/* - sama dengan / tapi biarkan url-nya menyimpan konteks.
          Slug dari URL ditangkap oleh lib/tenant.js di halaman Login. */}
      <Route path="/t/:slug" element={<Navigate to="/login" replace />} />

      <Route element={<ProtectedRoute><Layout /></ProtectedRoute>}>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/change-password" element={<ChangePassword />} />

        <Route path="/pos" element={
          <ProtectedRoute roles={['admin', 'kasir']}><Pos /></ProtectedRoute>
        } />
        <Route path="/transactions" element={
          <ProtectedRoute roles={['admin', 'kasir']}><Transactions /></ProtectedRoute>
        } />

        <Route path="/products" element={
          <ProtectedRoute roles={['admin', 'kasir', 'gudang']}><Products /></ProtectedRoute>
        } />
        <Route path="/categories" element={
          <ProtectedRoute roles={['admin']}><Categories /></ProtectedRoute>
        } />
        <Route path="/stock" element={
          <ProtectedRoute roles={['admin', 'gudang']}><Stock /></ProtectedRoute>
        } />
        <Route path="/suppliers" element={
          <ProtectedRoute roles={['admin', 'gudang']}><Suppliers /></ProtectedRoute>
        } />
        <Route path="/purchases" element={
          <ProtectedRoute roles={['admin', 'gudang']}><PurchaseOrders /></ProtectedRoute>
        } />

        <Route path="/users" element={
          <ProtectedRoute roles={['admin']}><Users /></ProtectedRoute>
        } />
        <Route path="/activities" element={
          <ProtectedRoute roles={['admin']}><Activities /></ProtectedRoute>
        } />
        <Route path="/reports" element={
          <ProtectedRoute roles={['admin']}><Reports /></ProtectedRoute>
        } />
        <Route path="/cashflow" element={
          <ProtectedRoute roles={['admin', 'kasir']}><CashFlow /></ProtectedRoute>
        } />
        <Route path="/customers" element={
          <ProtectedRoute roles={['admin', 'kasir']}><Customers /></ProtectedRoute>
        } />
        <Route path="/settings" element={
          <ProtectedRoute roles={['admin']}><Settings /></ProtectedRoute>
        } />
        <Route path="/billing" element={
          <ProtectedRoute roles={['admin']}><Billing /></ProtectedRoute>
        } />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
