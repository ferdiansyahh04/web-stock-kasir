import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, Plus, Minus, Trash2, ScanLine, ShoppingCart, Printer } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/api';
import { useCart } from '../store/cart';
import { formatRp } from '../lib/format';
import Modal from '../components/Modal';

export default function Pos() {
  const [products, setProducts] = useState([]);
  const [q, setQ] = useState('');
  const [barcode, setBarcode] = useState('');
  const [paying, setPaying] = useState(false);
  const [lastTrx, setLastTrx] = useState(null);
  const [showReceipt, setShowReceipt] = useState(false);
  const barcodeRef = useRef(null);

  const {
    items, addItem, updateQty, removeItem, subtotal, total,
    discount, tax, paymentType, note,
    setDiscount, setTax, setPaymentType, setNote, clear,
  } = useCart();

  const [paid, setPaid] = useState(0);

  const load = () => {
    api.get('/products', { params: { q: q || undefined, active: 'true' } })
      .then((r) => setProducts(r.data.filter((p) => p.stock > 0)));
  };
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [q]);

  const add = (p) => {
    const ok = addItem(p, 1);
    if (!ok) toast.error('Stok tidak mencukupi');
  };

  const scan = async (e) => {
    e.preventDefault();
    if (!barcode.trim()) return;
    try {
      const { data } = await api.get(`/products/barcode/${barcode.trim()}`);
      add(data);
      setBarcode('');
      barcodeRef.current?.focus();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Barcode tidak ditemukan');
    }
  };

  const change = useMemo(() => Math.max(0, Number(paid || 0) - total()), [paid, items, discount, tax]);

  const checkout = async () => {
    if (items.length === 0) return toast.error('Keranjang kosong');
    if (Number(paid) < total()) return toast.error('Bayar kurang');
    setPaying(true);
    try {
      const { data } = await api.post('/transactions', {
        items: items.map((i) => ({ productId: i.id, quantity: i.quantity })),
        discount: Number(discount) || 0,
        tax: Number(tax) || 0,
        paid: Number(paid),
        paymentType,
        note: note || null,
      });
      setLastTrx({ ...data, itemsDetail: items });
      setShowReceipt(true);
      clear();
      setPaid(0);
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal transaksi');
    } finally {
      setPaying(false);
    }
  };

  return (
    <div className="flex h-screen">
      {/* Produk list */}
      <div className="flex-1 flex flex-col bg-slate-50">
        <div className="bg-white border-b border-slate-200 p-4 space-y-3">
          <form onSubmit={scan} className="flex gap-2">
            <div className="relative flex-1">
              <ScanLine size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                ref={barcodeRef}
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                className="input pl-10"
                placeholder="Scan / ketik barcode lalu Enter"
                autoFocus
              />
            </div>
            <button className="btn-primary">Tambah</button>
          </form>
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} className="input pl-9"
              placeholder="Cari nama / SKU produk..." />
          </div>
        </div>

        <div className="flex-1 overflow-auto p-4">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
            {products.map((p) => (
              <button
                key={p.id}
                onClick={() => add(p)}
                className="card p-3 text-left hover:border-brand-500 hover:shadow-md transition"
              >
                <div className="aspect-square bg-slate-100 rounded-lg mb-2 flex items-center justify-center text-slate-400">
                  <ShoppingCart size={28} />
                </div>
                <div className="font-medium text-sm line-clamp-2 min-h-[2.5rem]">{p.name}</div>
                <div className="text-xs text-slate-500 mt-1">Stok: {p.stock} {p.unit}</div>
                <div className="font-bold text-brand-700 mt-1">{formatRp(p.sellPrice)}</div>
              </button>
            ))}
          </div>
          {products.length === 0 && (
            <div className="text-center py-12 text-slate-400">Tidak ada produk</div>
          )}
        </div>
      </div>

      {/* Cart panel */}
      <div className="w-[420px] bg-white border-l border-slate-200 flex flex-col">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="font-semibold text-slate-800">Keranjang ({items.length})</h2>
          {items.length > 0 && (
            <button onClick={clear} className="text-xs text-red-600 hover:underline">Kosongkan</button>
          )}
        </div>

        <div className="flex-1 overflow-auto">
          {items.length === 0 && (
            <div className="text-center py-16 text-slate-400">
              <ShoppingCart size={40} className="mx-auto mb-2 opacity-40" />
              <p className="text-sm">Keranjang kosong</p>
            </div>
          )}
          {items.map((i) => (
            <div key={i.id} className="p-4 border-b border-slate-100 flex gap-3">
              <div className="flex-1 min-w-0">
                <div className="font-medium text-sm line-clamp-1">{i.name}</div>
                <div className="text-xs text-slate-500">{formatRp(i.sellPrice)} / {i.unit}</div>
                <div className="flex items-center gap-2 mt-2">
                  <button onClick={() => updateQty(i.id, i.quantity - 1)}
                    className="w-7 h-7 rounded border flex items-center justify-center hover:bg-slate-50">
                    <Minus size={14} />
                  </button>
                  <input value={i.quantity} onChange={(e) => updateQty(i.id, parseInt(e.target.value) || 1)}
                    className="w-14 text-center border rounded py-1 text-sm" />
                  <button onClick={() => updateQty(i.id, i.quantity + 1)}
                    className="w-7 h-7 rounded border flex items-center justify-center hover:bg-slate-50">
                    <Plus size={14} />
                  </button>
                </div>
              </div>
              <div className="text-right">
                <div className="font-semibold">{formatRp(i.sellPrice * i.quantity)}</div>
                <button onClick={() => removeItem(i.id)} className="text-red-500 hover:text-red-700 mt-2">
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="p-4 border-t border-slate-200 space-y-3 bg-slate-50">
          <div className="flex justify-between text-sm">
            <span>Subtotal</span>
            <span>{formatRp(subtotal())}</span>
          </div>
          <div className="flex items-center gap-2">
            <label className="label mb-0 text-xs flex-1">Diskon</label>
            <input type="number" className="input w-32 text-right" value={discount}
              onChange={(e) => setDiscount(Number(e.target.value) || 0)} />
          </div>
          <div className="flex items-center gap-2">
            <label className="label mb-0 text-xs flex-1">Pajak</label>
            <input type="number" className="input w-32 text-right" value={tax}
              onChange={(e) => setTax(Number(e.target.value) || 0)} />
          </div>
          <div className="flex justify-between text-lg font-bold border-t pt-2">
            <span>Total</span>
            <span className="text-brand-700">{formatRp(total())}</span>
          </div>
          <div>
            <label className="label text-xs">Pembayaran</label>
            <select className="input" value={paymentType} onChange={(e) => setPaymentType(e.target.value)}>
              <option value="CASH">Tunai</option>
              <option value="TRANSFER">Transfer</option>
              <option value="QRIS">QRIS</option>
              <option value="CARD">Kartu</option>
            </select>
          </div>
          <div>
            <label className="label text-xs">Bayar</label>
            <input type="number" className="input text-right text-lg font-semibold" value={paid}
              onChange={(e) => setPaid(e.target.value)} placeholder="0" />
            <div className="flex gap-2 mt-2">
              {[total(), 50000, 100000, 200000].filter(v => v > 0).map((v, idx) => (
                <button key={idx} type="button" onClick={() => setPaid(v)}
                  className="flex-1 text-xs border rounded py-1 hover:bg-white">
                  {formatRp(v)}
                </button>
              ))}
            </div>
          </div>
          <div className="flex justify-between text-sm">
            <span>Kembali</span>
            <span className="font-semibold">{formatRp(change)}</span>
          </div>
          <button onClick={checkout} disabled={paying || items.length === 0}
            className="btn-primary w-full text-base py-3">
            {paying ? 'Memproses...' : 'Bayar & Cetak'}
          </button>
        </div>
      </div>

      <Modal
        open={showReceipt}
        onClose={() => setShowReceipt(false)}
        title={`Struk ${lastTrx?.code}`}
        footer={<>
          <button onClick={() => setShowReceipt(false)} className="btn-secondary">Tutup</button>
          <button onClick={() => window.print()} className="btn-primary"><Printer size={16} /> Cetak</button>
        </>}
      >
        {lastTrx && <Receipt trx={lastTrx} />}
      </Modal>
    </div>
  );
}

function Receipt({ trx }) {
  return (
    <div className="font-mono text-sm" id="receipt">
      <div className="text-center border-b pb-2">
        <div className="font-bold text-base">TOKO SAYA</div>
        <div className="text-xs text-slate-500">Alamat toko · No. telp</div>
      </div>
      <div className="text-xs text-slate-600 py-2">
        <div>Kode: {trx.code}</div>
        <div>Waktu: {new Date(trx.createdAt).toLocaleString('id-ID')}</div>
      </div>
      <div className="border-t border-dashed py-2">
        {trx.items.map((it) => (
          <div key={it.id} className="mb-1">
            <div>{it.productName}</div>
            <div className="flex justify-between text-xs">
              <span>{it.quantity} x {formatRp(it.sellPrice)}</span>
              <span>{formatRp(it.subtotal)}</span>
            </div>
          </div>
        ))}
      </div>
      <div className="border-t border-dashed pt-2 space-y-1 text-xs">
        <div className="flex justify-between"><span>Subtotal</span><span>{formatRp(trx.subtotal)}</span></div>
        {trx.discount > 0 && <div className="flex justify-between"><span>Diskon</span><span>-{formatRp(trx.discount)}</span></div>}
        {trx.tax > 0 && <div className="flex justify-between"><span>Pajak</span><span>{formatRp(trx.tax)}</span></div>}
        <div className="flex justify-between font-bold text-sm"><span>TOTAL</span><span>{formatRp(trx.total)}</span></div>
        <div className="flex justify-between"><span>Bayar ({trx.paymentType})</span><span>{formatRp(trx.paid)}</span></div>
        <div className="flex justify-between"><span>Kembali</span><span>{formatRp(trx.change)}</span></div>
      </div>
      <div className="text-center text-xs text-slate-500 mt-3 pt-2 border-t border-dashed">
        Terima kasih, sampai jumpa kembali
      </div>
    </div>
  );
}
