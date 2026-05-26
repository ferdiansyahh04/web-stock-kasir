import { useEffect, useState } from 'react';
import { Plus, Trash2, CheckCircle2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api, { toastApiError } from '../lib/api';
import PageHeader from '../components/PageHeader';
import Modal from '../components/Modal';
import { confirm as confirmDialog } from '../components/ConfirmDialog';
import { formatDate, formatRp } from '../lib/format';

export default function PurchaseOrders() {
  const [list, setList] = useState([]);
  const [products, setProducts] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [open, setOpen] = useState(false);
  const [supplierId, setSupplierId] = useState('');
  const [note, setNote] = useState('');
  const [items, setItems] = useState([{ productId: '', quantity: 1, costPrice: 0 }]);

  const load = () => api.get('/purchases').then((r) => setList(r.data));
  useEffect(() => {
    load();
    api.get('/products?active=true').then((r) => setProducts(r.data));
    api.get('/suppliers').then((r) => setSuppliers(r.data));
  }, []);

  const addItem = () => setItems([...items, { productId: '', quantity: 1, costPrice: 0 }]);
  const updateItem = (idx, field, val) => {
    const next = [...items];
    next[idx][field] = val;
    if (field === 'productId') {
      const p = products.find((x) => x.id === Number(val));
      if (p) next[idx].costPrice = p.costPrice;
    }
    setItems(next);
  };
  const removeItem = (idx) => setItems(items.filter((_, i) => i !== idx));
  const total = items.reduce((s, i) => s + (Number(i.quantity) || 0) * (Number(i.costPrice) || 0), 0);

  const submit = async () => {
    if (!supplierId) return toast.error('Pilih supplier');
    const valid = items.filter((i) => i.productId && Number(i.quantity) > 0);
    if (valid.length === 0) return toast.error('Minimal satu item');
    try {
      await api.post('/purchases', {
        supplierId: Number(supplierId),
        note: note || null,
        items: valid.map((i) => ({
          productId: Number(i.productId),
          quantity: Number(i.quantity),
          costPrice: Number(i.costPrice),
        })),
      });
      toast.success('PO dibuat');
      setOpen(false);
      setItems([{ productId: '', quantity: 1, costPrice: 0 }]);
      setSupplierId(''); setNote('');
      load();
    } catch (err) {
      toastApiError(err, 'Gagal');
    }
  };

  const receive = async (po) => {
    if (!(await confirmDialog({
      title: `Terima PO ${po.code}?`,
      message: 'Stok barang akan otomatis bertambah dan status PO diset RECEIVED. Tidak bisa di-undo.',
      confirmLabel: 'Ya, terima barang',
      tone: 'primary',
    }))) return;
    try {
      await api.post(`/purchases/${po.id}/receive`);
      toast.success('Stok diperbarui');
      load();
    } catch (err) {
      toastApiError(err, 'Gagal');
    }
  };

  const statusBadge = (s) => ({
    PENDING: 'bg-amber-100 text-amber-700',
    RECEIVED: 'bg-emerald-100 text-emerald-700',
    CANCELLED: 'bg-slate-100 text-slate-500',
  }[s] || 'bg-slate-100');

  return (
    <div>
      <PageHeader
        title="Pembelian"
        subtitle="Purchase order ke supplier"
        actions={<button onClick={() => setOpen(true)} className="btn-primary"><Plus size={18} /> Buat PO</button>}
      />
      <div className="p-4 lg:p-8">
        <div className="card overflow-hidden">
          <div className="table-wrap">
          <table className="w-full">
            <thead>
              <tr>
                <th className="table-th">Kode</th>
                <th className="table-th">Tanggal</th>
                <th className="table-th">Supplier</th>
                <th className="table-th">Status</th>
                <th className="table-th text-right">Total</th>
                <th className="table-th text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {list.map((po) => (
                <tr key={po.id} className="hover:bg-slate-50">
                  <td className="table-td font-mono text-xs">{po.code}</td>
                  <td className="table-td text-xs">{formatDate(po.createdAt)}</td>
                  <td className="table-td">{po.supplier?.name}</td>
                  <td className="table-td"><span className={`badge ${statusBadge(po.status)}`}>{po.status}</span></td>
                  <td className="table-td text-right font-semibold">{formatRp(po.total)}</td>
                  <td className="table-td text-right">
                    {po.status === 'PENDING' && (
                      <button onClick={() => receive(po)} className="btn-primary text-xs py-1 px-2">
                        <CheckCircle2 size={14} /> Terima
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
        title="Buat Purchase Order"
        size="xl"
        footer={<>
          <button onClick={() => setOpen(false)} className="btn-secondary">Batal</button>
          <button onClick={submit} className="btn-primary">Buat PO</button>
        </>}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Supplier</label>
              <select className="input" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                <option value="">- Pilih -</option>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Catatan</label>
              <input className="input" value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-medium">Item</h3>
              <button onClick={addItem} className="btn-secondary text-xs"><Plus size={14} /> Tambah Item</button>
            </div>
            <div className="overflow-x-auto -mx-4 sm:mx-0">
              <div className="min-w-[600px] px-4 sm:px-0">
              <table className="w-full text-sm">
              <thead className="bg-slate-50">
                <tr>
                  <th className="p-2 text-left">Produk</th>
                  <th className="p-2 text-right">Qty</th>
                  <th className="p-2 text-right">Harga Beli</th>
                  <th className="p-2 text-right">Subtotal</th>
                  <th className="p-2"></th>
                </tr>
              </thead>
              <tbody>
                {items.map((it, idx) => (
                  <tr key={idx} className="border-t">
                    <td className="p-2">
                      <select className="input" value={it.productId} onChange={(e) => updateItem(idx, 'productId', e.target.value)}>
                        <option value="">- Pilih -</option>
                        {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </select>
                    </td>
                    <td className="p-2">
                      <input type="number" className="input text-right" value={it.quantity}
                        onChange={(e) => updateItem(idx, 'quantity', e.target.value)} />
                    </td>
                    <td className="p-2">
                      <input type="number" className="input text-right" value={it.costPrice}
                        onChange={(e) => updateItem(idx, 'costPrice', e.target.value)} />
                    </td>
                    <td className="p-2 text-right">
                      {formatRp((Number(it.quantity) || 0) * (Number(it.costPrice) || 0))}
                    </td>
                    <td className="p-2">
                      {items.length > 1 && (
                        <button onClick={() => removeItem(idx)} className="text-red-600"><Trash2 size={14} /></button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
              </div>
            </div>
            <div className="text-right font-bold mt-2">Total: {formatRp(total)}</div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
