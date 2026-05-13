import { create } from 'zustand';
import { persist } from 'zustand/middleware';

const MAX_HOLDS = 10;

/**
 * Store kasir:
 *  - cart state aktif (items, discount, tax, paymentType, note)
 *  - holds[] = transaksi yang di-pause. Dipersist ke localStorage supaya
 *    tidak hilang saat refresh. Key: "cart-storage". Max 10 hold.
 */
export const useCart = create(
  persist(
    (set, get) => ({
      // ----- active cart -----
      items: [],
      discount: 0,
      tax: 0,
      paymentType: 'CASH',
      note: '',

      // ----- held transactions -----
      holds: [], // { id, label, items, discount, tax, paymentType, note, heldAt }

      // ----- cart mutations -----
      addItem: (product, qty = 1) => {
        const items = [...get().items];
        const idx = items.findIndex((i) => i.id === product.id);
        if (idx >= 0) {
          const newQty = items[idx].quantity + qty;
          if (newQty > product.stock) return false;
          items[idx] = { ...items[idx], quantity: newQty };
        } else {
          if (qty > product.stock) return false;
          items.push({
            id: product.id,
            name: product.name,
            sellPrice: product.sellPrice,
            stock: product.stock,
            quantity: qty,
            unit: product.unit,
            imageThumbUrl: product.imageThumbUrl || null,
          });
        }
        set({ items });
        return true;
      },
      updateQty: (id, qty) => {
        const items = get().items.map((i) =>
          i.id === id ? { ...i, quantity: Math.max(1, Math.min(qty, i.stock)) } : i
        );
        set({ items });
      },
      removeItem: (id) => set({ items: get().items.filter((i) => i.id !== id) }),
      setDiscount: (discount) => set({ discount }),
      setTax: (tax) => set({ tax }),
      setPaymentType: (paymentType) => set({ paymentType }),
      setNote: (note) => set({ note }),
      clear: () => set({ items: [], discount: 0, tax: 0, note: '', paymentType: 'CASH' }),
      subtotal: () => get().items.reduce((s, i) => s + i.sellPrice * i.quantity, 0),
      total: () => Math.max(0, get().subtotal() - get().discount + get().tax),

      // ----- hold / resume -----
      /**
       * Simpan cart aktif ke list hold, lalu clear cart.
       * Return null kalau gagal (cart kosong atau sudah maksimum).
       */
      holdCurrent: (label) => {
        const state = get();
        if (state.items.length === 0) return null;
        if (state.holds.length >= MAX_HOLDS) {
          return { error: `Maksimal ${MAX_HOLDS} transaksi tertahan` };
        }
        const hold = {
          id: `hold-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          label: (label || '').trim() || defaultLabel(state.holds),
          items: state.items,
          discount: state.discount,
          tax: state.tax,
          paymentType: state.paymentType,
          note: state.note,
          heldAt: new Date().toISOString(),
        };
        set({
          holds: [...state.holds, hold],
          items: [], discount: 0, tax: 0, note: '', paymentType: 'CASH',
        });
        return hold;
      },

      /**
       * Resume hold: pindahkan isi hold ke cart aktif, hapus dari holds.
       * Kalau cart aktif sedang ada isinya, cart itu di-hold otomatis (tidak hilang).
       */
      resumeHold: (holdId) => {
        const state = get();
        const hold = state.holds.find((h) => h.id === holdId);
        if (!hold) return false;

        // Kalau cart aktif ada isinya, hold dulu supaya tidak hilang.
        let newHolds = state.holds.filter((h) => h.id !== holdId);
        if (state.items.length > 0 && newHolds.length < MAX_HOLDS) {
          newHolds.push({
            id: `hold-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            label: defaultLabel(newHolds),
            items: state.items,
            discount: state.discount,
            tax: state.tax,
            paymentType: state.paymentType,
            note: state.note,
            heldAt: new Date().toISOString(),
          });
        }

        set({
          items: hold.items,
          discount: hold.discount,
          tax: hold.tax,
          paymentType: hold.paymentType,
          note: hold.note,
          holds: newHolds,
        });
        return true;
      },

      deleteHold: (holdId) => set({
        holds: get().holds.filter((h) => h.id !== holdId),
      }),

      clearAllHolds: () => set({ holds: [] }),
    }),
    {
      name: 'cart-storage',
      // Hanya persist cart + holds. Jangan persist function.
      partialize: (state) => ({
        items: state.items,
        discount: state.discount,
        tax: state.tax,
        paymentType: state.paymentType,
        note: state.note,
        holds: state.holds,
      }),
    }
  )
);

function defaultLabel(holds) {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `Hold #${holds.length + 1} ${hh}:${mm}`;
}
