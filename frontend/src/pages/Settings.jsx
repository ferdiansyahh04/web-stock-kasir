import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Save } from 'lucide-react';
import api from '../lib/api';
import PageHeader from '../components/PageHeader';
import ReceiptPrint from '../components/ReceiptPrint';
import { useAuth } from '../store/auth';

export default function Settings() {
  const { tenant, setTenant } = useAuth();
  const [form, setForm] = useState({
    name: '',
    contactEmail: '',
    contactPhone: '',
    receiptAddress: '',
    receiptPhone: '',
    receiptFooter: '',
    receiptPaper: '80mm',
    loyaltyEnabled: false,
    loyaltyEarnRate: 1000,
    loyaltyRedeemRate: 1,
  });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setLoading(true);
    api.get('/tenant')
      .then((r) => {
        const t = r.data;
        setForm({
          name: t.name || '',
          contactEmail: t.contactEmail || '',
          contactPhone: t.contactPhone || '',
          receiptAddress: t.receiptAddress || '',
          receiptPhone: t.receiptPhone || '',
          receiptFooter: t.receiptFooter || '',
          receiptPaper: t.receiptPaper || '80mm',
          loyaltyEnabled: !!t.loyaltyEnabled,
          loyaltyEarnRate: t.loyaltyEarnRate || 1000,
          loyaltyRedeemRate: t.loyaltyRedeemRate || 1,
        });
      })
      .catch(() => toast.error('Gagal memuat pengaturan'))
      .finally(() => setLoading(false));
  }, []);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...form,
        contactEmail: form.contactEmail || null,
        contactPhone: form.contactPhone || null,
        receiptAddress: form.receiptAddress || null,
        receiptPhone: form.receiptPhone || null,
        receiptFooter: form.receiptFooter || null,
        loyaltyEarnRate: Number(form.loyaltyEarnRate) || 1000,
        loyaltyRedeemRate: Number(form.loyaltyRedeemRate) || 1,
      };
      const { data } = await api.put('/tenant', payload);
      setTenant({ ...tenant, ...data });
      toast.success('Pengaturan disimpan');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menyimpan');
    } finally {
      setSaving(false);
    }
  };

  // Preview receipt dengan data dummy
  const previewTrx = {
    code: 'TRX-PREVIEW',
    createdAt: new Date().toISOString(),
    user: { name: 'Kasir Demo' },
    items: [
      { productName: 'Contoh Produk A', quantity: 2, sellPrice: 15000, subtotal: 30000 },
      { productName: 'Contoh Produk B', quantity: 1, sellPrice: 22000, subtotal: 22000 },
    ],
    subtotal: 52000,
    discount: 2000,
    tax: 0,
    total: 50000,
    paid: 50000,
    change: 0,
    paymentType: 'CASH',
  };

  const previewTenant = { ...tenant, ...form };

  return (
    <div>
      <PageHeader title="Pengaturan Toko" subtitle="Informasi toko dan tampilan struk" />
      <div className="p-8">
        {loading ? (
          <div className="text-center py-12 text-slate-500">Memuat...</div>
        ) : (
          <div className="grid lg:grid-cols-2 gap-6">
            <form onSubmit={save} className="card p-6 space-y-4">
              <h3 className="font-semibold text-slate-700 border-b pb-2">Info Toko</h3>
              <div>
                <label className="label">Nama Toko</label>
                <input type="text" className="input" value={form.name} onChange={set('name')} required />
                <p className="text-xs text-slate-400 mt-1">Tampil di header struk dan sidebar</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Email Kontak</label>
                  <input type="email" className="input" value={form.contactEmail} onChange={set('contactEmail')} />
                </div>
                <div>
                  <label className="label">Telepon Kontak</label>
                  <input type="tel" className="input" value={form.contactPhone} onChange={set('contactPhone')} />
                </div>
              </div>

              <h3 className="font-semibold text-slate-700 border-b pb-2 pt-4">Pengaturan Struk</h3>
              <div>
                <label className="label">Alamat Toko (di struk)</label>
                <textarea className="input" rows="2" value={form.receiptAddress} onChange={set('receiptAddress')}
                  placeholder="Jl. Pasar Raya No. 12, Jakarta" />
              </div>
              <div>
                <label className="label">No. Telp di Struk</label>
                <input type="text" className="input" value={form.receiptPhone} onChange={set('receiptPhone')}
                  placeholder="0812xxxxxxx" />
              </div>
              <div>
                <label className="label">Footer Struk</label>
                <textarea className="input" rows="2" value={form.receiptFooter} onChange={set('receiptFooter')}
                  placeholder="Terima kasih, sampai jumpa kembali" />
              </div>
              <div>
                <label className="label">Ukuran Kertas Printer Thermal</label>
                <select className="input" value={form.receiptPaper} onChange={set('receiptPaper')}>
                  <option value="58mm">58mm (kecil, umum di Indonesia)</option>
                  <option value="80mm">80mm (standar, lebih lebar)</option>
                </select>
                <p className="text-xs text-slate-400 mt-1">
                  Pastikan printer thermal di-set sebagai default printer di Windows/macOS.
                </p>
              </div>

              <h3 className="font-semibold text-slate-700 border-b pb-2 pt-4">Program Loyalty</h3>
              <div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" className="w-4 h-4"
                    checked={form.loyaltyEnabled}
                    onChange={(e) => setForm({ ...form, loyaltyEnabled: e.target.checked })} />
                  <span className="label mb-0">Aktifkan program poin pelanggan</span>
                </label>
              </div>
              {form.loyaltyEnabled && (
                <>
                  <div>
                    <label className="label">Rate Earn — 1 poin per berapa rupiah belanja</label>
                    <input type="number" className="input" min="100"
                      value={form.loyaltyEarnRate} onChange={set('loyaltyEarnRate')} />
                    <p className="text-xs text-slate-400 mt-1">
                      Contoh: 1000 → belanja Rp 50.000 dapat 50 poin.
                    </p>
                  </div>
                  <div>
                    <label className="label">Rate Redeem — 1 poin = berapa rupiah potongan</label>
                    <input type="number" className="input" min="1"
                      value={form.loyaltyRedeemRate} onChange={set('loyaltyRedeemRate')} />
                    <p className="text-xs text-slate-400 mt-1">
                      Contoh: 1 → 50 poin = Rp 50 potongan. Biarin kecil supaya poin bertumbuh dulu sebelum di-redeem.
                    </p>
                  </div>
                </>
              )}

              <button type="submit" disabled={saving} className="btn-primary w-full">
                <Save size={16} /> {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
              </button>
            </form>

            <div>
              <h3 className="font-semibold text-slate-700 mb-3 text-sm uppercase tracking-wider">Preview Struk</h3>
              <div className="card p-6 flex justify-center bg-slate-100">
                <ReceiptPrint trx={previewTrx} tenant={previewTenant} />
              </div>
              <p className="text-xs text-slate-500 mt-3">
                Preview otomatis ter-update saat kamu mengubah form. Klik "Simpan Pengaturan" agar perubahan tersimpan.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
