import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AreaChart, Area, LineChart, Line, XAxis, YAxis, Tooltip,
  ResponsiveContainer, CartesianGrid,
} from 'recharts';
import {
  Package, ShoppingCart, AlertTriangle, Wallet, TrendingUp, Sparkles,
  ArrowUpRight, ArrowDownRight, Clock, Boxes, UsersIcon, Receipt,
} from 'lucide-react';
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

  // --- Non-admin: dashboard ringkas action-oriented ---
  if (user?.role !== 'admin') {
    return (
      <div>
        <PageHeader
          title={`Halo, ${user?.name}`}
          subtitle={`Kamu login sebagai ${user?.role}. Mulai dari sini.`}
        />
        <div className="p-4 lg:p-8">
          <div className="grid md:grid-cols-2 gap-4 max-w-3xl">
            {user?.role === 'kasir' && (
              <>
                <QuickCard to="/pos" icon={ShoppingCart}
                  gradient="from-amber-400 to-orange-600"
                  title="Mulai Transaksi" desc="Buka layar kasir POS untuk jualan." />
                <QuickCard to="/transactions" icon={Receipt}
                  gradient="from-brand-400 to-brand-700"
                  title="Riwayat Transaksi" desc="Lihat penjualan hari ini." />
                <QuickCard to="/customers" icon={UsersIcon}
                  gradient="from-pink-400 to-rose-600"
                  title="Pelanggan" desc="Cari / tambah data pelanggan." />
                <QuickCard to="/cashflow" icon={Wallet}
                  gradient="from-emerald-400 to-teal-600"
                  title="Kas Operasional" desc="Catat kas masuk / keluar." />
              </>
            )}
            {user?.role === 'gudang' && (
              <>
                <QuickCard to="/stock" icon={Boxes}
                  gradient="from-emerald-400 to-teal-600"
                  title="Input Stok" desc="Stok masuk/keluar manual." />
                <QuickCard to="/purchases" icon={TrendingUp}
                  gradient="from-indigo-400 to-blue-700"
                  title="Pembelian" desc="Kelola purchase order." />
                <QuickCard to="/products" icon={Package}
                  gradient="from-brand-400 to-brand-700"
                  title="Produk" desc="Lihat semua produk." />
                <QuickCard to="/suppliers" icon={Package}
                  gradient="from-violet-400 to-purple-700"
                  title="Supplier" desc="Kelola data supplier." />
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  // --- Admin: dashboard lengkap ---
  // Hitung delta sederhana: bandingkan hari ini vs rata-rata periode.
  const avgSales = daily.length > 1
    ? Math.round(daily.slice(0, -1).reduce((s, d) => s + d.total, 0) / Math.max(1, daily.length - 1))
    : 0;
  const todaySales = summary?.todaySales ?? 0;
  const salesDelta = avgSales ? Math.round(((todaySales - avgSales) / avgSales) * 100) : 0;

  return (
    <div>
      <PageHeader
        title="Dashboard"
        subtitle="Ringkasan operasional hari ini"
        icon={TrendingUp}
      />

      <div className="p-4 lg:p-8 space-y-6">
        {/* ============== Hero stat cards ============== */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 lg:gap-4">
          <StatCard
            icon={Wallet}
            label="Penjualan Hari Ini"
            value={formatRp(todaySales)}
            delta={salesDelta}
            gradient="from-brand-500 to-brand-700"
            accent="brand"
          />
          <StatCard
            icon={TrendingUp}
            label="Laba Kotor Hari Ini"
            value={formatRp(summary?.todayProfit)}
            gradient="from-blue-500 to-indigo-700"
            accent="blue"
          />
          <StatCard
            icon={Receipt}
            label="Transaksi Hari Ini"
            value={summary?.todayTransactionCount ?? 0}
            gradient="from-amber-500 to-orange-600"
            accent="amber"
          />
          <StatCard
            icon={AlertTriangle}
            label="Stok Rendah"
            value={`${summary?.lowStock ?? 0} produk`}
            gradient="from-rose-500 to-red-700"
            accent="rose"
          />
        </div>

        {/* ============== Main chart ============== */}
        <div className="card p-5 lg:p-6 animate-fade-in-up">
          <div className="flex items-start justify-between mb-5">
            <div>
              <h2 className="font-semibold text-ink tracking-tight">Penjualan 14 Hari Terakhir</h2>
              <p className="text-xs text-ink-muted mt-0.5">Penjualan harian vs laba kotor.</p>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-brand-500" />
                <span className="text-ink-muted">Penjualan</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                <span className="text-ink-muted">Laba</span>
              </span>
            </div>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={daily} margin={{ left: 0, right: 8, top: 4, bottom: 0 }}>
                <defs>
                  <linearGradient id="gSales" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#14b8a6" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#14b8a6" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gProfit" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#f59e0b" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="#f59e0b" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--line))" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: 'rgb(var(--ink-muted))' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 11, fill: 'rgb(var(--ink-muted))' }}
                  axisLine={false} tickLine={false}
                  tickFormatter={(v) => new Intl.NumberFormat('id-ID', { notation: 'compact' }).format(v)}
                />
                <Tooltip
                  formatter={(v) => formatRp(v)}
                  contentStyle={{
                    background: 'rgb(var(--surface))',
                    border: '1px solid rgb(var(--line))',
                    borderRadius: 12,
                    fontSize: 12,
                    boxShadow: '0 8px 24px -8px rgba(15,23,42,0.16)',
                  }}
                  labelStyle={{ color: 'rgb(var(--ink))', fontWeight: 600 }}
                />
                <Area type="monotone" dataKey="total" stroke="#14b8a6" strokeWidth={2.5} fill="url(#gSales)" name="Penjualan" />
                <Area type="monotone" dataKey="profit" stroke="#f59e0b" strokeWidth={2} fill="url(#gProfit)" name="Laba" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* ============== Secondary stats ============== */}
        <div className="grid md:grid-cols-3 gap-4">
          <InfoCard
            label="Produk Aktif"
            value={summary?.totalProducts ?? '-'}
            icon={Package}
            linkTo="/products"
            linkLabel="Kelola produk"
          />
          <InfoCard
            label="Produk Habis Stok"
            value={summary?.outOfStock ?? '-'}
            icon={AlertTriangle}
            tone="danger"
            linkTo="/stock"
            linkLabel="Cek stok"
          />
          <InfoCard
            label="Karyawan Aktif"
            value={summary?.totalUsers ?? '-'}
            icon={UsersIcon}
            linkTo="/users"
            linkLabel="Kelola karyawan"
          />
        </div>

        <QuotaWidget tenant={tenant} />
      </div>
    </div>
  );
}

/* ========== Sub-komponen ========== */

function StatCard({ icon: Icon, label, value, delta, gradient }) {
  const deltaUp = delta > 0;
  const deltaDown = delta < 0;
  return (
    <div className="relative card p-4 lg:p-5 overflow-hidden animate-fade-in-up">
      <div className={`absolute -top-8 -right-8 w-32 h-32 rounded-full bg-gradient-to-br ${gradient} opacity-10 blur-2xl`} />
      <div className="relative flex items-start justify-between">
        <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${gradient} text-white flex items-center justify-center shadow-soft`}>
          <Icon size={18} />
        </div>
        {delta !== undefined && delta !== 0 && (
          <span className={`text-[11px] font-semibold inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded ${
            deltaUp ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
          }`}>
            {deltaUp && <ArrowUpRight size={12} />}
            {deltaDown && <ArrowDownRight size={12} />}
            {Math.abs(delta)}%
          </span>
        )}
      </div>
      <div className="relative mt-3">
        <div className="text-xs text-ink-muted">{label}</div>
        <div className="text-xl lg:text-2xl font-bold text-ink mt-1 tnum">{value}</div>
      </div>
    </div>
  );
}

function InfoCard({ label, value, icon: Icon, tone, linkTo, linkLabel }) {
  const valColor = tone === 'danger' ? 'text-rose-600 dark:text-rose-400' : 'text-ink';
  return (
    <div className="card p-5 hover:shadow-lift transition group">
      <div className="flex items-start justify-between">
        <div>
          <div className="text-sm text-ink-muted">{label}</div>
          <div className={`text-3xl font-bold mt-1 tnum ${valColor}`}>{value}</div>
        </div>
        <div className="w-10 h-10 rounded-xl bg-surface-muted text-ink-faint group-hover:text-ink group-hover:bg-brand-500/10 group-hover:text-brand-600 transition flex items-center justify-center">
          <Icon size={18} />
        </div>
      </div>
      {linkTo && (
        <Link to={linkTo} className="text-xs text-brand-600 dark:text-brand-400 mt-3 inline-flex items-center gap-1 hover:gap-1.5 transition-all">
          {linkLabel} <ArrowUpRight size={12} />
        </Link>
      )}
    </div>
  );
}

function QuickCard({ to, icon: Icon, gradient, title, desc }) {
  return (
    <Link
      to={to}
      className="group card p-5 hover:shadow-lift transition flex items-center gap-4 relative overflow-hidden"
    >
      <div className={`absolute inset-0 bg-gradient-to-br ${gradient} opacity-0 group-hover:opacity-[0.04] transition-opacity pointer-events-none`} />
      <div className={`relative w-14 h-14 rounded-xl bg-gradient-to-br ${gradient} text-white flex items-center justify-center shadow-soft group-hover:scale-105 transition-transform`}>
        <Icon size={24} />
      </div>
      <div className="relative flex-1 min-w-0">
        <div className="font-semibold text-ink truncate">{title}</div>
        <div className="text-sm text-ink-muted truncate">{desc}</div>
      </div>
      <ArrowUpRight size={16} className="relative text-ink-faint group-hover:text-brand-600 transition" />
    </Link>
  );
}

function QuotaWidget({ tenant }) {
  if (!tenant?.limits) return null;
  const hasAnyLimit = tenant.limits.maxProducts != null
    || tenant.limits.maxUsers != null
    || tenant.limits.maxMonthlyTransactions != null;
  if (!hasAnyLimit) return null;

  return (
    <div className="card-gradient p-6">
      <div className="relative flex items-start justify-between gap-4 mb-5">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles size={16} className="text-amber-500" />
            <h2 className="font-semibold text-ink tracking-tight">Kuota Paket {tenant.plan}</h2>
          </div>
          <p className="text-xs text-ink-muted mt-1">
            Upgrade ke PRO untuk produk, user, dan transaksi tanpa batas.
          </p>
        </div>
        <Link to="/billing" className="btn-primary btn-sm whitespace-nowrap">
          <Sparkles size={12} /> Lihat Paket
        </Link>
      </div>
      <div className="relative grid md:grid-cols-3 gap-6">
        <QuotaBar tenant={tenant} resource="product" label="Produk aktif" />
        <QuotaBar tenant={tenant} resource="user" label="User aktif" />
        <QuotaBar tenant={tenant} resource="transaction" label="Transaksi bulan ini" />
      </div>
    </div>
  );
}
