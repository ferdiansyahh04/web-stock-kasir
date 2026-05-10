import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, Eye } from 'lucide-react';
import platformApi from '../lib/platformApi';
import { formatDateShort } from '../lib/format';

const STATUS_BADGE = {
  TRIAL:     'bg-amber-100 text-amber-700',
  ACTIVE:    'bg-emerald-100 text-emerald-700',
  SUSPENDED: 'bg-red-100 text-red-700',
  CANCELLED: 'bg-slate-200 text-slate-600',
};

export default function AdminTenants() {
  const [data, setData] = useState({ rows: [], total: 0, page: 1, pageSize: 20 });
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    platformApi.get('/platform/tenants', {
      params: { q: q || undefined, status: status || undefined, page },
    }).then((r) => setData(r.data));
  }, [q, status, page]);

  const totalPages = Math.ceil(data.total / data.pageSize);

  return (
    <div>
      <div className="px-8 py-6 bg-white border-b border-slate-200">
        <h1 className="text-2xl font-bold text-slate-800">Tenants</h1>
        <p className="text-sm text-slate-500">Semua toko yang terdaftar di Posiva</p>
      </div>

      <div className="p-8 space-y-4">
        <div className="card p-4 flex gap-3 flex-wrap">
          <div className="relative flex-1 min-w-[240px]">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input className="input pl-9" placeholder="Cari slug / nama / email..."
              value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
          </div>
          <select className="input max-w-xs" value={status}
            onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">Semua status</option>
            <option value="TRIAL">Trial</option>
            <option value="ACTIVE">Active</option>
            <option value="SUSPENDED">Suspended</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </div>

        <div className="card overflow-hidden">
          <table className="w-full">
            <thead>
              <tr>
                <th className="table-th">Slug</th>
                <th className="table-th">Nama Toko</th>
                <th className="table-th">Status</th>
                <th className="table-th">Plan</th>
                <th className="table-th text-right">Users</th>
                <th className="table-th text-right">Produk</th>
                <th className="table-th text-right">Transaksi</th>
                <th className="table-th">Daftar</th>
                <th className="table-th"></th>
              </tr>
            </thead>
            <tbody>
              {data.rows.length === 0 && (
                <tr><td colSpan={9} className="text-center py-8 text-slate-400">Tidak ada tenant</td></tr>
              )}
              {data.rows.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50">
                  <td className="table-td font-mono text-xs">{t.slug}</td>
                  <td className="table-td font-medium">
                    <div>{t.name}</div>
                    {t.contactEmail && <div className="text-xs text-slate-400">{t.contactEmail}</div>}
                  </td>
                  <td className="table-td">
                    <span className={`badge ${STATUS_BADGE[t.status] || 'bg-slate-100'}`}>{t.status}</span>
                  </td>
                  <td className="table-td text-xs font-semibold">{t.plan}</td>
                  <td className="table-td text-right">{t._count.users}</td>
                  <td className="table-td text-right">{t._count.products}</td>
                  <td className="table-td text-right">{t._count.transactions}</td>
                  <td className="table-td text-xs text-slate-500">{formatDateShort(t.createdAt)}</td>
                  <td className="table-td">
                    <Link to={`/tenants/${t.id}`} className="p-2 hover:bg-slate-100 rounded inline-block">
                      <Eye size={16} />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between text-sm">
            <div className="text-slate-500">
              Menampilkan {(page - 1) * data.pageSize + 1}–{Math.min(page * data.pageSize, data.total)} dari {data.total}
            </div>
            <div className="flex gap-2">
              <button disabled={page <= 1} onClick={() => setPage(page - 1)} className="btn-secondary">Sebelumnya</button>
              <button disabled={page >= totalPages} onClick={() => setPage(page + 1)} className="btn-secondary">Selanjutnya</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
