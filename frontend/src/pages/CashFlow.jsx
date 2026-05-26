import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import {
  Plus, Trash2, ArrowDownCircle, ArrowUpCircle, Wallet,
  TrendingUp, TrendingDown,
} from 'lucide-react';
import clsx from 'clsx';
import api, { toastApiError } from '../lib/api';
import PageHeader from '../components/PageHeader';
import Modal from '../components/Modal';
import { confirm as confirmDialog } from '../components/ConfirmDialog';
import { useAuth } from '../store/auth';
import { formatRp, formatDate } from '../lib/format';

// Kategori cepat yang umum di toko Indonesia
const QUICK_CATEGORIES = {
  IN: ['Modal Awal', 'Setoran Owner', 'Pinjaman Masuk', 'Lain-lain'],
  OUT: ['Listrik', 'Air', 'Internet', 'Beli Plastik', 'Beli Supplies', 'Ongkir', 'Setoran Owner', 'Gaji', 'Lain-lain'],
};

function todayIso() { return new Date().toISOString().slice(0, 10); }
function weekAgoIso() {
  const d = new Date(); d.setDate(d.getDate() - 7); return d.toISOString().slice(0, 10);
}

export default function CashFlow() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [list, setList] = useState([]);
  const [from, setFrom] = useState(weekAgoIso());
  const [to, setTo] = useState(todayIso());
  const [filterType, setFilterType] = useState('');
  const [q, setQ] = useState('');

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ type: 'OUT', category: '', amount: '', note: '' });
  const [saving, setSaving] = useState(false);

  const load = () => {
    api.get('/cashflow', {
      params: {
        from: from ? new Date(from).toISOString() : undefined,
        to:   to   ? new Date(to + 'T23:59:59').toISOString() : undefined,
        type: filterType || undefined,
        q: q || undefined,
        limit: 500,
      },
    }).then((r) => setList(r.data));
  };

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [from, to, filterType, q]);

  const { totalIn, totalOut, net } = useMemo(() => {
    let ti = 0, to_ = 0;
    for (const e of list) {
      if (e.type === 'IN') ti += e.amount;
      else to_ += e.amount;
    }
    return { totalIn: ti, totalOut: to_, net: ti - to_ };
  }, [list]);

  const openCreate = (type = 'OUT') => {
    setForm({ type, category: '', amount: '', note: '' });
    setOpen(true);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!form.category.trim()) return toast.error('Kategori wajib diisi');
    const amt = Number(form.amount);
    if (!(amt > 0)) return toast.error('Nominal harus lebih dari 0');

    setSaving(true);
    try {
      await api.post('/cashflow', {
        type: form.type,
        category: form.category.trim(),
        amount: amt,
        note: form.note.trim() || null,
      });
      toast.success('Tersimpan');
      setOpen(false);
      load();
    } catch (err) {
      toastApiError(err, 'Gagal');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (entry) => {
    if (!(await confirmDialog({
      title: 'Hapus entri kas?',
      message: `${entry.type === 'IN' ? 'Kas masuk' : 'Kas keluar'} ${entry.category} senilai Rp ${entry.amount.toLocaleString('id-ID')}. Hanya bisa hapus entri yang dibuat hari ini.`,
      confirmLabel: 'Hapus',
      tone: 'danger',
    }))) return;
    try {
      await api.delete(`/cashflow/${entry.id}`);
      toast.success('Dihapus');
      load();
    } catch (err) {
      toastApiError(err, 'Gagal hapus');
    }
  };

  return (
    <div>
      <PageHeader
        title="Kas Operasional"
        subtitle="Catat pemasukan & pengeluaran di luar penjualan"
        icon={Wallet}
        actions={
          <div className="flex gap-2 flex-wrap">
            <button
              onClick={() => openCreate('IN')}
              className="btn-secondary !border-emerald-500/40 !bg-emerald-500/10 !text-emerald-700 dark:!text-emerald-300 hover:!bg-emerald-500/15"
            >
              <ArrowDownCircle size={16} /> Kas Masuk
            </button>
            <button onClick={() => openCreate('OUT')} className="btn-primary">
              <ArrowUpCircle size={16} /> Kas Keluar
            </button>
          </div>
        }
      />

      <div className="p-4 lg:p-8 space-y-6">

        {/* Summary cards — pakai tint tembus pandang supaya bagus di light/dark */}
        <div className="grid md:grid-cols-3 gap-4">
          <SummaryCard
            icon={TrendingUp}
            label="Kas Masuk"
            value={formatRp(totalIn)}
            tone="emerald"
          />
          <SummaryCard
            icon={TrendingDown}
            label="Kas Keluar"
            value={formatRp(totalOut)}
            tone="rose"
          />
          <SummaryCard
            icon={Wallet}
            label="Saldo Bersih"
            value={formatRp(net)}
            tone={net >= 0 ? 'emerald' : 'rose'}
            highlight
          />
        </div>

        {/* Filter */}
        <div className="card p-4 flex gap-3 items-end flex-wrap">
          <div>
            <label className="label text-xs">Dari</label>
            <input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div>
            <label className="label text-xs">Sampai</label>
            <input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <div>
            <label className="label text-xs">Tipe</label>
            <select className="input" value={filterType} onChange={(e) => setFilterType(e.target.value)}>
              <option value="">Semua</option>
              <option value="IN">Kas Masuk</option>
              <option value="OUT">Kas Keluar</option>
            </select>
          </div>
          <div className="flex-1 min-w-[200px]">
            <label className="label text-xs">Cari kategori / catatan</label>
            <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="listrik, plastik, dll" />
          </div>
          <button
            onClick={() => { setFrom(weekAgoIso()); setTo(todayIso()); setFilterType(''); setQ(''); }}
            className="btn-secondary"
          >
            Reset
          </button>
        </div>

        {/* Table */}
        <div className="card overflow-hidden">
          <div className="table-wrap">
          <table className="w-full">
            <thead>
              <tr>
                <th className="table-th">Waktu</th>
                <th className="table-th">Tipe</th>
                <th className="table-th">Kategori</th>
                <th className="table-th text-right">Nominal</th>
                <th className="table-th">Catatan</th>
                <th className="table-th">User</th>
                {isAdmin && <th className="table-th text-right">Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {list.length === 0 && (
                <tr>
                  <td colSpan={isAdmin ? 7 : 6} className="text-center py-10 text-ink-faint">
                    <Wallet size={32} className="mx-auto mb-2 opacity-50" />
                    <div className="text-sm">Belum ada entri kas di rentang ini</div>
                  </td>
                </tr>
              )}
              {list.map((e) => (
                <tr key={e.id} className="hoverable">
                  <td className="table-td text-xs text-ink-muted">{formatDate(e.createdAt)}</td>
                  <td className="table-td">
                    <span className={e.type === 'IN' ? 'badge-success' : 'badge-danger'}>
                      {e.type === 'IN' ? 'Masuk' : 'Keluar'}
                    </span>
                  </td>
                  <td className="table-td font-medium">{e.category}</td>
                  <td className={clsx(
                    'table-td text-right font-semibold tnum',
                    e.type === 'IN'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  )}>
                    {e.type === 'IN' ? '+' : '-'}{formatRp(e.amount)}
                  </td>
                  <td className="table-td text-sm text-ink-muted">{e.note || '-'}</td>
                  <td className="table-td text-xs text-ink-muted">{e.user?.name}</td>
                  {isAdmin && (
                    <td className="table-td text-right">
                      <button
                        onClick={() => remove(e)}
                        className="p-2 hover:bg-rose-500/10 text-rose-600 dark:text-rose-400 rounded-lg transition"
                        title="Hapus (hanya entri hari ini)"
                      >
                        <Trash2 size={16} />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      </div>

      {/* Modal input */}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={form.type === 'IN' ? 'Input Kas Masuk' : 'Input Kas Keluar'}
        footer={
          <>
            <button onClick={() => setOpen(false)} className="btn-secondary">Batal</button>
            <button onClick={submit} disabled={saving} className="btn-primary">
              {saving ? 'Menyimpan...' : 'Simpan'}
            </button>
          </>
        }
      >
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="label">Tipe</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setForm({ ...form, type: 'IN', category: '' })}
                className={clsx(
                  'py-3 px-4 rounded-lg border font-medium flex items-center justify-center gap-2 transition text-sm',
                  form.type === 'IN'
                    ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-700 dark:text-emerald-300 shadow-soft'
                    : 'bg-surface border-line text-ink-muted hover:text-ink hover:border-line-strong',
                )}
              >
                <ArrowDownCircle size={18} /> Kas Masuk
              </button>
              <button
                type="button"
                onClick={() => setForm({ ...form, type: 'OUT', category: '' })}
                className={clsx(
                  'py-3 px-4 rounded-lg border font-medium flex items-center justify-center gap-2 transition text-sm',
                  form.type === 'OUT'
                    ? 'bg-rose-500/15 border-rose-500/50 text-rose-700 dark:text-rose-300 shadow-soft'
                    : 'bg-surface border-line text-ink-muted hover:text-ink hover:border-line-strong',
                )}
              >
                <ArrowUpCircle size={18} /> Kas Keluar
              </button>
            </div>
          </div>

          <div>
            <label className="label">Kategori</label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {QUICK_CATEGORIES[form.type].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setForm({ ...form, category: c })}
                  className={clsx(
                    'text-xs px-3 py-1 rounded-full border transition',
                    form.category === c
                      ? 'bg-brand-600 text-white border-brand-600'
                      : 'bg-surface text-ink-muted border-line hover:text-ink hover:border-line-strong',
                  )}
                >
                  {c}
                </button>
              ))}
            </div>
            <input
              className="input"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              placeholder="Pilih atau ketik sendiri"
              required
            />
          </div>

          <div>
            <label className="label">Nominal (Rp)</label>
            <input
              type="number"
              min="1"
              step="1"
              inputMode="numeric"
              className="input text-right text-lg font-semibold tnum"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
              placeholder="0"
              required
            />
          </div>

          <div>
            <label className="label">Catatan (opsional)</label>
            <textarea
              rows={2}
              className="input"
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
              placeholder="Misal: beli di Indomaret, kembalian diminta"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
}

/**
 * Summary card untuk Kas Masuk / Keluar / Saldo. Pakai tint transparan
 * berbasis brand color supaya readable di light maupun dark mode.
 */
function SummaryCard({ icon: Icon, label, value, tone = 'emerald', highlight }) {
  const tint = {
    emerald: {
      ring: 'from-emerald-500/20 to-emerald-500/0',
      iconBg: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
      value: 'text-emerald-700 dark:text-emerald-300',
    },
    rose: {
      ring: 'from-rose-500/20 to-rose-500/0',
      iconBg: 'bg-rose-500/15 text-rose-600 dark:text-rose-400',
      value: 'text-rose-700 dark:text-rose-300',
    },
  }[tone];

  return (
    <div className="relative card p-5 overflow-hidden">
      <div className={clsx('pointer-events-none absolute -top-8 -right-8 w-32 h-32 rounded-full blur-2xl bg-gradient-to-br opacity-60', tint.ring)} />
      <div className="relative flex items-center gap-3">
        <div className={clsx('w-10 h-10 rounded-xl flex items-center justify-center', tint.iconBg)}>
          <Icon size={18} />
        </div>
        <div className="text-sm font-medium text-ink-muted">{label}</div>
      </div>
      <div className={clsx(
        'relative mt-3 font-bold tnum',
        highlight ? 'text-2xl lg:text-3xl' : 'text-2xl',
        highlight ? tint.value : 'text-ink',
      )}>
        {value}
      </div>
    </div>
  );
}
