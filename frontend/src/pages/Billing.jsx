import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Check, Clock, CreditCard, Sparkles, ExternalLink, ReceiptText } from 'lucide-react';
import api, { toastApiError } from '../lib/api';
import { useAuth } from '../store/auth';
import PageHeader from '../components/PageHeader';
import { confirm as confirmDialog } from '../components/ConfirmDialog';
import { formatRp } from '../lib/format';

const IS_DEV = import.meta.env.DEV;

function StatusBadge({ status }) {
  const map = {
    PAID:      'bg-emerald-100 text-emerald-700',
    PENDING:   'bg-amber-100 text-amber-700',
    EXPIRED:   'bg-slate-100 text-slate-500',
    FAILED:    'bg-red-100 text-red-700',
    CANCELLED: 'bg-slate-100 text-slate-500',
  };
  return <span className={`badge ${map[status] || 'bg-slate-100'}`}>{status}</span>;
}

export default function Billing() {
  const [params, setParams] = useSearchParams();
  const { tenant, setTenant } = useAuth();

  const [plans, setPlans] = useState([]);
  const [subscription, setSubscription] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [checkingOut, setCheckingOut] = useState(null); // planCode yang lagi diproses

  const load = async () => {
    setLoading(true);
    try {
      const [p, s, inv] = await Promise.all([
        api.get('/billing/plans'),
        api.get('/billing/subscription'),
        api.get('/billing/invoices'),
      ]);
      setPlans(p.data);
      setSubscription(s.data.subscription);
      setInvoices(inv.data);
    } catch (e) {
      toastApiError(e, 'Gagal memuat data billing');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  // Handle redirect balik dari gateway: ?status=success|failed
  useEffect(() => {
    const status = params.get('status');
    if (!status) return;
    if (status === 'success') {
      toast.success('Pembayaran sedang diproses. Status akan diperbarui otomatis.');
    } else if (status === 'failed') {
      toast.error('Pembayaran gagal atau dibatalkan.');
    }
    params.delete('status');
    params.delete('order');
    setParams(params, { replace: true });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Poll tenant tiap 5 detik kalau ada PENDING invoice (webhook update async).
  // Catatan: pakai ref supaya interval tidak di-tear-down & bikin ulang tiap
  // invoices berubah (invoices sendiri di-update dari dalam polling ini).
  const hasPending = invoices.some((i) => i.status === 'PENDING');
  useEffect(() => {
    if (!hasPending) return;
    const t = setInterval(async () => {
      const [s, inv, tn] = await Promise.all([
        api.get('/billing/subscription').catch(() => null),
        api.get('/billing/invoices').catch(() => null),
        api.get('/tenant').catch(() => null),
      ]);
      if (s?.data) setSubscription(s.data.subscription);
      if (inv?.data) setInvoices(inv.data);
      if (tn?.data) setTenant(tn.data);
    }, 5000);
    return () => clearInterval(t);
  }, [hasPending, setTenant]);

  const handleCheckout = async (plan) => {
    if (checkingOut) return; // prevent spam click saat request in-flight
    setCheckingOut(plan.code);
    try {
      const { data } = await api.post('/billing/checkout', { planCode: plan.code });
      if (data.reused) {
        toast('Membuka invoice yang masih aktif…', { id: 'billing-reuse' });
      }
      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
      } else {
        toast.error('URL pembayaran tidak tersedia', { id: 'billing-no-url' });
      }
    } catch (e) {
      toastApiError(e, 'Gagal memulai checkout');
    } finally {
      setCheckingOut(null);
    }
  };

  const handleSimulatePaid = async (invoiceId) => {
    if (!(await confirmDialog({
      title: 'Simulate invoice PAID (dev only)?',
      message: 'Invoice akan ditandai PAID dan subscription diaktifkan. Hanya tersedia di mode development.',
      confirmLabel: 'Ya, mark PAID',
      tone: 'warning',
    }))) return;
    try {
      await api.post(`/billing/dev/simulate-paid/${invoiceId}`);
      toast.success('Invoice ditandai PAID');
      // Refresh tenant global supaya banner trial hilang
      const tn = await api.get('/tenant').catch(() => null);
      if (tn?.data) setTenant(tn.data);
      load();
    } catch (e) {
      toastApiError(e, 'Gagal simulasi');
    }
  };

  const activePlanCode = subscription?.isActive && subscription?.endsAt && new Date(subscription.endsAt) > new Date()
    ? subscription.planCode
    : null;

  return (
    <div>
      <PageHeader
        title="Langganan & Pembayaran"
        subtitle="Aktifkan paket PRO untuk membuka semua fitur tanpa batas."
      />

      <div className="p-4 lg:p-8 space-y-6">
        {/* Status langganan */}
        <div className="card p-6">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <div className="text-xs uppercase tracking-wider text-slate-500 mb-1">Status Saat Ini</div>
              <div className="text-xl font-bold text-slate-800">
                Paket {tenant?.plan || '—'}
                {tenant?.status === 'TRIAL' && <span className="ml-2 badge bg-amber-100 text-amber-700">TRIAL</span>}
                {tenant?.status === 'ACTIVE' && <span className="ml-2 badge bg-emerald-100 text-emerald-700">AKTIF</span>}
                {tenant?.status === 'SUSPENDED' && <span className="ml-2 badge bg-red-100 text-red-700">DIBEKUKAN</span>}
              </div>
              {subscription?.endsAt && (
                <div className="text-sm text-slate-600 mt-1">
                  Berakhir: {new Date(subscription.endsAt).toLocaleDateString('id-ID', { dateStyle: 'long' })}
                </div>
              )}
              {tenant?.status === 'TRIAL' && tenant?.trialEndsAt && !subscription && (
                <div className="text-sm text-slate-600 mt-1">
                  Trial berakhir: {new Date(tenant.trialEndsAt).toLocaleDateString('id-ID', { dateStyle: 'long' })}
                </div>
              )}
            </div>
            <Sparkles className="text-amber-400" size={32} />
          </div>
        </div>

        {/* Plan cards */}
        <div>
          <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wider mb-3">Paket Tersedia</h3>
          {loading ? (
            <div className="text-center py-12 text-slate-500">Memuat…</div>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {plans.map((plan) => {
                const isActive = activePlanCode === plan.code;
                const isYearly = plan.code === 'PRO_YEARLY';
                return (
                  <div
                    key={plan.code}
                    className={`card p-6 relative ${isYearly ? 'border-2 border-brand-500' : ''}`}
                  >
                    {isYearly && (
                      <div className="absolute -top-3 left-6 bg-brand-600 text-white text-xs font-bold px-3 py-1 rounded-full">
                        Hemat 2 Bulan
                      </div>
                    )}
                    <div className="text-lg font-bold text-slate-800">{plan.name}</div>
                    <div className="mt-3 flex items-baseline gap-1">
                      <span className="text-3xl font-bold text-brand-700">{formatRp(plan.price)}</span>
                      <span className="text-sm text-slate-500">
                        / {plan.durationDays === 30 ? 'bulan' : plan.durationDays === 365 ? 'tahun' : `${plan.durationDays} hari`}
                      </span>
                    </div>
                    {plan.description && <p className="text-sm text-slate-600 mt-2">{plan.description}</p>}

                    <ul className="mt-4 space-y-1.5 text-sm text-slate-700">
                      <li className="flex items-center gap-2"><Check size={16} className="text-emerald-600" /> Produk, user, transaksi tanpa batas</li>
                      <li className="flex items-center gap-2"><Check size={16} className="text-emerald-600" /> Laporan rentang waktu penuh</li>
                      <li className="flex items-center gap-2"><Check size={16} className="text-emerald-600" /> Export PDF / Import Excel</li>
                      <li className="flex items-center gap-2"><Check size={16} className="text-emerald-600" /> Role gudang aktif</li>
                    </ul>

                    <button
                      onClick={() => handleCheckout(plan)}
                      disabled={checkingOut || isActive}
                      className="btn-primary w-full mt-5"
                    >
                      {isActive ? (
                        <>Sedang Aktif</>
                      ) : checkingOut === plan.code ? (
                        <>Menyiapkan pembayaran…</>
                      ) : checkingOut ? (
                        <>Menunggu…</>
                      ) : (
                        <><CreditCard size={16} /> Bayar Sekarang</>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Invoices */}
        <div>
          <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wider mb-3">Riwayat Invoice</h3>
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead>
                <tr>
                  <th className="table-th">Tanggal</th>
                  <th className="table-th">Order ID</th>
                  <th className="table-th">Paket</th>
                  <th className="table-th text-right">Jumlah</th>
                  <th className="table-th">Status</th>
                  <th className="table-th text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {invoices.length === 0 && (
                  <tr>
                    <td className="table-td text-slate-400 italic py-8 text-center" colSpan={6}>
                      Belum ada invoice
                    </td>
                  </tr>
                )}
                {invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td className="table-td whitespace-nowrap">
                      {new Date(inv.createdAt).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' })}
                    </td>
                    <td className="table-td font-mono text-xs">{inv.orderId}</td>
                    <td className="table-td">{inv.plan?.name || inv.planCode}</td>
                    <td className="table-td text-right font-semibold">{formatRp(inv.amount)}</td>
                    <td className="table-td"><StatusBadge status={inv.status} /></td>
                    <td className="table-td text-right whitespace-nowrap">
                      {inv.status === 'PENDING' && inv.checkoutUrl && (
                        <a
                          href={inv.checkoutUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-brand-700 hover:underline text-sm"
                        >
                          <ExternalLink size={14} /> Bayar
                        </a>
                      )}
                      {IS_DEV && inv.status === 'PENDING' && (
                        <button
                          onClick={() => handleSimulatePaid(inv.id)}
                          className="ml-2 text-xs text-amber-700 hover:underline"
                          title="Hanya tersedia di mode development"
                        >
                          [dev] tandai lunas
                        </button>
                      )}
                      {inv.status === 'PAID' && inv.paidAt && (
                        <span className="inline-flex items-center gap-1 text-slate-500 text-xs">
                          <ReceiptText size={12} /> {new Date(inv.paidAt).toLocaleDateString('id-ID')}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {IS_DEV && (
            <p className="text-xs text-slate-400 mt-2 flex items-center gap-1">
              <Clock size={12} /> Mode dev aktif: tombol "tandai lunas" muncul untuk skip gateway saat testing.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
