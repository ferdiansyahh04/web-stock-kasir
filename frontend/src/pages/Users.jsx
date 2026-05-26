import { useEffect, useState } from 'react';
import { Plus, Edit2, KeyRound, PowerOff, Power } from 'lucide-react';
import toast from 'react-hot-toast';
import api, { toastApiError } from '../lib/api';
import { useAuth, getQuota } from '../store/auth';
import PageHeader from '../components/PageHeader';
import Modal from '../components/Modal';
import { formatDate } from '../lib/format';

const empty = { name: '', username: '', password: '', role: 'kasir', phone: '' };

export default function Users() {
  const me = useAuth((s) => s.user);
  const tenant = useAuth((s) => s.tenant);
  const allowedRoles = tenant?.limits?.allowedUserRoles || ['admin', 'kasir', 'gudang'];
  const userQuota = getQuota(tenant, 'user');
  const [list, setList] = useState([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(empty);
  const [editId, setEditId] = useState(null);
  const [resetFor, setResetFor] = useState(null);
  const [newPass, setNewPass] = useState('');

  const load = () => api.get('/users').then((r) => setList(r.data));
  useEffect(() => { load(); }, []);

  const openCreate = () => { setForm(empty); setEditId(null); setOpen(true); };
  const openEdit = (u) => {
    setForm({ name: u.name, username: u.username, password: '', role: u.role, phone: u.phone || '' });
    setEditId(u.id);
    setOpen(true);
  };
  const submit = async (e) => {
    e.preventDefault();
    try {
      if (editId) {
        await api.put(`/users/${editId}`, {
          name: form.name, role: form.role, phone: form.phone || null,
        });
      } else {
        if (form.password.length < 6) return toast.error('Password minimal 6 karakter');
        await api.post('/users', form);
      }
      toast.success('Tersimpan');
      setOpen(false);
      load();
    } catch (err) { toastApiError(err, 'Gagal'); }
  };

  const toggleActive = async (u) => {
    try {
      await api.post(`/users/${u.id}/toggle-active`);
      toast.success('Status diubah');
      load();
    } catch (err) { toastApiError(err, 'Gagal'); }
  };

  const reset = async () => {
    if (newPass.length < 6) return toast.error('Password minimal 6 karakter');
    try {
      await api.post(`/users/${resetFor.id}/reset-password`, { newPassword: newPass });
      toast.success('Password direset');
      setResetFor(null); setNewPass('');
    } catch (err) { toastApiError(err, 'Gagal'); }
  };

  const roleBadge = {
    admin: 'bg-blue-100 text-blue-700',
    kasir: 'bg-amber-100 text-amber-700',
    gudang: 'bg-emerald-100 text-emerald-700',
  };

  return (
    <div>
      <PageHeader
        title="Karyawan"
        subtitle={userQuota.isUnlimited
          ? 'Manajemen akun & hak akses'
          : `Manajemen akun · ${userQuota.current}/${userQuota.limit} user`
        }
        actions={<button onClick={openCreate} className="btn-primary"
          disabled={!userQuota.isUnlimited && userQuota.current >= userQuota.limit}><Plus size={18} /> Tambah Karyawan</button>}
      />
      <div className="p-4 lg:p-8">
        <div className="card overflow-hidden">
          <div className="table-wrap">
          <table className="w-full">
            <thead>
              <tr>
                <th className="table-th">Nama</th>
                <th className="table-th">Username</th>
                <th className="table-th">Role</th>
                <th className="table-th">Telepon</th>
                <th className="table-th">Login Terakhir</th>
                <th className="table-th">Status</th>
                <th className="table-th text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {list.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50">
                  <td className="table-td font-medium">{u.name}</td>
                  <td className="table-td font-mono text-xs">{u.username}</td>
                  <td className="table-td"><span className={`badge ${roleBadge[u.role]}`}>{u.role}</span></td>
                  <td className="table-td">{u.phone || '-'}</td>
                  <td className="table-td text-xs text-slate-500">{u.lastLogin ? formatDate(u.lastLogin) : 'Belum pernah'}</td>
                  <td className="table-td">
                    {u.isActive
                      ? <span className="badge bg-emerald-100 text-emerald-700">Aktif</span>
                      : <span className="badge bg-slate-100 text-slate-500">Nonaktif</span>}
                  </td>
                  <td className="table-td text-right">
                    <button onClick={() => openEdit(u)} className="p-2 hover:bg-slate-100 rounded" title="Edit">
                      <Edit2 size={16} />
                    </button>
                    <button onClick={() => setResetFor(u)} className="p-2 hover:bg-slate-100 rounded" title="Reset password">
                      <KeyRound size={16} />
                    </button>
                    {u.id !== me.id && (
                      <button onClick={() => toggleActive(u)} className="p-2 hover:bg-slate-100 rounded"
                        title={u.isActive ? 'Nonaktifkan' : 'Aktifkan'}>
                        {u.isActive ? <PowerOff size={16} className="text-red-600" /> : <Power size={16} className="text-emerald-600" />}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      </div>

      <Modal
        open={open} onClose={() => setOpen(false)}
        title={editId ? 'Edit Karyawan' : 'Tambah Karyawan'}
        footer={<>
          <button onClick={() => setOpen(false)} className="btn-secondary">Batal</button>
          <button onClick={submit} className="btn-primary">Simpan</button>
        </>}
      >
        <form onSubmit={submit} className="space-y-3">
          <div><label className="label">Nama lengkap</label>
            <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></div>
          <div><label className="label">Username</label>
            <input className="input" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} required disabled={!!editId} /></div>
          {!editId && (
            <div><label className="label">Password awal</label>
              <input type="password" className="input" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
              <p className="text-xs text-slate-500 mt-1">Karyawan akan diminta ganti saat login pertama</p>
            </div>
          )}
          <div><label className="label">Role</label>
            <select className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              {allowedRoles.includes('admin') && <option value="admin">Admin / Pemilik</option>}
              {allowedRoles.includes('kasir') && <option value="kasir">Kasir</option>}
              {allowedRoles.includes('gudang') && <option value="gudang">Staf Gudang</option>}
            </select>
            {!allowedRoles.includes('gudang') && (
              <p className="text-xs text-amber-700 mt-1">
                🔒 Role Staf Gudang hanya tersedia di plan PRO
              </p>
            )}
          </div>
          <div><label className="label">Telepon</label>
            <input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
        </form>
      </Modal>

      <Modal
        open={!!resetFor} onClose={() => { setResetFor(null); setNewPass(''); }}
        title={`Reset password: ${resetFor?.name}`}
        footer={<>
          <button onClick={() => { setResetFor(null); setNewPass(''); }} className="btn-secondary">Batal</button>
          <button onClick={reset} className="btn-primary">Reset</button>
        </>}
      >
        <label className="label">Password baru</label>
        <input type="password" className="input" value={newPass} onChange={(e) => setNewPass(e.target.value)} autoFocus />
        <p className="text-xs text-slate-500 mt-2">Karyawan akan diminta ganti password saat login berikutnya.</p>
      </Modal>
    </div>
  );
}
