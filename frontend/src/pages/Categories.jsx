import { useEffect, useState } from 'react';
import { Plus, Edit2, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api, { toastApiError } from '../lib/api';
import PageHeader from '../components/PageHeader';
import Modal from '../components/Modal';
import { confirm as confirmDialog } from '../components/ConfirmDialog';

export default function Categories() {
  const [list, setList] = useState([]);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [editId, setEditId] = useState(null);

  const load = () => api.get('/categories').then((r) => setList(r.data));
  useEffect(() => { load(); }, []);

  const openCreate = () => { setName(''); setEditId(null); setOpen(true); };
  const openEdit = (c) => { setName(c.name); setEditId(c.id); setOpen(true); };

  const submit = async (e) => {
    e.preventDefault();
    try {
      if (editId) await api.put(`/categories/${editId}`, { name });
      else await api.post('/categories', { name });
      toast.success('Tersimpan');
      setOpen(false);
      load();
    } catch (err) {
      toastApiError(err, 'Gagal');
    }
  };

  const remove = async (c) => {
    if (!(await confirmDialog({
      title: `Hapus kategori ${c.name}?`,
      message: 'Kategori akan dihapus. Produk yang terkait tidak ikut terhapus tapi kategorinya jadi kosong.',
      confirmLabel: 'Hapus',
      tone: 'danger',
    }))) return;
    try {
      await api.delete(`/categories/${c.id}`);
      toast.success('Dihapus');
      load();
    } catch (err) {
      toastApiError(err, 'Gagal');
    }
  };

  return (
    <div>
      <PageHeader
        title="Kategori"
        subtitle="Pengelompokan produk"
        actions={<button onClick={openCreate} className="btn-primary"><Plus size={18} /> Tambah</button>}
      />
      <div className="p-4 lg:p-8">
        <div className="card overflow-hidden">
          <div className="table-wrap">
          <table className="w-full">
            <thead>
              <tr>
                <th className="table-th">Nama</th>
                <th className="table-th text-right">Jumlah Produk</th>
                <th className="table-th text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {list.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="table-td font-medium">{c.name}</td>
                  <td className="table-td text-right">{c._count?.products ?? 0}</td>
                  <td className="table-td text-right">
                    <button onClick={() => openEdit(c)} className="p-2 hover:bg-slate-100 rounded"><Edit2 size={16} /></button>
                    <button onClick={() => remove(c)} className="p-2 hover:bg-red-50 text-red-600 rounded"><Trash2 size={16} /></button>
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
        title={editId ? 'Edit Kategori' : 'Tambah Kategori'}
        footer={<>
          <button onClick={() => setOpen(false)} className="btn-secondary">Batal</button>
          <button onClick={submit} className="btn-primary">Simpan</button>
        </>}
      >
        <form onSubmit={submit}>
          <label className="label">Nama kategori</label>
          <input autoFocus className="input" value={name} onChange={(e) => setName(e.target.value)} required />
        </form>
      </Modal>
    </div>
  );
}
