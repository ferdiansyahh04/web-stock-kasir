import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search, Plus, Minus, Trash2, ScanLine, ShoppingCart, Printer, Pause, Play,
  X, UserPlus, Award, UserX, CreditCard, Wallet, QrCode, Smartphone,
  Receipt, Sparkles, ChevronRight, ChevronDown,
} from 'lucide-react';
import toast from 'react-hot-toast';
import clsx from 'clsx';
import api, { toastApiError } from '../lib/api';
import { useCart } from '../store/cart';
import { useAuth } from '../store/auth';
import { formatRp } from '../lib/format';
import Modal from '../components/Modal';
import { confirm as confirmDialog } from '../components/ConfirmDialog';
import PaymentConfirmModal from '../components/PaymentConfirmModal';
import ReceiptPrint, { printReceipt } from '../components/ReceiptPrint';

const PAYMENT_OPTIONS = [
  { value: 'CASH',     label: 'Tunai',    icon: Wallet },
  { value: 'TRANSFER', label: 'Transfer', icon: Smartphone },
  { value: 'QRIS',     label: 'QRIS',     icon: QrCode },
  { value: 'CARD',     label: 'Kartu',    icon: CreditCard },
];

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

  // Mobile cart drawer (slide up dari bawah). Di desktop drawer ini hidden,
  // cart panel selalu visible di sisi kanan.
  const [cartOpen, setCartOpen] = useState(false);

  // Modal konfirmasi pembayaran non-tunai (Transfer / QRIS).
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);

  // Customer / loyalty
  const loyaltyOn = Boolean(tenant?.loyaltyEnabled);
  const redeemRate = tenant?.loyaltyRedeemRate || 1;
  const [customer, setCustomer] = useState(null);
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

  // Detect "tipe device" cuma sekali saat mount supaya autofocus barcode
  // tidak otomatis trigger keyboard di HP (mengganggu, kasir biasanya scan
  // pakai bluetooth scanner / kamera). Di desktop tetap auto-focus supaya
  // ergonomi keyboard cepat.
  const isTouch = typeof window !== 'undefined'
    && (window.matchMedia?.('(pointer: coarse)')?.matches || 'ontouchstart' in window);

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
      toastApiError(err, 'Barcode tidak ditemukan');
    }
  };

  const redeemValue = pointsRedeemed * redeemRate;
  const totalAfterRedeem = Math.max(0, total() - redeemValue);
  const change = useMemo(
    () => Math.max(0, Number(paid || 0) - totalAfterRedeem),
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
      toastApiError(err, 'Gagal tambah pelanggan');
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

  const doDeleteHold = async (hold) => {
    const ok = await confirmDialog({
      title: 'Hapus transaksi tertahan?',
      message: `"${hold.label}" akan dihapus permanen dari perangkat ini.`,
      confirmLabel: 'Hapus',
      tone: 'danger',
    });
    if (!ok) return;
    deleteHold(hold.id);
    toast.success('Dihapus');
  };

  // Untuk non-tunai, paid otomatis = total (kasir tidak input nominal manual).
  // Untuk tunai, paid harus >= total.
  const finalize = async (paymentRef = null) => {
    if (paying) return;
    if (items.length === 0) return toast.error('Keranjang kosong');

    const isCash = paymentType === 'CASH';
    const finalPaid = isCash ? Number(paid) : totalAfterRedeem;
    if (isCash && finalPaid < totalAfterRedeem) return toast.error('Bayar kurang');

    setPaying(true);
    try {
      // Idempotency-Key: stabil per checkout-event. Kalau request gagal /
      // network glitch, retry dengan key yg sama → backend tahu ini duplicate
      // dan tidak proses dua kali. UUID v4 (crypto.randomUUID) tersedia di
      // semua browser modern + Node 18+; fallback timestamp+random untuk
      // browser sangat lawas (kasir laptop kentang).
      const idempotencyKey = (
        (typeof crypto !== 'undefined' && crypto.randomUUID && crypto.randomUUID()) ||
        `trx-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`
      );

      const { data } = await api.post('/transactions', {
        items: items.map((i) => ({ productId: i.id, quantity: i.quantity })),
        discount: Number(discount) || 0,
        tax: Number(tax) || 0,
        paid: finalPaid,
        paymentType,
        paymentRef: paymentRef || null,
        note: note || null,
        customerId: customer?.id || null,
        pointsRedeemed: pointsRedeemed || 0,
      }, {
        headers: { 'Idempotency-Key': idempotencyKey },
      });
      setLastTrx(data);
      setShowReceipt(true);
      setPaymentModalOpen(false);
      clear();
      setPaid(0);
      setCustomer(null);
      setPointsRedeemed(0);
      setCartOpen(false);
      load();
    } catch (err) {
      toastApiError(err, 'Gagal transaksi');
    } finally {
      setPaying(false);
    }
  };

  const checkout = () => {
    if (items.length === 0) return toast.error('Keranjang kosong');

    // Untuk Transfer / QRIS, buka modal pembayaran dulu — kasir konfirmasi
    // dana masuk lewat modal, baru transaksi di-submit.
    if (paymentType === 'TRANSFER' || paymentType === 'QRIS') {
      setPaymentModalOpen(true);
      return;
    }

    // Tunai / Kartu (EDC bank, kasir verifikasi sendiri di mesin) → langsung submit.
    finalize(null);
  };

  // Print otomatis begitu struk sudah dirender. Pakai requestAnimationFrame
  // dobel untuk memastikan layout sudah commit, baru kirim ke printer.
  useEffect(() => {
    if (!showReceipt || !lastTrx) return;
    const id = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        printReceipt(tenant?.receiptPaper || '80mm');
      });
    });
    return () => cancelAnimationFrame(id);
  }, [showReceipt, lastTrx, tenant?.receiptPaper]);

  const totalQty = items.reduce((s, i) => s + i.quantity, 0);

  return (
    <div className="flex flex-col lg:flex-row h-[calc(100vh-3.5rem)] bg-surface-muted">
      {/* ============== Produk list ============== */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Scan + search */}
        <div className="bg-surface border-b border-line p-3 lg:p-4 space-y-2.5">
          <form onSubmit={scan} className="flex gap-2">
            <div className="relative flex-1 min-w-0">
              <ScanLine size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-500" />
              <input
                ref={barcodeRef}
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                className="input pl-10 pr-3 sm:pr-16 text-base font-mono"
                placeholder="Scan atau ketik barcode, lalu Enter"
                inputMode="text"
                autoFocus={!isTouch}
              />
              <span className="kbd absolute right-3 top-1/2 -translate-y-1/2 hidden sm:inline-flex">Enter</span>
            </div>
            <button className="btn-primary shrink-0">
              <Plus size={16} /> <span className="hidden sm:inline">Tambah</span>
            </button>
          </form>
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="input pl-9"
              placeholder="Cari nama atau SKU produk..."
            />
          </div>
        </div>

        {/* Product grid */}
        <div className="flex-1 overflow-auto p-3 lg:p-4 pb-24 lg:pb-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-2.5 lg:gap-3">
            {products.map((p) => {
              const inCart = items.find((i) => i.id === p.id);
              const low = p.stock <= (p.minStock || 0) && p.minStock > 0;
              return (
                <button
                  key={p.id}
                  onClick={() => add(p)}
                  className={clsx(
                    'group relative card card-hover p-2.5 text-left transition-all',
                    inCart && 'ring-2 ring-brand-500/60 border-brand-500/30',
                    'active:scale-[0.98]'
                  )}
                >
                  <div className="relative aspect-square bg-gradient-to-br from-surface-muted to-surface rounded-lg mb-2 flex items-center justify-center overflow-hidden">
                    {p.imageThumbUrl ? (
                      <img
                        src={p.imageThumbUrl}
                        alt={p.name}
                        className="absolute inset-0 w-full h-full object-cover"
                        loading="lazy"
                        draggable={false}
                      />
                    ) : (
                      <ShoppingCart size={28} className="text-ink-faint/60 group-hover:text-brand-500 transition" />
                    )}
                    {inCart && (
                      <div className="absolute top-1.5 right-1.5 min-w-[22px] h-5 px-1.5 rounded-full bg-brand-600 text-white text-[11px] font-bold flex items-center justify-center shadow-soft">
                        {inCart.quantity}
                      </div>
                    )}
                    {low && (
                      <div className="absolute bottom-1 left-1 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/90 text-white font-semibold uppercase tracking-wide">
                        Stok rendah
                      </div>
                    )}
                  </div>
                  <div className="font-medium text-sm line-clamp-2 min-h-[2.5rem] text-ink">{p.name}</div>
                  <div className="flex items-center justify-between mt-1.5">
                    <span className="text-[11px] text-ink-faint tnum">
                      Stok: {p.stock} {p.unit}
                    </span>
                  </div>
                  <div className="font-bold text-brand-700 dark:text-brand-300 mt-0.5 tnum">
                    {formatRp(p.sellPrice)}
                  </div>
                </button>
              );
            })}
          </div>
          {products.length === 0 && (
            <div className="text-center py-20 text-ink-faint">
              <div className="w-16 h-16 rounded-2xl bg-surface mx-auto mb-3 flex items-center justify-center border border-line">
                <Search size={24} />
              </div>
              <div className="text-sm">Tidak ada produk yang cocok</div>
              <div className="text-xs mt-1">Coba kata kunci lain atau scan barcode</div>
            </div>
          )}
        </div>
      </div>

      {/* ============== Cart panel ============== */}
      {/* Mobile floating bar — terlihat hanya kalau drawer tertutup, supaya
          kasir bisa pindah ke checkout dengan satu tap. */}
      {!cartOpen && items.length > 0 && (
        <div className="lg:hidden fixed bottom-0 left-0 right-0 z-30 p-3 pointer-events-none">
          <button
            onClick={() => setCartOpen(true)}
            className="pointer-events-auto w-full flex items-center gap-3 px-4 py-3 rounded-2xl bg-gradient-to-r from-brand-500 to-brand-700 text-white shadow-glow active:scale-[0.99] transition"
          >
            <div className="relative">
              <ShoppingCart size={20} />
              <span className="absolute -top-1.5 -right-2 min-w-[18px] h-[18px] px-1 rounded-full bg-white text-brand-700 text-[10px] font-bold flex items-center justify-center">
                {totalQty}
              </span>
            </div>
            <div className="flex-1 text-left">
              <div className="text-[11px] uppercase tracking-wider opacity-90">
                {items.length} produk · {totalQty} item
              </div>
              <div className="font-bold tnum">{formatRp(totalAfterRedeem)}</div>
            </div>
            <ChevronRight size={20} />
          </button>
        </div>
      )}

      {/* Mobile backdrop saat drawer terbuka */}
      {cartOpen && (
        <div
          onClick={() => setCartOpen(false)}
          className="lg:hidden fixed inset-0 bg-black/60 backdrop-blur-sm z-30 animate-fade-in"
        />
      )}

      <div className={clsx(
        // Desktop: panel statis di sisi kanan.
        'lg:relative lg:flex lg:w-[420px] xl:w-[440px] lg:max-w-[440px]',
        // Mobile: bottom-sheet drawer yang slide up dari bawah.
        'fixed lg:static inset-x-0 bottom-0 z-40 lg:z-auto',
        'h-[88vh] lg:h-auto max-h-[88vh] lg:max-h-none',
        'rounded-t-2xl lg:rounded-none',
        'bg-surface border-t lg:border-t-0 border-l-0 lg:border-l border-line',
        'flex flex-col',
        'transition-transform duration-300 ease-out lg:transition-none',
        cartOpen ? 'translate-y-0' : 'translate-y-full lg:translate-y-0',
        'shadow-[0_-12px_32px_-12px_rgba(15,23,42,0.18)] lg:shadow-none',
      )}>
        {/* Drag handle untuk mobile */}
        <button
          onClick={() => setCartOpen(false)}
          className="lg:hidden mx-auto mt-2 mb-1 p-1.5"
          aria-label="Tutup keranjang"
        >
          <span className="block w-10 h-1 rounded-full bg-ink-faint/40" />
        </button>

        <div className="p-3 lg:p-4 border-b border-line flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-brand-500/15 text-brand-700 dark:text-brand-300 flex items-center justify-center">
              <ShoppingCart size={17} />
            </div>
            <div>
              <h2 className="font-semibold text-ink tracking-tight leading-tight">Keranjang</h2>
              <div className="text-xs text-ink-faint tnum">
                {items.length} produk · {totalQty} item
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {holds.length > 0 && (
              <button
                onClick={() => setHoldsOpen(true)}
                className="text-xs px-2.5 py-1.5 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25 font-semibold flex items-center gap-1.5 transition"
                title="Lihat transaksi yang ditahan"
              >
                <Pause size={12} /> {holds.length} tertahan
              </button>
            )}
            {items.length > 0 && (
              <button
                onClick={clear}
                className="text-xs px-2 py-1.5 rounded-lg text-rose-600 hover:bg-rose-500/10 font-medium transition"
                title="Kosongkan keranjang"
              >
                Bersihkan
              </button>
            )}
            <button
              onClick={() => setCartOpen(false)}
              className="lg:hidden p-1.5 rounded-lg hover:bg-surface-muted text-ink-muted"
              aria-label="Tutup"
            >
              <ChevronDown size={18} />
            </button>
          </div>
        </div>

        {/* Cart items list */}
        <div className="flex-1 overflow-auto">
          {items.length === 0 && (
            <div className="text-center py-16 px-6 text-ink-faint">
              <div className="w-14 h-14 rounded-2xl bg-surface-muted mx-auto mb-3 flex items-center justify-center">
                <ShoppingCart size={24} />
              </div>
              <p className="text-sm font-medium text-ink-muted">Keranjang kosong</p>
              <p className="text-xs mt-1">Scan barcode atau klik produk untuk mulai.</p>
            </div>
          )}
          {items.map((i) => (
            <div key={i.id} className="p-3.5 border-b border-line/70 flex gap-3 hover:bg-surface-muted/50 transition">
              {i.imageThumbUrl ? (
                <img
                  src={i.imageThumbUrl}
                  alt=""
                  className="w-12 h-12 rounded-lg object-cover border border-line shrink-0"
                  loading="lazy"
                />
              ) : (
                <div className="w-12 h-12 rounded-lg bg-surface-muted border border-line flex items-center justify-center text-ink-faint shrink-0">
                  <ShoppingCart size={16} />
                </div>
              )}
              <div className="flex-1 min-w-0">
                <div className="font-medium text-sm line-clamp-1 text-ink">{i.name}</div>
                <div className="text-xs text-ink-muted tnum">
                  {formatRp(i.sellPrice)} / {i.unit}
                </div>
                <div className="flex items-center gap-1.5 mt-2">
                  <button
                    onClick={() => updateQty(i.id, i.quantity - 1)}
                    className="w-7 h-7 rounded-lg border border-line bg-surface hover:bg-surface-muted flex items-center justify-center text-ink-muted hover:text-ink transition"
                  >
                    <Minus size={14} />
                  </button>
                  <input
                    value={i.quantity}
                    onChange={(e) => updateQty(i.id, parseInt(e.target.value) || 1)}
                    className="w-14 text-center border border-line rounded-lg py-1 text-sm bg-surface tnum font-semibold"
                  />
                  <button
                    onClick={() => updateQty(i.id, i.quantity + 1)}
                    className="w-7 h-7 rounded-lg border border-line bg-surface hover:bg-surface-muted flex items-center justify-center text-ink-muted hover:text-ink transition"
                  >
                    <Plus size={14} />
                  </button>
                </div>
              </div>
              <div className="flex flex-col items-end justify-between">
                <div className="font-semibold tnum text-ink">{formatRp(i.sellPrice * i.quantity)}</div>
                <button
                  onClick={() => removeItem(i.id)}
                  className="text-rose-500 hover:text-rose-600 p-1 rounded hover:bg-rose-500/10 transition"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Cart footer — totals + pay */}
        <div className="border-t border-line bg-surface-muted/60">
          {/* Customer picker */}
          <div className="p-3 pb-0">
            <div className="bg-surface rounded-xl border border-line p-2">
              {customer ? (
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-gradient-to-br from-brand-400 to-brand-600 text-white text-xs font-bold flex items-center justify-center">
                    {customer.name[0]?.toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold truncate">{customer.name}</div>
                    <div className="text-xs text-ink-muted flex items-center gap-2">
                      <span className="font-mono">{customer.phone}</span>
                      {loyaltyOn && (
                        <span className="text-amber-600 dark:text-amber-400 flex items-center gap-0.5 font-semibold">
                          <Award size={11} /> {customer.totalPoints}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={clearCustomer}
                    className="p-1.5 hover:bg-surface-muted rounded text-ink-faint hover:text-rose-600 transition"
                    title="Hapus pilihan"
                  >
                    <UserX size={14} />
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setCustomerOpen(true)}
                  className="w-full flex items-center gap-2 text-sm text-ink-muted hover:text-ink py-1.5 px-1 transition"
                >
                  <UserPlus size={14} /> Pilih Pelanggan (opsional)
                </button>
              )}
            </div>
          </div>

          <div className="p-3 space-y-2.5">
            <div className="flex justify-between text-sm text-ink-muted">
              <span>Subtotal</span>
              <span className="tnum">{formatRp(subtotal())}</span>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs text-ink-muted flex-1">Diskon</label>
              <input
                type="number"
                className="input w-32 text-right tnum"
                value={discount}
                onChange={(e) => setDiscount(Number(e.target.value) || 0)}
              />
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs text-ink-muted flex-1">Pajak</label>
              <input
                type="number"
                className="input w-32 text-right tnum"
                value={tax}
                onChange={(e) => setTax(Number(e.target.value) || 0)}
              />
            </div>

            {/* Redeem poin */}
            {loyaltyOn && customer && customer.totalPoints > 0 && (
              <div className="flex items-center gap-2 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-2">
                <label className="text-xs flex-1 flex items-center gap-1 text-amber-700 dark:text-amber-300 font-semibold">
                  <Award size={12} /> Tukar Poin ({customer.totalPoints})
                </label>
                <input
                  type="number"
                  className="input w-24 text-right tnum"
                  min="0"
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
              <div className="flex justify-between text-sm text-amber-600 dark:text-amber-400 font-medium">
                <span>Potongan Poin</span>
                <span className="tnum">-{formatRp(redeemValue)}</span>
              </div>
            )}

            {/* TOTAL hero */}
            <div className="mt-2 p-3 rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-glow">
              <div className="flex items-center justify-between">
                <span className="text-xs uppercase tracking-wider opacity-90">Total Tagihan</span>
                <Receipt size={14} className="opacity-90" />
              </div>
              <div className="text-2xl font-bold tnum mt-0.5">{formatRp(totalAfterRedeem)}</div>
            </div>

            {/* Payment method picker */}
            <div>
              <label className="text-xs text-ink-muted">Metode Pembayaran</label>
              <div className="grid grid-cols-4 gap-1.5 mt-1.5">
                {PAYMENT_OPTIONS.map((opt) => {
                  const active = paymentType === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setPaymentType(opt.value)}
                      className={clsx(
                        'flex flex-col items-center justify-center gap-1 py-2 rounded-lg border text-[11px] font-medium transition',
                        active
                          ? 'bg-brand-500/15 border-brand-500/60 text-brand-700 dark:text-brand-300 shadow-soft'
                          : 'bg-surface border-line text-ink-muted hover:text-ink hover:border-line-strong'
                      )}
                    >
                      <opt.icon size={16} />
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Paid + quick amounts — cuma muncul di mode Tunai.
                Non-tunai (Transfer/QRIS/Kartu) tidak butuh input nominal, sudah
                otomatis = total saat klik "Lanjut". */}
            {paymentType === 'CASH' && (
              <div>
                <label className="text-xs text-ink-muted">Bayar Tunai</label>
                <input
                  type="number"
                  className="input text-right text-lg font-bold tnum"
                  value={paid}
                  onChange={(e) => setPaid(e.target.value)}
                  placeholder="0"
                />
                <div className="flex gap-1.5 mt-1.5">
                  {[totalAfterRedeem, 50000, 100000, 200000].filter((v) => v > 0).map((v, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setPaid(v)}
                      className="flex-1 text-[11px] font-semibold rounded-lg border border-line bg-surface py-1.5 hover:bg-brand-500/10 hover:border-brand-500/40 hover:text-brand-700 dark:hover:text-brand-300 transition tnum"
                    >
                      {formatRp(v)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Kembalian cuma relevan untuk tunai */}
            {paymentType === 'CASH' && (
              <div className="flex justify-between text-sm pt-1">
                <span className="text-ink-muted">Kembalian</span>
                <span className={clsx(
                  'font-bold tnum',
                  change > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-ink'
                )}>
                  {formatRp(change)}
                </span>
              </div>
            )}

            {/* Hint untuk metode non-tunai */}
            {paymentType !== 'CASH' && (
              <div className="flex items-start gap-2 text-xs text-ink-muted bg-surface rounded-lg p-2.5 border border-line">
                <span className="shrink-0">💡</span>
                <span>
                  {paymentType === 'TRANSFER' && 'Klik "Lanjut" untuk tampilkan rekening tujuan ke pembeli. Konfirmasi setelah dana masuk.'}
                  {paymentType === 'QRIS' && 'Klik "Lanjut" untuk tampilkan QR ke pembeli. Konfirmasi setelah notif masuk.'}
                  {paymentType === 'CARD' && 'Proses di mesin EDC bank. Klik "Lanjut" setelah pembayaran sukses di EDC.'}
                </span>
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <button
                onClick={() => {
                  if (items.length === 0) return toast.error('Keranjang kosong');
                  setHoldLabelOpen(true);
                }}
                disabled={items.length === 0}
                className="btn-secondary !border-amber-500/40 !bg-amber-500/10 !text-amber-700 dark:!text-amber-300 hover:!bg-amber-500/15 px-4"
              >
                <Pause size={16} /> Tahan
              </button>
              <button
                onClick={checkout}
                disabled={
                  paying || items.length === 0
                  || (paymentType === 'CASH' && Number(paid) < totalAfterRedeem)
                }
                className="btn-primary flex-1 text-base py-3"
              >
                {paying ? (
                  <>
                    <Sparkles size={16} className="animate-pulse" />
                    Memproses...
                  </>
                ) : paymentType === 'CASH' ? (
                  <>
                    <Printer size={16} /> Bayar & Cetak
                  </>
                ) : (
                  <>
                    <ChevronRight size={16} /> Lanjut Pembayaran
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Modals tidak diubah banyak */}
      <Modal
        open={showReceipt}
        onClose={() => setShowReceipt(false)}
        title={`Struk ${lastTrx?.code}`}
        footer={
          <>
            <button onClick={() => setShowReceipt(false)} className="btn-secondary">Tutup</button>
            <button onClick={() => printReceipt(tenant?.receiptPaper || '80mm')} className="btn-primary">
              <Printer size={16} /> Cetak Ulang
            </button>
          </>
        }
      >
        {lastTrx && <ReceiptPrint trx={lastTrx} tenant={tenant} />}
      </Modal>

      <Modal
        open={holdLabelOpen}
        onClose={() => setHoldLabelOpen(false)}
        title="Tahan Transaksi"
        size="sm"
        footer={
          <>
            <button onClick={() => setHoldLabelOpen(false)} className="btn-secondary">Batal</button>
            <button onClick={() => doHold(holdLabel)} className="btn-primary">
              <Pause size={14} /> Tahan
            </button>
          </>
        }
      >
        <label className="label">Nama/Label (opsional)</label>
        <input
          className="input"
          value={holdLabel}
          onChange={(e) => setHoldLabel(e.target.value)}
          placeholder="Contoh: Meja 3, Pak Budi, ambil uang..."
          autoFocus
          onKeyDown={(e) => { if (e.key === 'Enter') doHold(holdLabel); }}
        />
        <p className="text-xs text-ink-muted mt-2">
          Disimpan sementara di perangkat ini. {items.length} item dengan total {formatRp(total())} akan ditahan.
        </p>
      </Modal>

      <Modal
        open={holdsOpen}
        onClose={() => setHoldsOpen(false)}
        title={`Transaksi Tertahan (${holds.length})`}
        size="lg"
        footer={<button onClick={() => setHoldsOpen(false)} className="btn-secondary">Tutup</button>}
      >
        {holds.length === 0 ? (
          <div className="text-center py-8 text-ink-faint">Tidak ada transaksi yang ditahan</div>
        ) : (
          <div className="space-y-2">
            {holds.map((h) => {
              const sub = h.items.reduce((s, i) => s + i.sellPrice * i.quantity, 0);
              const tot = Math.max(0, sub - h.discount + h.tax);
              const totalQty = h.items.reduce((s, i) => s + i.quantity, 0);
              const heldTime = new Date(h.heldAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
              return (
                <div key={h.id} className="border border-line rounded-xl p-4 flex items-center gap-3 hover:bg-surface-muted/60 transition">
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-ink">{h.label}</div>
                    <div className="text-xs text-ink-muted mt-0.5">
                      Ditahan jam {heldTime} · {h.items.length} produk, {totalQty} item
                    </div>
                    <div className="text-sm text-ink-muted mt-1 truncate">
                      {h.items.slice(0, 3).map((i) => i.name).join(', ')}
                      {h.items.length > 3 && ` +${h.items.length - 3} lainnya`}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold text-brand-700 dark:text-brand-300 tnum">{formatRp(tot)}</div>
                  </div>
                  <div className="flex gap-1">
                    <button onClick={() => doResume(h.id)} className="btn-primary btn-sm">
                      <Play size={12} /> Lanjutkan
                    </button>
                    <button
                      onClick={() => doDeleteHold(h)}
                      className="p-2 hover:bg-rose-500/10 text-rose-600 rounded-lg transition"
                      title="Hapus"
                    >
                      <X size={16} />
                    </button>
                  </div>
                </div>
              );
            })}
            {items.length > 0 && (
              <div className="text-xs text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg p-2.5 mt-3">
                💡 Saat klik <b>Lanjutkan</b>, keranjang aktif akan otomatis ditahan supaya tidak hilang.
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={customerOpen}
        onClose={() => setCustomerOpen(false)}
        title="Pilih Pelanggan"
        size="md"
        footer={
          <>
            <button onClick={() => setCustomerOpen(false)} className="btn-secondary">Batal</button>
            <button
              onClick={() => {
                setQuickAdd({ name: '', phone: customerQuery });
                setQuickAddOpen(true);
                setCustomerOpen(false);
              }}
              className="btn-primary"
            >
              <UserPlus size={14} /> Tambah Baru
            </button>
          </>
        }
      >
        <div>
          <div className="relative mb-3">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint" />
            <input
              className="input pl-9"
              placeholder="Cari nama atau nomor HP..."
              value={customerQuery}
              onChange={(e) => setCustomerQuery(e.target.value)}
              autoFocus
            />
          </div>
          <div className="max-h-80 overflow-y-auto divide-y divide-line border border-line rounded-xl">
            {customerResults.length === 0 && (
              <div className="text-center py-8 text-sm text-ink-faint">
                {customerQuery ? 'Tidak ditemukan. Klik "Tambah Baru" untuk daftarkan.' : 'Ketik untuk cari'}
              </div>
            )}
            {customerResults.map((c) => (
              <button
                key={c.id}
                onClick={() => pickCustomer(c)}
                className="w-full text-left p-3 hover:bg-brand-500/5 flex items-center gap-3 transition"
              >
                <div className="w-9 h-9 rounded-full bg-gradient-to-br from-brand-400 to-brand-600 text-white text-sm font-bold flex items-center justify-center">
                  {c.name[0]?.toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-medium truncate text-ink">{c.name}</div>
                  <div className="text-xs text-ink-muted font-mono">{c.phone}</div>
                </div>
                {loyaltyOn && (
                  <div className="text-right">
                    <div className="text-xs text-ink-faint">poin</div>
                    <div className="font-bold text-amber-600 dark:text-amber-400 tnum">{c.totalPoints}</div>
                  </div>
                )}
              </button>
            ))}
          </div>
        </div>
      </Modal>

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
            <input
              className="input"
              value={quickAdd.name}
              onChange={(e) => setQuickAdd({ ...quickAdd, name: e.target.value })}
              required
              autoFocus
            />
          </div>
          <div>
            <label className="label">No HP</label>
            <input
              className="input"
              value={quickAdd.phone}
              onChange={(e) => setQuickAdd({ ...quickAdd, phone: e.target.value })}
              placeholder="08123456789"
              required
            />
          </div>
          <p className="text-xs text-ink-muted">
            Untuk data lengkap (alamat, email) edit dari menu Pelanggan.
          </p>
        </form>
      </Modal>

      {/* Modal pembayaran non-tunai (Transfer / QRIS) */}
      <PaymentConfirmModal
        open={paymentModalOpen}
        onClose={() => setPaymentModalOpen(false)}
        onConfirm={(ref) => finalize(ref)}
        paymentType={paymentType}
        total={totalAfterRedeem}
        tenant={tenant}
      />
    </div>
  );
}
