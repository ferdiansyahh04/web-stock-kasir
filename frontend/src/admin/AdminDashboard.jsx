import { useEffect, useState } from 'react';
import { Users, Package, Receipt, TrendingUp, Store } from 'lucide-react';
import platformApi from '../lib/platformApi';

export default function AdminDashboard() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    platformApi.get('/platform/stats')
      .then((r) => setStats(r.data))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="p-8 text-slate-500">Loading...</div>;
  if (!stats) return <div className="p-8 text-red-500">Gagal memuat data</div>;

  const stat = (icon, label, value, accent) => (
    <div className="card p-5">
      <div className={`inline-flex items-center justify-center w-10 h-10 rounded-lg ${accent} mb-3`}>
        {icon}
      </div>
      <div className="text-xs text-slate-500 uppercase tracking-wider">{label}</div>
      <div className="text-2xl font-bold mt-0.5">{value.toLocaleString('id-ID')}</div>
    </div>
  );

  return (
    <div>
      <div className="px-8 py-6 bg-white border-b border-slate-200">
        <h1 className="text-2xl font-bold text-slate-800">Platform Dashboard</h1>
        <p className="text-sm text-slate-500">Ringkasan semua tenant di Posiva</p>
      </div>

      <div className="p-8 space-y-6">
        <h2 className="font-semibold text-slate-700 text-sm uppercase tracking-wider">Tenants</h2>
        <div className="grid md:grid-cols-4 gap-4">
          {stat(<Store className="text-blue-700" size={20} />, 'Total Tenant', stats.tenants.total, 'bg-blue-100')}
          {stat(<Store className="text-emerald-700" size={20} />, 'Active', stats.tenants.active, 'bg-emerald-100')}
          {stat(<Store className="text-amber-700" size={20} />, 'Trial', stats.tenants.trial, 'bg-amber-100')}
          {stat(<Store className="text-red-700" size={20} />, 'Suspended', stats.tenants.suspended, 'bg-red-100')}
        </div>

        <div className="grid md:grid-cols-2 gap-4">
          {stat(<TrendingUp className="text-violet-700" size={20} />, 'Signup 30 hari terakhir', stats.tenants.newLast30d, 'bg-violet-100')}
        </div>

        <h2 className="font-semibold text-slate-700 text-sm uppercase tracking-wider mt-6">Platform Usage</h2>
        <div className="grid md:grid-cols-3 gap-4">
          {stat(<Users className="text-slate-700" size={20} />, 'Total User', stats.usage.totalUsers, 'bg-slate-200')}
          {stat(<Package className="text-slate-700" size={20} />, 'Total Produk', stats.usage.totalProducts, 'bg-slate-200')}
          {stat(<Receipt className="text-slate-700" size={20} />, 'Total Transaksi', stats.usage.totalTransactions, 'bg-slate-200')}
        </div>
      </div>
    </div>
  );
}
