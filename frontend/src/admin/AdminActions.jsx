import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import platformApi from '../lib/platformApi';
import { formatDate } from '../lib/format';

const ACTION_LABEL = {
  suspend_tenant:    { label: 'Suspend',      color: 'text-red-700' },
  reactivate_tenant: { label: 'Reactivate',   color: 'text-emerald-700' },
  extend_trial:      { label: 'Extend Trial', color: 'text-amber-700' },
  update_plan:       { label: 'Update Plan',  color: 'text-blue-700' },
  delete_tenant:     { label: 'Delete',       color: 'text-red-900' },
  change_password:   { label: 'Ganti Password', color: 'text-slate-700' },
};

export default function AdminActions() {
  const [data, setData] = useState({ rows: [], total: 0, page: 1, pageSize: 50 });
  const [page, setPage] = useState(1);

  useEffect(() => {
    platformApi.get('/platform/actions', { params: { page } }).then((r) => setData(r.data));
  }, [page]);

  const totalPages = Math.ceil(data.total / data.pageSize);

  return (
    <div>
      <div className="px-8 py-6 bg-white border-b border-slate-200">
        <h1 className="text-2xl font-bold text-slate-800">Audit Log</h1>
        <p className="text-sm text-slate-500">Semua aksi platform admin (terbaru di atas)</p>
      </div>

      <div className="p-8 space-y-4">
        <div className="card overflow-hidden">
          <table className="w-full">
            <thead>
              <tr>
                <th className="table-th">Waktu</th>
                <th className="table-th">Admin</th>
                <th className="table-th">Aksi</th>
                <th className="table-th">Tenant</th>
                <th className="table-th">Metadata</th>
                <th className="table-th">IP</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.length === 0 && (
                <tr><td colSpan={6} className="text-center py-8 text-slate-400">Belum ada aksi</td></tr>
              )}
              {data.rows.map((r) => {
                const action = ACTION_LABEL[r.action] || { label: r.action, color: 'text-slate-700' };
                return (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="table-td text-xs text-slate-500">{formatDate(r.createdAt)}</td>
                    <td className="table-td">{r.admin?.name} <span className="text-xs text-slate-400">@{r.admin?.username}</span></td>
                    <td className={`table-td font-semibold ${action.color}`}>{action.label}</td>
                    <td className="table-td">
                      {r.tenant
                        ? <Link to={`/tenants/${r.tenant.id}`} className="text-brand-700 hover:underline">{r.tenant.name} <span className="text-xs text-slate-400">@{r.tenant.slug}</span></Link>
                        : '-'}
                    </td>
                    <td className="table-td text-xs text-slate-600 font-mono">{r.metadata || '-'}</td>
                    <td className="table-td text-xs text-slate-500">{r.ipAddress || '-'}</td>
                  </tr>
                );
              })}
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
