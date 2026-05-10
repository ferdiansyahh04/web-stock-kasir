import { useEffect, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import toast from 'react-hot-toast';
import { FileSpreadsheet, FileText, Download, Lock } from 'lucide-react';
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
      <PageHeader title="Laporan" subtitle="Analisis penjualan & keuntungan" />
      <div className="p-8 space-y-6">

        {/* Quick stats (tetap pakai chart periode pendek buat UI) */}
        <div className="flex gap-2">
          {[7, 14, 30, 90].map((n) => (
            <button key={n} onClick={() => setDays(n)}
              className={days === n ? 'btn-primary' : 'btn-secondary'}>
              {n} hari
            </button>
          ))}
        </div>

        <div className="grid md:grid-cols-3 gap-4">
          <div className="card p-5">
            <div className="text-sm text-slate-500">Total Penjualan ({days}h)</div>
            <div className="text-2xl font-bold">{formatRp(totalSales)}</div>
          </div>
          <div className="card p-5">
            <div className="text-sm text-slate-500">Laba Kotor ({days}h)</div>
            <div className="text-2xl font-bold text-emerald-600">{formatRp(totalProfit)}</div>
          </div>
          <div className="card p-5">
            <div className="text-sm text-slate-500">Total Transaksi ({days}h)</div>
            <div className="text-2xl font-bold">{totalTrx}</div>
          </div>
        </div>

        <div className="card p-6">
          <h2 className="font-semibold mb-4">Penjualan Harian ({days} hari terakhir)</h2>
          <div className="h-80">
            <ResponsiveContainer>
              <BarChart data={daily}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => new Intl.NumberFormat('id-ID', { notation: 'compact' }).format(v)} />
                <Tooltip formatter={(v) => formatRp(v)} />
                <Bar dataKey="total" fill="#0d9488" name="Penjualan" />
                <Bar dataKey="profit" fill="#f59e0b" name="Laba" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card overflow-hidden">
          <div className="px-6 py-4 border-b">
            <h2 className="font-semibold">Top 10 Produk Terlaris</h2>
          </div>
          <table className="w-full">
            <thead>
              <tr>
                <th className="table-th">#</th>
                <th className="table-th">Produk</th>
                <th className="table-th text-right">Qty Terjual</th>
                <th className="table-th text-right">Total Penjualan</th>
              </tr>
            </thead>
            <tbody>
              {top.map((t, idx) => (
                <tr key={t.productId}>
                  <td className="table-td">{idx + 1}</td>
                  <td className="table-td font-medium">{t.productName}</td>
                  <td className="table-td text-right">{t.totalQty}</td>
                  <td className="table-td text-right font-semibold">{formatRp(t.totalSales)}</td>
                </tr>
              ))}
              {top.length === 0 && (
                <tr><td colSpan={4} className="text-center py-8 text-slate-400">Belum ada data</td></tr>
              )}
            </tbody>
          </table>
        </div>

        {/* ===== EXPORT PANEL ===== */}
        <div className="card p-6 bg-gradient-to-br from-brand-50 to-white">
          <div className="flex items-start gap-3 mb-4">
            <Download className="text-brand-700 mt-1" />
            <div>
              <h2 className="font-semibold text-slate-800">Download Laporan</h2>
              <p className="text-sm text-slate-500">Pilih periode lalu download ke Excel atau PDF</p>
            </div>
          </div>

          <div className="flex gap-3 items-end mb-5">
            <div>
              <label className="label text-xs">Dari tanggal</label>
              <input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} />
            </div>
            <div>
              <label className="label text-xs">Sampai tanggal</label>
              <input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
            <div className="flex gap-2">
              <button onClick={() => { setFrom(defaultFrom()); setTo(defaultTo()); }} className="btn-secondary text-xs">
                30 hari terakhir
              </button>
              <button onClick={() => {
                const d = new Date(); const first = new Date(d.getFullYear(), d.getMonth(), 1);
                setFrom(first.toISOString().slice(0, 10)); setTo(defaultTo());
              }} className="btn-secondary text-xs">
                Bulan ini
              </button>
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-3">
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
              label="Ringkasan (PDF)"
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
            <div className="mt-4 p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800">
              ⚠ Plan kamu dibatasi laporan <b>{reportRange} hari terakhir</b>. Upgrade ke PRO untuk akses semua periode.
            </div>
          )}
        </div>

      </div>
    </div>
  );
}

function ExportCard({ label, desc, actions, exporting }) {
  return (
    <div className="card p-4 flex flex-col">
      <div className="flex-1">
        <h3 className="font-semibold text-slate-800">{label}</h3>
        <p className="text-xs text-slate-500 mt-1">{desc}</p>
      </div>
      <div className="flex gap-2 mt-3">
        {actions.map((a, i) => (
          <button
            key={i}
            onClick={a.onClick}
            disabled={exporting === a.label}
            className={`flex-1 btn-secondary text-sm ${a.locked ? 'opacity-60' : ''}`}
            title={a.locked ? 'Upgrade ke PRO untuk membuka fitur ini' : ''}
          >
            <a.icon size={14} /> {exporting === a.label ? '...' : a.label}
            {a.locked && <span className="ml-1 text-[10px] text-amber-600">PRO</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
