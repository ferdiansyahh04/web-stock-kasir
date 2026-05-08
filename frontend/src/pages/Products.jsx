import { useEffect, useState } from 'react';
import { Plus, Search, Edit2, Trash2, Package } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/api';
import { useAuth } from '../store/auth';
import { formatRp } from '../lib/format';
import PageHeader from '../components/PageHeader';
import Modal from '../components/Modal';

const empty = {
  sku: '', barcode: '', name: '', description: '', unit: 'pcs',
  costPrice: 0, sellPrice: 0, stock: 0, minStock: 0, categoryId: '', isActive: true,
};

export default function Products() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(empty);
  const [editId, setEditId] = useState(null);
  const [loading, setLoading] = useState(false);

  const load = () => {
    api.get('/products', { params: { q: q || undefined, categoryId: filter || undefined } })
      .then((r) => setProducts(r.data));
  };

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [q, filter]);
  useEffect(() => { api.get('/categories').then((r) => setCategories(r.data)); }, []);

  const openCreate = () => { setForm(empty); setEditId(null); setOpen(true); };
  const openEdit = (p) => {
    setForm({
      sku: p.sku, barcode: p.barcode || '', name: p.name, description: p.description || '',
      unit: p.unit, costPrice: p.costPrice, sellPrice: p.sellPrice, stock: p.stock,
      minStock: p.minStock, categoryId: p.categoryId || '', isActive: p.isActive,
    });
    setEditId(p.id);
    setOpen(true);
  };

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const payload = {
        ...form,
        costPrice: Number(form.costPrice),
        sellPrice: Number(form.sellPrice),
        stock: Number(form.stock),
        minStock: Number(form.minStock),
        categoryId: form.categoryId ? Number(form.categoryId) : null,
        barcode: form.barcode || null,
      };
      if (editId) {
        delete payload.stock;
        await api.put(`/products/${editId}`, payload);
        toast.success('Produk diperbarui');
      } else {
        await api.post('/products', payload);
        toast.success('Produk ditambahkan');
      }
      setOpen(false);
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menyimpan');
    } finally {
      setLoading(false);
    }
  };

  const remove = async (p) => {
    if (!confirm(`Nonaktifkan produk ${p.name}?`)) return;
    try {
      await api.delete(`/products/${p.id}`);
      toast.success('Produk dinonaktifkan');
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal');
    }
  };

  return (
    <div>
      <PageHeader
        title="Produk"
        subtitle="Master data barang"
        actions={isAdmin && (
          <button onClick={openCreate} className="btn-primary"><Plus size={18} /> Tambah Produk</button>
        )}
      />

      <div className="p-8">
        <div className="card mb-4 p-4 flex gap-3 flex-wrap">
          <div className="relative flex-1 min-w-[240px]">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} className="input pl-9"
              placeholder="Cari nama / SKU / barcode..." />
          </div>
          <select value={filter} onChange={(e) => setFilter(e.target.value)} className="input max-w-xs">
            <option value="">Semua kategori</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>

        <div className="card overflow-hidden">
          <table className="w-full">
            <thead>
              <tr>
                <th className="table-th">SKU</th>
                <th className="table-th">Nama</th>
                <th className="table-th">Kategori</th>
                <th className="table-th text-right">Harga Jual</th>
                <th className="table-th text-right">Stok</th>
                <th className="table-th">Status</th>
                {isAdmin && <th className="table-th text-right">Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {products.length === 0 && (
                <tr><td colSpan={isAdmin ? 7 : 6} className="text-center py-8 text-slate-400">
                  <Package size={32} className="mx-auto mb-2 opacity-50" />
                  Belum ada produk
                </td></tr>
              )}
              {products.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50">
                  <td className="table-td font-mono text-xs">{p.sku}</td>
                  <td className="table-td">
                    <div className="font-medium">{p.name}</div>
                    {p.barcode && <div className="text-xs text-slate-400">Barcode: {p.barcode}</div>}
                  </td>
                  <td className="table-td text-slate-600">{p.category?.name || '-'}</td>
                  <td className="table-td text-right font-semibold">{formatRp(p.sellPrice)}</td>
                  <td className="table-td text-right">
                    <span className={p.stock <= p.minStock ? 'text-red-600 font-semibold' : ''}>
                      {p.stock} {p.unit}
                    </span>
                    {p.stock <= p.minStock && (
                      <div className="text-[10px] text-red-500">⚠ minimum {p.minStock}</div>
                    )}
                  </td>
                  <td className="table-td">
                    {p.isActive
                      ? <span className="badge bg-emerald-100 text-emerald-700">Aktif</span>
                      : <span className="badge bg-slate-100 text-slate-500">Nonaktif</span>}
                  </td>
                  {isAdmin && (
                    <td className="table-td text-right">
                      <button onClick={() => openEdit(p)} className="p-2 hover:bg-slate-100 rounded" title="Edit">
                        <Edit2 size={16} />
                      </button>
                      <button onClick={() => remove(p)} className="p-2 hover:bg-red-50 text-red-600 rounded" title="Nonaktifkan">
                        <Trash2 size={16} />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editId ? 'Edit Produk' : 'Tambah Produk'}
        size="lg"
        footer={
          <>
            <button onClick={() => setOpen(false)} className="btn-secondary">Batal</button>
            <button onClick={submit} disabled={loading} className="btn-primary">
              {loading ? 'Menyimpan...' : 'Simpan'}
            </button>
          </>
        }
      >
        <form onSubmit={submit} className="grid grid-cols-2 gap-4">
          <div>
            <label className="label">SKU</label>
            <input className="input" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} required />
          </div>
          <div>
            <label className="label">Barcode</label>
            <input className="input" value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} />
          </div>
          <div className="col-span-2">
            <label className="label">Nama Produk</label>
            <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          </div>
          <div>
            <label className="label">Kategori</label>
            <select className="input" value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
              <option value="">- Pilih -</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Satuan</label>
            <input className="input" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} />
          </div>
          <div>
            <label className="label">Harga Beli</label>
            <input type="number" className="input" value={form.costPrice} onChange={(e) => setForm({ ...form, costPrice: e.target.value })} />
          </div>
          <div>
            <label className="label">Harga Jual</label>
            <input type="number" className="input" value={form.sellPrice} onChange={(e) => setForm({ ...form, sellPrice: e.target.value })} />
          </div>
          {!editId && (
            <div>
              <label className="label">Stok Awal</label>
              <input type="number" className="input" value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} />
            </div>
          )}
          <div>
            <label className="label">Stok Minimum</label>
            <input type="number" className="input" value={form.minStock} onChange={(e) => setForm({ ...form, minStock: e.target.value })} />
          </div>
          <div className="col-span-2">
            <label className="label">Deskripsi</label>
            <textarea rows={2} className="input" value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
        </form>
      </Modal>
    </div>
  );
}
