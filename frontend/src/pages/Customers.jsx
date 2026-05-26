import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Plus, Search, Edit2, Trash2, UserPlus, Phone, Award, Receipt, User } from 'lucide-react';
import api, { toastApiError } from '../lib/api';
import { useAuth } from '../store/auth';
import PageHeader from '../components/PageHeader';
import Modal from '../components/Modal';
import { confirm as confirmDialog } from '../components/ConfirmDialog';
import { formatRp, formatDate } from '../lib/format';

const empty = { name: '', phone: '', email: '', address: '', notes: '' };

export default function Customers() {
  const { user, tenant } = useAuth();
  const isAdmin = user?.role === 'admin';
  const loyaltyOn = tenant?.loyaltyEnabled;

  const [list, setList] = useState([]);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState(null);
  const [form, setForm] = useState(empty);
  const [detail, setDetail] = useState(null);

  const load = () => {
    api.get('/customers', { params: { q: q || undefined } })
      .then((r) => setList(r.data));
  };
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [q]);

  const openCreate = () => { setForm(empty); setEditId(null); setOpen(true); };
  const openEdit = (c) => {
    setForm({
      name: c.name, phone: c.phone,
      email: c.email || '', address: c.address || '', notes: c.notes || '',
    });
    setEditId(c.id);
    setOpen(true);
  };

  const submit = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        ...form,
        email: form.email.trim() || null,
        address: form.address.trim() || null,
        notes: form.notes.trim() || null,
      };
      if (editId) {
        await api.put(`/customers/${editId}`, payload);
        toast.success('Pelanggan diperbarui');
      } else {
        await api.post('/customers', payload);
        toast.success('Pelanggan ditambahkan');
      }
      setOpen(false);
      load();
    } catch (err) {
      toastApiError(err, 'Gagal simpan');
    }
  };

  const remove = async (c) => {
    if (!(await confirmDialog({
      title: `Nonaktifkan pelanggan ${c.name}?`,
      message: 'Pelanggan akan disembunyikan tapi riwayat transaksi tetap ada.',
      confirmLabel: 'Nonaktifkan',
      tone: 'danger',
    }))) return;
    try {
      await api.delete(`/customers/${c.id}`);
      toast.success('Pelanggan dinonaktifkan');
      load();
    } catch (err) {
      toastApiError(err, 'Gagal');
    }
  };

  const openDetail = async (c) => {
    try {
      const { data } = await api.get(`/customers/${c.id}`);
      setDetail(data);
    } catch (err) {
      toast.error('Gagal ambil detail');
    }
  };

  return (
    <div>
      <PageHeader
        title="Pelanggan"
        subtitle={loyaltyOn
          ? `Loyalty aktif · 1 poin per Rp ${tenant.loyaltyEarnRate.toLocaleString('id-ID')}`
          : 'Database pelanggan · aktifkan loyalty di Pengaturan'
        }
        actions={<button onClick={openCreate} className="btn-primary"><UserPlus size={16} /> Tambah Pelanggan</button>}
      />

      <div className="p-4 lg:p-8 space-y-4">
        <div className="card p-4">
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input className="input pl-9" placeholder="Cari nama / nomor HP / email..."
              value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>

        <div className="card overflow-hidden">
          <div className="table-wrap">
          <table className="w-full">
            <thead>
              <tr>
                <th className="table-th">Nama</th>
                <th className="table-th">HP</th>
                <th className="table-th text-right">Poin</th>
                <th className="table-th text-right">Total Belanja</th>
                <th className="table-th text-right">Transaksi</th>
                <th className="table-th">Terakhir Belanja</th>
                <th className="table-th text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {list.length === 0 && (
                <tr><td colSpan={7} className="text-center py-8 text-slate-400">
                  <User size={32} className="mx-auto mb-2 opacity-40" />
                  Belum ada pelanggan
                </td></tr>
              )}
              {list.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="table-td">
                    <button onClick={() => openDetail(c)} className="font-medium hover:text-brand-700 hover:underline">
                      {c.name}
                    </button>
                    {c.email && <div className="text-xs text-slate-400">{c.email}</div>}
                  </td>
                  <td className="table-td font-mono text-sm">{c.phone}</td>
                  <td className="table-td text-right">
                    <span className="badge bg-amber-100 text-amber-800">{c.totalPoints}</span>
                  </td>
                  <td className="table-td text-right font-semibold">{formatRp(c.totalSpending)}</td>
                  <td className="table-td text-right">{c.transactionCount}</td>
                  <td className="table-td text-xs text-slate-500">
                    {c.lastTransactionAt ? formatDate(c.lastTransactionAt) : 'Belum pernah'}
                  </td>
                  <td className="table-td text-right">
                    <button onClick={() => openEdit(c)} className="p-2 hover:bg-slate-100 rounded" title="Edit">
                      <Edit2 size={16} />
                    </button>
                    {isAdmin && (
                      <button onClick={() => remove(c)} className="p-2 hover:bg-red-50 text-red-600 rounded" title="Nonaktifkan">
                        <Trash2 size={16} />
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

      {/* Modal create/edit */}
      <Modal
        open={open} onClose={() => setOpen(false)}
        title={editId ? 'Edit Pelanggan' : 'Tambah Pelanggan'}
        footer={<>
          <button onClick={() => setOpen(false)} className="btn-secondary">Batal</button>
          <button onClick={submit} className="btn-primary">Simpan</button>
        </>}
      >
        <form onSubmit={submit} className="space-y-3">
          <div>
            <label className="label">Nama *</label>
            <input className="input" value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })} required autoFocus />
          </div>
          <div>
            <label className="label">No HP *</label>
            <input className="input" value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="08123456789" required pattern="[0-9+\- ]{6,20}" />
            <p className="text-xs text-slate-400 mt-1">Dipakai sebagai identifier unik per toko.</p>
          </div>
          <div>
            <label className="label">Email (opsional)</label>
            <input type="email" className="input" value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          <div>
            <label className="label">Alamat (opsional)</label>
            <textarea rows={2} className="input" value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </div>
          <div>
            <label className="label">Catatan internal (opsional)</label>
            <textarea rows={2} className="input" value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Misal: langganan, suka diskon, alergi produk X..." />
          </div>
        </form>
      </Modal>

      {/* Modal detail */}
      <Modal
        open={!!detail} onClose={() => setDetail(null)}
        title={detail?.name}
        size="lg"
        footer={<button onClick={() => setDetail(null)} className="btn-secondary">Tutup</button>}
      >
        {detail && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="card p-4 text-center bg-amber-50">
                <Award className="mx-auto text-amber-600 mb-1" size={24} />
                <div className="text-2xl font-bold text-amber-700">{detail.totalPoints}</div>
                <div className="text-xs text-amber-700">Poin</div>
              </div>
              <div className="card p-4 text-center">
                <Receipt className="mx-auto text-slate-600 mb-1" size={24} />
                <div className="text-2xl font-bold text-slate-800">{detail.transactionCount}</div>
                <div className="text-xs text-slate-500">Transaksi</div>
              </div>
              <div className="card p-4 text-center">
                <div className="text-xs text-slate-500 mb-1">Total Belanja</div>
                <div className="text-lg font-bold text-slate-800">{formatRp(detail.totalSpending)}</div>
              </div>
            </div>

            <div className="card p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div><span className="text-slate-500">HP:</span> <span className="font-mono">{detail.phone}</span></div>
              <div><span className="text-slate-500">Email:</span> {detail.email || '-'}</div>
              <div className="sm:col-span-2"><span className="text-slate-500">Alamat:</span> {detail.address || '-'}</div>
              <div className="sm:col-span-2"><span className="text-slate-500">Catatan:</span> {detail.notes || '-'}</div>
              <div><span className="text-slate-500">Terakhir belanja:</span> {detail.lastTransactionAt ? formatDate(detail.lastTransactionAt) : '-'}</div>
              <div><span className="text-slate-500">Terdaftar:</span> {formatDate(detail.createdAt)}</div>
            </div>

            {detail.transactions?.length > 0 && (
              <div className="card overflow-hidden">
                <div className="px-4 py-2 bg-slate-50 border-b font-semibold text-sm">10 Transaksi Terakhir</div>
                <div className="table-wrap">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50">
                      <th className="p-2 text-left">Kode</th>
                      <th className="p-2 text-left">Waktu</th>
                      <th className="p-2 text-right">Total</th>
                      <th className="p-2 text-right">Poin +/-</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.transactions.map((t) => (
                      <tr key={t.id} className="border-t">
                        <td className="p-2 font-mono text-xs">{t.code}</td>
                        <td className="p-2 text-xs text-slate-500">{formatDate(t.createdAt)}</td>
                        <td className="p-2 text-right font-semibold">{formatRp(t.total)}</td>
                        <td className="p-2 text-right text-xs">
                          <span className="text-emerald-700">+{t.pointsEarned}</span>
                          {t.pointsRedeemed > 0 && <span className="text-red-700 ml-1">-{t.pointsRedeemed}</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
