import { useEffect, useState } from 'react';
import { Plus, ArrowUp, ArrowDown, Wrench } from 'lucide-react';
import toast from 'react-hot-toast';
import api, { toastApiError } from '../lib/api';
import PageHeader from '../components/PageHeader';
import Modal from '../components/Modal';
import { formatDate } from '../lib/format';

export default function Stock() {
  const [movements, setMovements] = useState([]);
  const [products, setProducts] = useState([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ productId: '', type: 'IN', quantity: 1, note: '' });

  const load = () => {
    api.get('/stock/movements?limit=200').then((r) => setMovements(r.data));
  };
  useEffect(() => {
    load();
    api.get('/products?active=true').then((r) => setProducts(r.data));
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    try {
      await api.post('/stock/movement', {
        productId: Number(form.productId),
        type: form.type,
        quantity: Number(form.quantity),
        note: form.note || null,
      });
      toast.success('Mutasi tercatat');
      setOpen(false);
      setForm({ productId: '', type: 'IN', quantity: 1, note: '' });
      load();
    } catch (err) {
      toastApiError(err, 'Gagal');
    }
  };

  const icon = (type) => {
    if (type === 'IN' || type === 'PURCHASE') return <ArrowUp className="text-emerald-600" size={16} />;
    if (type === 'OUT' || type === 'SALE') return <ArrowDown className="text-red-600" size={16} />;
    return <Wrench className="text-amber-600" size={16} />;
  };

  return (
    <div>
      <PageHeader
        title="Stok / Mutasi"
        subtitle="Riwayat pergerakan barang"
        actions={<button onClick={() => setOpen(true)} className="btn-primary"><Plus size={18} /> Input Mutasi</button>}
      />
      <div className="p-4 lg:p-8">
        <div className="card overflow-hidden">
          <div className="table-wrap">
          <table className="w-full">
            <thead>
              <tr>
                <th className="table-th">Waktu</th>
                <th className="table-th">Produk</th>
                <th className="table-th">Tipe</th>
                <th className="table-th text-right">Qty</th>
                <th className="table-th">Oleh</th>
                <th className="table-th">Catatan</th>
              </tr>
            </thead>
            <tbody>
              {movements.map((m) => (
                <tr key={m.id} className="hover:bg-slate-50">
                  <td className="table-td text-slate-500 text-xs">{formatDate(m.createdAt)}</td>
                  <td className="table-td font-medium">{m.product?.name}</td>
                  <td className="table-td">
                    <span className="inline-flex items-center gap-1">
                      {icon(m.type)} {m.type}
                    </span>
                  </td>
                  <td className={`table-td text-right font-semibold ${m.quantity > 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                    {m.quantity > 0 ? '+' : ''}{m.quantity}
                  </td>
                  <td className="table-td text-slate-600 text-xs">{m.user?.name}</td>
                  <td className="table-td text-slate-500 text-xs">{m.note || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      </div>

      <Modal
        open={open} onClose={() => setOpen(false)}
        title="Input Mutasi Stok"
        footer={<>
          <button onClick={() => setOpen(false)} className="btn-secondary">Batal</button>
          <button onClick={submit} className="btn-primary">Simpan</button>
        </>}
      >
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="label">Produk</label>
            <select className="input" value={form.productId}
              onChange={(e) => setForm({ ...form, productId: e.target.value })} required>
              <option value="">- Pilih produk -</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (stok: {p.stock} {p.unit})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Tipe</label>
              <select className="input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                <option value="IN">Stok Masuk</option>
                <option value="OUT">Stok Keluar</option>
                <option value="ADJUST">Penyesuaian</option>
              </select>
            </div>
            <div>
              <label className="label">Jumlah</label>
              <input type="number" className="input" value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })} required />
              {form.type === 'ADJUST' && (
                <p className="text-xs text-slate-500 mt-1">Gunakan negatif untuk kurangi</p>
              )}
            </div>
          </div>
          <div>
            <label className="label">Catatan</label>
            <input className="input" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </div>
        </form>
      </Modal>
    </div>
  );
}
