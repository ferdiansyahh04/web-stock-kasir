import { useEffect, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import api from '../lib/api';
import PageHeader from '../components/PageHeader';
import { formatRp } from '../lib/format';

export default function Reports() {
  const [daily, setDaily] = useState([]);
  const [top, setTop] = useState([]);
  const [days, setDays] = useState(14);

  useEffect(() => {
    api.get(`/reports/sales-daily?days=${days}`).then((r) => setDaily(r.data));
    api.get('/reports/top-products?limit=10').then((r) => setTop(r.data));
  }, [days]);

  const totalSales = daily.reduce((s, d) => s + d.total, 0);
  const totalProfit = daily.reduce((s, d) => s + d.profit, 0);
  const totalTrx = daily.reduce((s, d) => s + d.count, 0);

  return (
    <div>
      <PageHeader title="Laporan" subtitle="Analisis penjualan & keuntungan" />
      <div className="p-8 space-y-6">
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
            <div className="text-sm text-slate-500">Total Penjualan</div>
            <div className="text-2xl font-bold">{formatRp(totalSales)}</div>
          </div>
          <div className="card p-5">
            <div className="text-sm text-slate-500">Laba Kotor</div>
            <div className="text-2xl font-bold text-emerald-600">{formatRp(totalProfit)}</div>
          </div>
          <div className="card p-5">
            <div className="text-sm text-slate-500">Total Transaksi</div>
            <div className="text-2xl font-bold">{totalTrx}</div>
          </div>
        </div>

        <div className="card p-6">
          <h2 className="font-semibold mb-4">Penjualan Harian</h2>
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
      </div>
    </div>
  );
}
