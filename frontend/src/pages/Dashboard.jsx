import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { Package, ShoppingCart, AlertTriangle, DollarSign, TrendingUp, Sparkles } from 'lucide-react';
import api from '../lib/api';
import { useAuth } from '../store/auth';
import { formatRp } from '../lib/format';
import PageHeader from '../components/PageHeader';
import QuotaBar from '../components/QuotaBar';

export default function Dashboard() {
  const user = useAuth((s) => s.user);
  const tenant = useAuth((s) => s.tenant);
  const [summary, setSummary] = useState(null);
  const [daily, setDaily] = useState([]);

  useEffect(() => {
    if (user?.role === 'admin') {
      api.get('/reports/summary').then((r) => setSummary(r.data)).catch(() => {});
      api.get('/reports/sales-daily?days=14').then((r) => setDaily(r.data)).catch(() => {});
    }
  }, [user]);

  if (user?.role !== 'admin') {
    return (
      <div>
        <PageHeader title={`Halo, ${user?.name}`} subtitle={`Role: ${user?.role}`} />
        <div className="p-8 grid md:grid-cols-2 gap-4">
          {user?.role === 'kasir' && (
            <>
              <QuickCard to="/pos" icon={ShoppingCart} color="bg-amber-500" title="Mulai Transaksi" desc="Buka layar kasir POS" />
              <QuickCard to="/transactions" icon={Package} color="bg-blue-500" title="Riwayat Transaksi" desc="Lihat penjualan kamu" />
            </>
          )}
          {user?.role === 'gudang' && (
            <>
              <QuickCard to="/stock" icon={Package} color="bg-emerald-500" title="Input Stok" desc="Stok masuk/keluar manual" />
              <QuickCard to="/purchases" icon={TrendingUp} color="bg-indigo-500" title="Pembelian" desc="Kelola purchase order" />
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader title="Dashboard" subtitle="Ringkasan operasional hari ini" />
      <div className="p-8 space-y-6">
        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard icon={DollarSign} color="bg-emerald-500" label="Penjualan Hari Ini"
            value={formatRp(summary?.todaySales)} />
          <StatCard icon={TrendingUp} color="bg-blue-500" label="Laba Kotor Hari Ini"
            value={formatRp(summary?.todayProfit)} />
          <StatCard icon={ShoppingCart} color="bg-amber-500" label="Transaksi Hari Ini"
            value={summary?.todayTransactionCount ?? 0} />
          <StatCard icon={AlertTriangle} color="bg-red-500" label="Stok Rendah"
            value={`${summary?.lowStock ?? 0} produk`} />
        </div>

        <div className="card p-6">
          <h2 className="font-semibold text-slate-800 mb-4">Penjualan 14 Hari Terakhir</h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={daily}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} tickFormatter={(v) => new Intl.NumberFormat('id-ID', { notation: 'compact' }).format(v)} />
                <Tooltip formatter={(v) => formatRp(v)} />
                <Line type="monotone" dataKey="total" stroke="#0d9488" strokeWidth={2} name="Penjualan" />
                <Line type="monotone" dataKey="profit" stroke="#f59e0b" strokeWidth={2} name="Laba" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="grid md:grid-cols-3 gap-4">
          <div className="card p-6">
            <div className="text-sm text-slate-500">Total Produk Aktif</div>
            <div className="text-3xl font-bold mt-1">{summary?.totalProducts ?? '-'}</div>
            <Link to="/products" className="text-xs text-brand-700 mt-2 inline-block">Kelola produk →</Link>
          </div>
          <div className="card p-6">
            <div className="text-sm text-slate-500">Produk Habis Stok</div>
            <div className="text-3xl font-bold mt-1 text-red-600">{summary?.outOfStock ?? '-'}</div>
            <Link to="/stock" className="text-xs text-brand-700 mt-2 inline-block">Cek stok →</Link>
          </div>
          <div className="card p-6">
            <div className="text-sm text-slate-500">Karyawan Aktif</div>
            <div className="text-3xl font-bold mt-1">{summary?.totalUsers ?? '-'}</div>
            <Link to="/users" className="text-xs text-brand-700 mt-2 inline-block">Kelola karyawan →</Link>
          </div>
        </div>

        <QuotaWidget tenant={tenant} />
      </div>
    </div>
  );
}

/**
 * Widget kuota — hanya tampil kalau plan punya limit (FREE/TRIAL habis).
 * PRO unlimited → widget hidden.
 */
function QuotaWidget({ tenant }) {
  if (!tenant?.limits) return null;
  const hasAnyLimit = tenant.limits.maxProducts != null
    || tenant.limits.maxUsers != null
    || tenant.limits.maxMonthlyTransactions != null;
  if (!hasAnyLimit) return null;

  return (
    <div className="card p-6">
      <div className="flex items-start justify-between gap-4 mb-4">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles size={16} className="text-amber-500" />
            <h2 className="font-semibold text-slate-800">Kuota Paket {tenant.plan}</h2>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Upgrade ke PRO untuk produk, user, dan transaksi tanpa batas.
          </p>
        </div>
        <Link to="/billing" className="btn-primary text-xs whitespace-nowrap">Lihat Paket</Link>
      </div>
      <div className="grid md:grid-cols-3 gap-6">
        <QuotaBar tenant={tenant} resource="product" label="Produk aktif" />
        <QuotaBar tenant={tenant} resource="user" label="User aktif" />
        <QuotaBar tenant={tenant} resource="transaction" label="Transaksi bulan ini" />
      </div>
    </div>
  );
}

function StatCard({ icon: Icon, color, label, value }) {
  return (
    <div className="card p-5 flex items-center gap-4">
      <div className={`w-12 h-12 rounded-xl ${color} text-white flex items-center justify-center`}>
        <Icon size={22} />
      </div>
      <div>
        <div className="text-sm text-slate-500">{label}</div>
        <div className="text-xl font-bold text-slate-800">{value}</div>
      </div>
    </div>
  );
}

function QuickCard({ to, icon: Icon, color, title, desc }) {
  return (
    <Link to={to} className="card p-6 hover:shadow-md transition flex items-center gap-4">
      <div className={`w-14 h-14 rounded-xl ${color} text-white flex items-center justify-center`}>
        <Icon size={26} />
      </div>
      <div>
        <div className="font-semibold text-slate-800">{title}</div>
        <div className="text-sm text-slate-500">{desc}</div>
      </div>
    </Link>
  );
}
