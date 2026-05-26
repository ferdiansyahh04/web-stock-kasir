import { useEffect, useState } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
  Legend,
} from 'recharts';
import toast from 'react-hot-toast';
import {
  FileSpreadsheet, FileText, Download, Lock, BarChart3, Sparkles,
} from 'lucide-react';
import clsx from 'clsx';
import api, { apiDownload } from '../lib/api';
import { useAuth, canUseFeature } from '../store/auth';
import PageHeader from '../components/PageHeader';
import { formatRp } from '../lib/format';

function defaultFrom() {
  const d = new Date();
  d.setDate(d.getDate() - 29);
  return d.toISOString().slice(0, 10);
}
function defaultTo() {
  return new Date().toISOString().slice(0, 10);
}

export default function Reports() {
  const { tenant } = useAuth();
  const canPdf = canUseFeature(tenant, 'canExportPdf');
  const reportRange = tenant?.limits?.reportRangeDays;
  const rangeLimited = reportRange != null;

  const [daily, setDaily] = useState([]);
  const [top, setTop] = useState([]);
  const [days, setDays] = useState(rangeLimited ? Math.min(7, reportRange) : 14);
  const [exporting, setExporting] = useState(null);

  // Date range untuk export
  const [from, setFrom] = useState(defaultFrom());
  const [to, setTo] = useState(defaultTo());

  useEffect(() => {
    api.get(`/reports/sales-daily?days=${days}`).then((r) => setDaily(r.data));
    api.get('/reports/top-products?limit=10').then((r) => setTop(r.data));
  }, [days]);

  const totalSales = daily.reduce((s, d) => s + d.total, 0);
  const totalProfit = daily.reduce((s, d) => s + d.profit, 0);
  const totalTrx = daily.reduce((s, d) => s + d.count, 0);

  const doExport = async (path, label) => {
    setExporting(label);
    try {
      await apiDownload(`/reports/export/${path}`, `posiva-${path}`, { from, to });
      toast.success('Download dimulai');
    } catch (err) {
      const code = err.response?.data?.code;
      if (code === 'plan_feature_blocked') {
        toast.error('Fitur PDF hanya tersedia di plan PRO');
      } else if (code === 'plan_report_range_blocked') {
        toast.error(`Plan FREE hanya ${reportRange} hari. Persempit rentang tanggal atau upgrade.`);
      } else {
        toast.error('Gagal export: ' + (err.response?.status === 403 ? 'tidak ada izin' : 'error server'));
      }
    } finally {
      setExporting(null);
    }
  };

  return (
    <div>
      <PageHeader title="Laporan" subtitle="Analisis penjualan & keuntungan" icon={BarChart3} />

      <div className="p-4 lg:p-8 space-y-6">

        {/* Quick chart range selector */}
        <div className="flex gap-2 flex-wrap">
          {[7, 14, 30, 90].map((n) => (
            <button
              key={n}
              onClick={() => setDays(n)}
              className={days === n ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'}
            >
              {n} hari
            </button>
          ))}
        </div>

        {/* Summary stats */}
        <div className="grid md:grid-cols-3 gap-4">
          <StatCard label={`Total Penjualan (${days}h)`} value={formatRp(totalSales)} tone="brand" />
          <StatCard label={`Laba Kotor (${days}h)`} value={formatRp(totalProfit)} tone="emerald" />
          <StatCard label={`Total Transaksi (${days}h)`} value={totalTrx} tone="amber" />
        </div>

        {/* Chart */}
        <div className="card p-5 lg:p-6">
          <div className="flex items-start justify-between mb-4">
            <div>
              <h2 className="font-semibold text-ink tracking-tight">Penjualan Harian</h2>
              <p className="text-xs text-ink-muted mt-0.5">{days} hari terakhir</p>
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
          <div className="h-72 sm:h-80">
            <ResponsiveContainer>
              <BarChart data={daily} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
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
                  cursor={{ fill: 'rgb(var(--surface-muted))', opacity: 0.6 }}
                />
                <Bar dataKey="total" fill="#14b8a6" name="Penjualan" radius={[4, 4, 0, 0]} />
                <Bar dataKey="profit" fill="#f59e0b" name="Laba" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Top products */}
        <div className="card overflow-hidden">
          <div className="px-5 py-4 border-b border-line">
            <h2 className="font-semibold text-ink tracking-tight">Top 10 Produk Terlaris</h2>
            <p className="text-xs text-ink-muted mt-0.5">Berdasarkan qty terjual</p>
          </div>
          <div className="table-wrap">
          <table className="w-full">
            <thead>
              <tr>
                <th className="table-th w-12">#</th>
                <th className="table-th">Produk</th>
                <th className="table-th text-right">Qty Terjual</th>
                <th className="table-th text-right">Total Penjualan</th>
              </tr>
            </thead>
            <tbody>
              {top.map((t, idx) => (
                <tr key={t.productId} className="hoverable">
                  <td className="table-td">
                    <span className={clsx(
                      'inline-flex items-center justify-center w-6 h-6 rounded-md text-[11px] font-bold',
                      idx === 0 && 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
                      idx === 1 && 'bg-slate-500/15 text-slate-700 dark:text-slate-300',
                      idx === 2 && 'bg-orange-500/15 text-orange-700 dark:text-orange-300',
                      idx > 2 && 'bg-surface-muted text-ink-muted',
                    )}>
                      {idx + 1}
                    </span>
                  </td>
                  <td className="table-td font-medium">{t.productName}</td>
                  <td className="table-td text-right tnum">{t.totalQty}</td>
                  <td className="table-td text-right font-semibold tnum">{formatRp(t.totalSales)}</td>
                </tr>
              ))}
              {top.length === 0 && (
                <tr>
                  <td colSpan={4} className="text-center py-10 text-ink-faint text-sm">
                    Belum ada data
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          </div>
        </div>

        {/* ===== EXPORT PANEL ===== */}
        <div className="card-gradient p-5 lg:p-6">
          <div className="relative flex items-start gap-3 mb-5">
            <div className="w-10 h-10 rounded-xl bg-brand-500/15 text-brand-700 dark:text-brand-300 flex items-center justify-center shrink-0">
              <Download size={18} />
            </div>
            <div>
              <h2 className="font-semibold text-ink tracking-tight">Download Laporan</h2>
              <p className="text-sm text-ink-muted mt-0.5">Pilih periode lalu download ke Excel atau PDF.</p>
            </div>
          </div>

          <div className="relative flex flex-wrap gap-3 items-end mb-5">
            <div className="flex-1 min-w-[140px]">
              <label className="label text-xs">Dari tanggal</label>
              <input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} />
            </div>
            <div className="flex-1 min-w-[140px]">
              <label className="label text-xs">Sampai tanggal</label>
              <input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
            <div className="flex gap-2 flex-wrap">
              <button
                onClick={() => { setFrom(defaultFrom()); setTo(defaultTo()); }}
                className="btn-secondary btn-sm"
              >
                30 hari terakhir
              </button>
              <button
                onClick={() => {
                  const d = new Date();
                  const first = new Date(d.getFullYear(), d.getMonth(), 1);
                  setFrom(first.toISOString().slice(0, 10));
                  setTo(defaultTo());
                }}
                className="btn-secondary btn-sm"
              >
                Bulan ini
              </button>
            </div>
          </div>

          <div className="relative grid md:grid-cols-2 gap-3">
            <ExportCard
              label="Penjualan Harian"
              desc="Ringkasan per tanggal: jumlah transaksi, penjualan, laba kotor"
              actions={[
                { icon: FileSpreadsheet, label: 'Excel', onClick: () => doExport('sales-daily.xlsx', 'sales-daily.xlsx') },
                { icon: canPdf ? FileText : Lock, label: 'PDF', locked: !canPdf,
                  onClick: () => canPdf ? doExport('sales-daily.pdf', 'sales-daily.pdf') : toast('Upgrade ke PRO untuk PDF', { icon: '🔒' }) },
              ]}
              exporting={exporting}
            />
            <ExportCard
              label="Ringkasan Bulanan (PDF)"
              desc="Satu halaman ringkasan — cocok untuk cetak dan kirim ke akuntan"
              actions={[
                { icon: canPdf ? FileText : Lock, label: 'PDF', locked: !canPdf,
                  onClick: () => canPdf ? doExport('monthly-summary.pdf', 'monthly-summary.pdf') : toast('Upgrade ke PRO untuk PDF', { icon: '🔒' }) },
              ]}
              exporting={exporting}
            />
            <ExportCard
              label="Detail Transaksi"
              desc="Semua transaksi + detail item (2 sheet) untuk audit"
              actions={[
                { icon: FileSpreadsheet, label: 'Excel', onClick: () => doExport('transactions.xlsx', 'transactions.xlsx') },
              ]}
              exporting={exporting}
            />
            <ExportCard
              label="Top Produk"
              desc="Produk terlaris dalam periode (qty, penjualan, laba)"
              actions={[
                { icon: FileSpreadsheet, label: 'Excel', onClick: () => doExport('top-products.xlsx', 'top-products.xlsx') },
              ]}
              exporting={exporting}
            />
            <ExportCard
              label="Stok Saat Ini"
              desc="Snapshot semua produk aktif + nilai inventory (abaikan tanggal)"
              actions={[
                { icon: FileSpreadsheet, label: 'Excel', onClick: () => doExport('inventory.xlsx', 'inventory.xlsx') },
              ]}
              exporting={exporting}
            />
            <ExportCard
              label="Kas Operasional"
              desc="Pemasukan/pengeluaran non-penjualan (listrik, plastik, setoran, dll)"
              actions={[
                { icon: FileSpreadsheet, label: 'Excel', onClick: () => doExport('cashflow.xlsx', 'cashflow.xlsx') },
              ]}
              exporting={exporting}
            />
          </div>

          {rangeLimited && (
            <div className="relative mt-4 flex items-start gap-2 p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-300">
              <Sparkles size={14} className="shrink-0 mt-0.5" />
              <div>
                Plan kamu dibatasi laporan <b>{reportRange} hari terakhir</b>. Upgrade ke PRO untuk akses semua periode.
              </div>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}

function StatCard({ label, value, tone = 'brand' }) {
  const tint = {
    brand:   'from-brand-500/20 to-brand-500/0',
    emerald: 'from-emerald-500/20 to-emerald-500/0',
    amber:   'from-amber-500/20 to-amber-500/0',
  }[tone];
  const valColor = {
    brand:   'text-ink',
    emerald: 'text-emerald-700 dark:text-emerald-300',
    amber:   'text-ink',
  }[tone];
  return (
    <div className="relative card p-5 overflow-hidden">
      <div className={clsx('pointer-events-none absolute -top-8 -right-8 w-32 h-32 rounded-full blur-2xl bg-gradient-to-br opacity-60', tint)} />
      <div className="relative text-sm text-ink-muted">{label}</div>
      <div className={clsx('relative text-2xl font-bold mt-1 tnum', valColor)}>{value}</div>
    </div>
  );
}

function ExportCard({ label, desc, actions, exporting }) {
  return (
    <div className="card p-4 flex flex-col hover:shadow-lift hover:border-line-strong transition">
      <div className="flex-1">
        <h3 className="font-semibold text-ink tracking-tight">{label}</h3>
        <p className="text-xs text-ink-muted mt-1 leading-relaxed">{desc}</p>
      </div>
      <div className="flex gap-2 mt-3">
        {actions.map((a, i) => (
          <button
            key={i}
            onClick={a.onClick}
            disabled={exporting === a.label}
            className={clsx(
              'flex-1 btn-secondary btn-sm inline-flex items-center justify-center gap-1.5',
              a.locked && 'opacity-75',
            )}
            title={a.locked ? 'Upgrade ke PRO untuk membuka fitur ini' : ''}
          >
            <a.icon size={14} />
            <span>{exporting === a.label ? '...' : a.label}</span>
            {a.locked && (
              <span className="text-[9px] font-bold px-1 rounded bg-amber-500/20 text-amber-700 dark:text-amber-300">
                PRO
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
