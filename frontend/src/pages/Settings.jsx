import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import {
  Save, Settings as SettingsIcon, ReceiptText, Award, Wallet,
  CreditCard, QrCode,
} from 'lucide-react';
import api, { toastApiError } from '../lib/api';
import PageHeader from '../components/PageHeader';
import ReceiptPrint from '../components/ReceiptPrint';
import ImageUpload from '../components/ImageUpload';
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
    bankName: '',
    bankAccountNumber: '',
    bankAccountHolder: '',
    qrisMerchantName: '',
    qrisImageUrl: null,
  });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const reload = () =>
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
          bankName: t.bankName || '',
          bankAccountNumber: t.bankAccountNumber || '',
          bankAccountHolder: t.bankAccountHolder || '',
          qrisMerchantName: t.qrisMerchantName || '',
          qrisImageUrl: t.qrisImageUrl || null,
        });
        setTenant({ ...tenant, ...t });
      });

  useEffect(() => {
    setLoading(true);
    reload()
      .catch(() => toast.error('Gagal memuat pengaturan'))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: form.name,
        contactEmail: form.contactEmail || null,
        contactPhone: form.contactPhone || null,
        receiptAddress: form.receiptAddress || null,
        receiptPhone: form.receiptPhone || null,
        receiptFooter: form.receiptFooter || null,
        receiptPaper: form.receiptPaper,
        loyaltyEnabled: form.loyaltyEnabled,
        loyaltyEarnRate: Number(form.loyaltyEarnRate) || 1000,
        loyaltyRedeemRate: Number(form.loyaltyRedeemRate) || 1,
        bankName: form.bankName.trim() || null,
        bankAccountNumber: form.bankAccountNumber.trim() || null,
        bankAccountHolder: form.bankAccountHolder.trim() || null,
        qrisMerchantName: form.qrisMerchantName.trim() || null,
      };
      const { data } = await api.put('/tenant', payload);
      setTenant({ ...tenant, ...data });
      toast.success('Pengaturan disimpan');
    } catch (err) {
      toastApiError(err, 'Gagal menyimpan');
    } finally {
      setSaving(false);
    }
  };

  const uploadQris = async (file) => {
    const fd = new FormData();
    fd.append('file', file);
    const { data } = await api.post('/tenant/qris-image', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    setForm((f) => ({ ...f, qrisImageUrl: data.qrisImageUrl }));
    setTenant({ ...tenant, ...data });
    toast.success('QRIS berhasil diupload');
  };

  const deleteQris = async () => {
    const { data } = await api.delete('/tenant/qris-image');
    setForm((f) => ({ ...f, qrisImageUrl: null }));
    setTenant({ ...tenant, ...data });
    toast.success('Gambar QRIS dihapus');
  };

  // Preview struk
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
      <PageHeader
        title="Pengaturan Toko"
        subtitle="Informasi toko, struk, dan metode pembayaran"
        icon={SettingsIcon}
      />
      <div className="p-4 lg:p-8">
        {loading ? (
          <div className="text-center py-12 text-ink-muted">Memuat...</div>
        ) : (
          <div className="grid lg:grid-cols-2 gap-4 lg:gap-6">
            <form onSubmit={save} className="space-y-6">
              {/* === Info Toko === */}
              <Section title="Info Toko" icon={SettingsIcon}>
                <div>
                  <label className="label">Nama Toko</label>
                  <input type="text" className="input" value={form.name} onChange={set('name')} required />
                  <p className="text-xs text-ink-faint mt-1">Tampil di header struk dan sidebar.</p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="label">Email Kontak</label>
                    <input type="email" className="input" value={form.contactEmail} onChange={set('contactEmail')} />
                  </div>
                  <div>
                    <label className="label">Telepon Kontak</label>
                    <input type="tel" className="input" value={form.contactPhone} onChange={set('contactPhone')} />
                  </div>
                </div>
              </Section>

              {/* === Pengaturan Struk === */}
              <Section title="Pengaturan Struk" icon={ReceiptText}>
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
                  <p className="text-xs text-ink-faint mt-1">
                    Pastikan printer thermal di-set sebagai default printer di Windows/macOS.
                  </p>
                </div>
              </Section>

              {/* === Pengaturan Pembayaran === */}
              <Section title="Pengaturan Pembayaran" icon={Wallet}>
                <div className="text-xs text-ink-muted bg-surface-muted rounded-lg p-3 leading-relaxed border border-line">
                  <b className="text-ink">Posiva tidak menerima uang.</b> Semua pembayaran masuk ke rekening / QRIS toko Anda langsung. Data berikut hanya ditampilkan ke kasir & customer saat checkout supaya pembayaran lancar.
                </div>

                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                    <CreditCard size={14} className="text-brand-600 dark:text-brand-400" />
                    Transfer Bank
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="label">Bank</label>
                      <input type="text" className="input" value={form.bankName} onChange={set('bankName')}
                        placeholder="BCA / Mandiri / BRI" />
                    </div>
                    <div>
                      <label className="label">No. Rekening</label>
                      <input type="text" className="input font-mono tnum" value={form.bankAccountNumber}
                        onChange={set('bankAccountNumber')} placeholder="1234567890" />
                    </div>
                  </div>
                  <div>
                    <label className="label">Atas Nama</label>
                    <input type="text" className="input" value={form.bankAccountHolder}
                      onChange={set('bankAccountHolder')} placeholder="Budi Santoso" />
                  </div>
                </div>

                <div className="space-y-3 pt-2 border-t border-line">
                  <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                    <QrCode size={14} className="text-brand-600 dark:text-brand-400" />
                    QRIS Statis
                  </div>
                  <div>
                    <label className="label">Nama Merchant QRIS (opsional)</label>
                    <input type="text" className="input" value={form.qrisMerchantName}
                      onChange={set('qrisMerchantName')}
                      placeholder="Beda dengan nama toko? Tulis di sini" />
                    <p className="text-xs text-ink-faint mt-1">Default pakai nama toko.</p>
                  </div>
                  <div>
                    <label className="label">Gambar QRIS</label>
                    <ImageUpload
                      value={form.qrisImageUrl}
                      onUpload={uploadQris}
                      onDelete={deleteQris}
                      hint="Upload screenshot/foto QR statis dari Bank/GoPay/Dana. Akan ditampilkan full-screen ke pembeli saat pilih QRIS."
                    />
                  </div>
                </div>
              </Section>

              {/* === Loyalty === */}
              <Section title="Program Loyalty" icon={Award}>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" className="w-4 h-4 accent-brand-600"
                    checked={form.loyaltyEnabled}
                    onChange={(e) => setForm({ ...form, loyaltyEnabled: e.target.checked })} />
                  <span className="text-sm font-medium text-ink">Aktifkan program poin pelanggan</span>
                </label>
                {form.loyaltyEnabled && (
                  <>
                    <div>
                      <label className="label">Rate Earn — 1 poin per berapa rupiah belanja</label>
                      <input type="number" className="input tnum" min="100"
                        value={form.loyaltyEarnRate} onChange={set('loyaltyEarnRate')} />
                      <p className="text-xs text-ink-faint mt-1">
                        Contoh: 1000 → belanja Rp 50.000 dapat 50 poin.
                      </p>
                    </div>
                    <div>
                      <label className="label">Rate Redeem — 1 poin = berapa rupiah potongan</label>
                      <input type="number" className="input tnum" min="1"
                        value={form.loyaltyRedeemRate} onChange={set('loyaltyRedeemRate')} />
                      <p className="text-xs text-ink-faint mt-1">
                        Contoh: 1 → 50 poin = Rp 50 potongan.
                      </p>
                    </div>
                  </>
                )}
              </Section>

              <button type="submit" disabled={saving} className="btn-primary btn-lg w-full">
                <Save size={16} /> {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
              </button>
            </form>

            <div className="lg:sticky lg:top-20 lg:h-fit">
              <h3 className="section-title mb-3">Preview Struk</h3>
              <div className="card p-6 flex justify-center bg-surface-muted">
                <ReceiptPrint trx={previewTrx} tenant={previewTenant} />
              </div>
              <p className="text-xs text-ink-muted mt-3">
                Preview otomatis ter-update saat kamu mengubah form. Klik "Simpan Pengaturan" agar perubahan tersimpan.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Section({ title, icon: Icon, children }) {
  return (
    <div className="card p-5 lg:p-6 space-y-4">
      <div className="flex items-center gap-2 pb-2 border-b border-line">
        {Icon && <Icon size={16} className="text-brand-600 dark:text-brand-400" />}
        <h3 className="font-semibold text-ink tracking-tight">{title}</h3>
      </div>
      {children}
    </div>
  );
}
