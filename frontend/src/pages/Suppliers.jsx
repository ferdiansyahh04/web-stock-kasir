import { useEffect, useState } from 'react';
import { Plus, Edit2, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api, { toastApiError } from '../lib/api';
import { confirm as confirmDialog } from '../components/ConfirmDialog';
import { useAuth } from '../store/auth';
import PageHeader from '../components/PageHeader';
import Modal from '../components/Modal';

const empty = { name: '', contact: '', phone: '', address: '' };

export default function Suppliers() {
  const { user } = useAuth();
  const [list, setList] = useState([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(empty);
  const [editId, setEditId] = useState(null);

  const load = () => api.get('/suppliers').then((r) => setList(r.data));
  useEffect(() => { load(); }, []);

  const openCreate = () => { setForm(empty); setEditId(null); setOpen(true); };
  const openEdit = (s) => {
    setForm({ name: s.name, contact: s.contact || '', phone: s.phone || '', address: s.address || '' });
    setEditId(s.id);
    setOpen(true);
  };
  const submit = async (e) => {
    e.preventDefault();
    try {
      if (editId) await api.put(`/suppliers/${editId}`, form);
      else await api.post('/suppliers', form);
      toast.success('Tersimpan');
      setOpen(false);
      load();
    } catch (err) { toastApiError(err, 'Gagal'); }
  };
  const remove = async (s) => {
    if (!(await confirmDialog({
      title: `Hapus supplier ${s.name}?`,
      message: 'Supplier akan dihapus permanen (hanya bisa jika belum ada pembelian).',
      confirmLabel: 'Hapus',
      tone: 'danger',
    }))) return;
    try { await api.delete(`/suppliers/${s.id}`); toast.success('Dihapus'); load(); }
    catch (err) { toastApiError(err, 'Gagal'); }
  };

  return (
    <div>
      <PageHeader
        title="Supplier"
        subtitle="Data pemasok"
        actions={<button onClick={openCreate} className="btn-primary"><Plus size={18} /> Tambah</button>}
      />
      <div className="p-4 lg:p-8">
        <div className="card overflow-hidden">
          <div className="table-wrap">
          <table className="w-full">
            <thead>
              <tr>
                <th className="table-th">Nama</th>
                <th className="table-th">Kontak</th>
                <th className="table-th">Telepon</th>
                <th className="table-th">Alamat</th>
                <th className="table-th text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {list.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="table-td font-medium">{s.name}</td>
                  <td className="table-td">{s.contact || '-'}</td>
                  <td className="table-td">{s.phone || '-'}</td>
                  <td className="table-td text-slate-500">{s.address || '-'}</td>
                  <td className="table-td text-right">
                    <button onClick={() => openEdit(s)} className="p-2 hover:bg-slate-100 rounded"><Edit2 size={16} /></button>
                    {user?.role === 'admin' && (
                      <button onClick={() => remove(s)} className="p-2 hover:bg-red-50 text-red-600 rounded"><Trash2 size={16} /></button>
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
        title={editId ? 'Edit Supplier' : 'Tambah Supplier'}
        footer={<>
          <button onClick={() => setOpen(false)} className="btn-secondary">Batal</button>
          <button onClick={submit} className="btn-primary">Simpan</button>
        </>}
      >
        <form onSubmit={submit} className="space-y-3">
          <div><label className="label">Nama</label>
            <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></div>
          <div><label className="label">Kontak</label>
            <input className="input" value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} /></div>
          <div><label className="label">Telepon</label>
            <input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
          <div><label className="label">Alamat</label>
            <textarea rows={2} className="input" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
        </form>
      </Modal>
    </div>
  );
}
