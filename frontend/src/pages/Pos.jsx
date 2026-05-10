import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, Plus, Minus, Trash2, ScanLine, ShoppingCart, Printer, Pause, Play, X, UserPlus, Award, UserX } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../lib/api';
import { useCart } from '../store/cart';
import { useAuth } from '../store/auth';
import { formatRp } from '../lib/format';
import Modal from '../components/Modal';
import ReceiptPrint, { printReceipt } from '../components/ReceiptPrint';

export default function Pos() {
  const tenant = useAuth((s) => s.tenant);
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
    holds, holdCurrent, resumeHold, deleteHold,
  } = useCart();

  const [paid, setPaid] = useState(0);
  const [holdsOpen, setHoldsOpen] = useState(false);
  const [holdLabelOpen, setHoldLabelOpen] = useState(false);
  const [holdLabel, setHoldLabel] = useState('');

  // Customer / loyalty
  const loyaltyOn = Boolean(tenant?.loyaltyEnabled);
  const redeemRate = tenant?.loyaltyRedeemRate || 1;
  const [customer, setCustomer] = useState(null); // { id, name, phone, totalPoints }
  const [customerOpen, setCustomerOpen] = useState(false);
  const [customerQuery, setCustomerQuery] = useState('');
  const [customerResults, setCustomerResults] = useState([]);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAdd, setQuickAdd] = useState({ name: '', phone: '' });
  const [pointsRedeemed, setPointsRedeemed] = useState(0);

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

  // Redeem value = poin * redeemRate (rupiah dikurangkan dari total)
  const redeemValue = pointsRedeemed * redeemRate;
  const totalAfterRedeem = Math.max(0, total() - redeemValue);
  const change = useMemo(
    () => Math.max(0, Number(paid || 0) - totalAfterRedeem),
    [paid, items, discount, tax, pointsRedeemed, redeemRate]
  );

  // Search customer debounced
  useEffect(() => {
    if (!customerOpen) return;
    const t = setTimeout(() => {
      const qs = customerQuery.trim();
      api.get('/customers', { params: { q: qs || undefined, limit: 20 } })
        .then((r) => setCustomerResults(r.data))
        .catch(() => setCustomerResults([]));
    }, 250);
    return () => clearTimeout(t);
  }, [customerQuery, customerOpen]);

  const pickCustomer = (c) => {
    setCustomer(c);
    setCustomerOpen(false);
    setCustomerQuery('');
    setPointsRedeemed(0);
    toast.success(`Pelanggan: ${c.name}`);
  };

  const clearCustomer = () => {
    setCustomer(null);
    setPointsRedeemed(0);
  };

  const submitQuickAdd = async (e) => {
    e.preventDefault();
    try {
      const { data } = await api.post('/customers', {
        name: quickAdd.name.trim(),
        phone: quickAdd.phone.trim(),
      });
      setQuickAdd({ name: '', phone: '' });
      setQuickAddOpen(false);
      pickCustomer(data);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal tambah pelanggan');
    }
  };

  const doHold = (label) => {
    const result = holdCurrent(label);
    if (result?.error) return toast.error(result.error);
    if (!result) return toast.error('Keranjang kosong');
    toast.success(`Transaksi "${result.label}" ditahan`);
    setPaid(0);
    setHoldLabel('');
    setHoldLabelOpen(false);
  };

  const doResume = (holdId) => {
    if (resumeHold(holdId)) {
      toast.success('Transaksi dilanjutkan');
      setHoldsOpen(false);
      setPaid(0);
    }
  };

  const doDeleteHold = (hold) => {
    if (!confirm(`Hapus transaksi tertahan "${hold.label}"?`)) return;
    deleteHold(hold.id);
    toast.success('Dihapus');
  };

  const checkout = async () => {
    if (items.length === 0) return toast.error('Keranjang kosong');
    if (Number(paid) < totalAfterRedeem) return toast.error('Bayar kurang');
    setPaying(true);
    try {
      const { data } = await api.post('/transactions', {
        items: items.map((i) => ({ productId: i.id, quantity: i.quantity })),
        discount: Number(discount) || 0,
        tax: Number(tax) || 0,
        paid: Number(paid),
        paymentType,
        note: note || null,
        customerId: customer?.id || null,
        pointsRedeemed: pointsRedeemed || 0,
      });
      setLastTrx(data);
      setShowReceipt(true);
      clear();
      setPaid(0);
      setCustomer(null);
      setPointsRedeemed(0);
      load();

      // Auto-print setelah 1 detik (user bisa dismiss dulu kalau mau)
      setTimeout(() => {
        printReceipt(tenant?.receiptPaper || '80mm');
      }, 500);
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
          <div className="flex items-center gap-2">
            {holds.length > 0 && (
              <button onClick={() => setHoldsOpen(true)}
                className="text-xs px-2 py-1 rounded-full bg-amber-100 text-amber-800 hover:bg-amber-200 font-semibold flex items-center gap-1"
                title="Lihat transaksi yang ditahan">
                <Pause size={12} /> {holds.length} tertahan
              </button>
            )}
            {items.length > 0 && (
              <button onClick={clear} className="text-xs text-red-600 hover:underline">Kosongkan</button>
            )}
          </div>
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
          {/* Customer picker */}
          <div className="bg-white rounded-lg border border-slate-200 p-2">
            {customer ? (
              <div className="flex items-center gap-2">
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold truncate">{customer.name}</div>
                  <div className="text-xs text-slate-500 flex items-center gap-2">
                    <span className="font-mono">{customer.phone}</span>
                    {loyaltyOn && (
                      <span className="text-amber-700 flex items-center gap-1">
                        <Award size={12} /> {customer.totalPoints} poin
                      </span>
                    )}
                  </div>
                </div>
                <button onClick={clearCustomer} className="p-1.5 hover:bg-slate-100 rounded text-slate-400 hover:text-red-600"
                  title="Hapus pilihan">
                  <UserX size={14} />
                </button>
              </div>
            ) : (
              <button onClick={() => setCustomerOpen(true)}
                className="w-full flex items-center gap-2 text-sm text-slate-500 hover:text-slate-700 py-1">
                <UserPlus size={14} /> Pilih Pelanggan (opsional)
              </button>
            )}
          </div>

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

          {/* Redeem poin */}
          {loyaltyOn && customer && customer.totalPoints > 0 && (
            <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 rounded px-2 py-2">
              <label className="label mb-0 text-xs flex-1 flex items-center gap-1 text-amber-800">
                <Award size={12} /> Tukar Poin ({customer.totalPoints} tersedia)
              </label>
              <input type="number" className="input w-24 text-right" min="0"
                max={Math.min(customer.totalPoints, Math.floor(total() / redeemRate))}
                value={pointsRedeemed}
                onChange={(e) => {
                  const p = Math.max(0, Math.min(
                    customer.totalPoints,
                    Math.floor(total() / redeemRate),
                    parseInt(e.target.value) || 0
                  ));
                  setPointsRedeemed(p);
                }}
              />
            </div>
          )}
          {pointsRedeemed > 0 && (
            <div className="flex justify-between text-sm text-amber-700">
              <span>- Potongan Poin</span>
              <span>-{formatRp(redeemValue)}</span>
            </div>
          )}

          <div className="flex justify-between text-lg font-bold border-t pt-2">
            <span>Total</span>
            <span className="text-brand-700">{formatRp(totalAfterRedeem)}</span>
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
              {[totalAfterRedeem, 50000, 100000, 200000].filter(v => v > 0).map((v, idx) => (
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
          <div className="flex gap-2">
            <button onClick={() => {
              if (items.length === 0) return toast.error('Keranjang kosong');
              setHoldLabelOpen(true);
            }} disabled={items.length === 0}
              className="flex-shrink-0 btn-secondary text-amber-700 border-amber-300 hover:bg-amber-50 px-4">
              <Pause size={16} /> Tahan
            </button>
            <button onClick={checkout} disabled={paying || items.length === 0}
              className="btn-primary flex-1 text-base py-3">
              {paying ? 'Memproses...' : 'Bayar & Cetak'}
            </button>
          </div>
        </div>
      </div>

      <Modal
        open={showReceipt}
        onClose={() => setShowReceipt(false)}
        title={`Struk ${lastTrx?.code}`}
        footer={<>
          <button onClick={() => setShowReceipt(false)} className="btn-secondary">Tutup</button>
          <button onClick={() => printReceipt(tenant?.receiptPaper || '80mm')} className="btn-primary">
            <Printer size={16} /> Cetak Ulang
          </button>
        </>}
      >
        {lastTrx && <ReceiptPrint trx={lastTrx} tenant={tenant} />}
      </Modal>

      {/* Modal: label hold */}
      <Modal
        open={holdLabelOpen}
        onClose={() => setHoldLabelOpen(false)}
        title="Tahan Transaksi"
        size="sm"
        footer={<>
          <button onClick={() => setHoldLabelOpen(false)} className="btn-secondary">Batal</button>
          <button onClick={() => doHold(holdLabel)} className="btn-primary">
            <Pause size={14} /> Tahan
          </button>
        </>}
      >
        <label className="label">Nama/Label (opsional)</label>
        <input className="input" value={holdLabel} onChange={(e) => setHoldLabel(e.target.value)}
          placeholder="Contoh: Meja 3, Pak Budi, ambil uang..." autoFocus
          onKeyDown={(e) => { if (e.key === 'Enter') doHold(holdLabel); }} />
        <p className="text-xs text-slate-500 mt-2">
          Transaksi akan disimpan sementara di perangkat ini. {items.length} item dengan total {formatRp(total())} akan ditahan.
        </p>
      </Modal>

      {/* Modal: daftar transaksi yang ditahan */}
      <Modal
        open={holdsOpen}
        onClose={() => setHoldsOpen(false)}
        title={`Transaksi Tertahan (${holds.length})`}
        size="lg"
        footer={
          <button onClick={() => setHoldsOpen(false)} className="btn-secondary">Tutup</button>
        }
      >
        {holds.length === 0 ? (
          <div className="text-center py-8 text-slate-400">Tidak ada transaksi yang ditahan</div>
        ) : (
          <div className="space-y-2">
            {holds.map((h) => {
              const sub = h.items.reduce((s, i) => s + i.sellPrice * i.quantity, 0);
              const tot = Math.max(0, sub - h.discount + h.tax);
              const totalQty = h.items.reduce((s, i) => s + i.quantity, 0);
              const heldTime = new Date(h.heldAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
              return (
                <div key={h.id} className="border rounded-lg p-4 flex items-center gap-3 hover:bg-slate-50">
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-slate-800">{h.label}</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      Ditahan jam {heldTime} · {h.items.length} produk, {totalQty} item
                    </div>
                    <div className="text-sm text-slate-600 mt-1 truncate">
                      {h.items.slice(0, 3).map((i) => i.name).join(', ')}
                      {h.items.length > 3 && ` +${h.items.length - 3} lainnya`}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold text-brand-700">{formatRp(tot)}</div>
                  </div>
                  <div className="flex gap-1">
                    <button onClick={() => doResume(h.id)} className="btn-primary text-sm">
                      <Play size={14} /> Lanjutkan
                    </button>
                    <button onClick={() => doDeleteHold(h)}
                      className="p-2 hover:bg-red-50 text-red-600 rounded" title="Hapus">
                      <X size={16} />
                    </button>
                  </div>
                </div>
              );
            })}
            {items.length > 0 && (
              <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded p-2 mt-3">
                💡 Saat kamu klik <b>Lanjutkan</b>, keranjang aktif saat ini akan otomatis ditahan supaya tidak hilang.
              </div>
            )}
          </div>
        )}
      </Modal>
      {/* Modal: customer picker */}
      <Modal
        open={customerOpen}
        onClose={() => setCustomerOpen(false)}
        title="Pilih Pelanggan"
        size="md"
        footer={
          <>
            <button onClick={() => setCustomerOpen(false)} className="btn-secondary">Batal</button>
            <button onClick={() => { setQuickAdd({ name: '', phone: customerQuery }); setQuickAddOpen(true); setCustomerOpen(false); }}
              className="btn-primary">
              <UserPlus size={14} /> Tambah Baru
            </button>
          </>
        }
      >
        <div>
          <div className="relative mb-3">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input className="input pl-9" placeholder="Cari nama atau nomor HP..."
              value={customerQuery} onChange={(e) => setCustomerQuery(e.target.value)} autoFocus />
          </div>
          <div className="max-h-80 overflow-y-auto divide-y border rounded">
            {customerResults.length === 0 && (
              <div className="text-center py-8 text-sm text-slate-400">
                {customerQuery ? 'Tidak ditemukan. Klik "Tambah Baru" untuk daftarkan.' : 'Ketik untuk cari'}
              </div>
            )}
            {customerResults.map((c) => (
              <button key={c.id} onClick={() => pickCustomer(c)}
                className="w-full text-left p-3 hover:bg-brand-50 flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <div className="font-medium truncate">{c.name}</div>
                  <div className="text-xs text-slate-500 font-mono">{c.phone}</div>
                </div>
                {loyaltyOn && (
                  <div className="text-right">
                    <div className="text-xs text-slate-400">poin</div>
                    <div className="font-bold text-amber-700">{c.totalPoints}</div>
                  </div>
                )}
              </button>
            ))}
          </div>
        </div>
      </Modal>

      {/* Modal: quick add customer */}
      <Modal
        open={quickAddOpen}
        onClose={() => setQuickAddOpen(false)}
        title="Tambah Pelanggan Baru"
        size="sm"
        footer={
          <>
            <button onClick={() => setQuickAddOpen(false)} className="btn-secondary">Batal</button>
            <button onClick={submitQuickAdd} className="btn-primary">Simpan & Pilih</button>
          </>
        }
      >
        <form onSubmit={submitQuickAdd} className="space-y-3">
          <div>
            <label className="label">Nama</label>
            <input className="input" value={quickAdd.name}
              onChange={(e) => setQuickAdd({ ...quickAdd, name: e.target.value })} required autoFocus />
          </div>
          <div>
            <label className="label">No HP</label>
            <input className="input" value={quickAdd.phone}
              onChange={(e) => setQuickAdd({ ...quickAdd, phone: e.target.value })}
              placeholder="08123456789" required />
          </div>
          <p className="text-xs text-slate-500">Untuk data lengkap (alamat, email) edit dari menu Pelanggan.</p>
        </form>
      </Modal>
    </div>
  );
}
