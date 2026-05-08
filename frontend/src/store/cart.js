import { create } from 'zustand';

export const useCart = create((set, get) => ({
  items: [], // { id, name, sellPrice, stock, quantity, unit }
  discount: 0,
  tax: 0,
  paymentType: 'CASH',
  note: '',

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
  clear: () => set({ items: [], discount: 0, tax: 0, note: '' }),
  subtotal: () => get().items.reduce((s, i) => s + i.sellPrice * i.quantity, 0),
  total: () => Math.max(0, get().subtotal() - get().discount + get().tax),
}));
