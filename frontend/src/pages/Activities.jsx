import { useEffect, useState } from 'react';
import api from '../lib/api';
import PageHeader from '../components/PageHeader';
import { formatDate } from '../lib/format';

export default function Activities() {
  const [list, setList] = useState([]);
  useEffect(() => {
    api.get('/activities?limit=300').then((r) => setList(r.data));
  }, []);

  return (
    <div>
      <PageHeader title="Aktivitas" subtitle="Audit trail aksi karyawan" />
      <div className="p-4 lg:p-8">
        <div className="card overflow-hidden">
          <div className="table-wrap">
          <table className="w-full">
            <thead>
              <tr>
                <th className="table-th">Waktu</th>
                <th className="table-th">User</th>
                <th className="table-th">Aksi</th>
                <th className="table-th">Entitas</th>
                <th className="table-th">Deskripsi</th>
                <th className="table-th">IP</th>
              </tr>
            </thead>
            <tbody>
              {list.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50">
                  <td className="table-td text-xs text-slate-500">{formatDate(a.createdAt)}</td>
                  <td className="table-td">
                    <div className="font-medium">{a.user?.name}</div>
                    <div className="text-xs text-slate-500">{a.user?.username} · {a.user?.role}</div>
                  </td>
                  <td className="table-td"><span className="badge bg-slate-100 text-slate-700">{a.action}</span></td>
                  <td className="table-td text-xs">{a.entity || '-'}{a.entityId ? ` #${a.entityId}` : ''}</td>
                  <td className="table-td text-slate-600 text-sm">{a.description}</td>
                  <td className="table-td text-xs text-slate-400">{a.ipAddress || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      </div>
    </div>
  );
}
