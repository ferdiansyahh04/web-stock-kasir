import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft, Pause, Play, Clock, Package2, ArrowUpCircle } from 'lucide-react';
import platformApi from '../lib/platformApi';
import { formatRp, formatDate } from '../lib/format';
import { toastApiError } from '../lib/toastError';
import { confirm as confirmDialog } from '../components/ConfirmDialog';

const STATUS_BADGE = {
  TRIAL: 'bg-amber-100 text-amber-700',
  ACTIVE: 'bg-emerald-100 text-emerald-700',
  SUSPENDED: 'bg-red-100 text-red-700',
  CANCELLED: 'bg-slate-200 text-slate-600',
};

export default function AdminTenantDetail() {
  const { id } = useParams();
  const [tenant, setTenant] = useState(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);

  const load = () => {
    platformApi.get(`/platform/tenants/${id}`)
      .then((r) => setTenant(r.data))
      .finally(() => setLoading(false));
  };
  useEffect(load, [id]);

  const act = async (fn, successMsg) => {
    if (working) return;
    setWorking(true);
    try {
      await fn();
      toast.success(successMsg);
      load();
    } catch (err) {
      toastApiError(err, 'Gagal');
    } finally {
      setWorking(false);
    }
  };

  if (loading) return <div className="p-8 text-slate-500">Loading...</div>;
  if (!tenant) return <div className="p-8 text-red-500">Tenant tidak ditemukan</div>;

  const trialRemaining = tenant.trialEndsAt
    ? Math.ceil((new Date(tenant.trialEndsAt) - new Date()) / 86400000)
    : null;

  return (
    <div>
      <div className="px-8 py-6 bg-white border-b border-slate-200">
        <Link to="/tenants" className="text-sm text-slate-500 hover:text-slate-700 inline-flex items-center gap-1">
          <ArrowLeft size={14} /> Kembali
        </Link>
        <div className="flex items-start justify-between mt-2">
          <div>
            <h1 className="text-2xl font-bold text-slate-800">{tenant.name}</h1>
            <div className="text-sm text-slate-500">
              <span className="font-mono">@{tenant.slug}</span> ·
              <span className={`badge ml-2 ${STATUS_BADGE[tenant.status]}`}>{tenant.status}</span> ·
              <span className="ml-2 font-semibold">{tenant.plan}</span>
            </div>
          </div>
          <a href={`https://${tenant.slug}.posiva.my.id`} target="_blank" rel="noreferrer"
            className="btn-secondary text-sm">
            Buka toko →
          </a>
        </div>
      </div>

      <div className="p-8 grid lg:grid-cols-3 gap-6">

        {/* Info utama */}
        <div className="lg:col-span-2 space-y-6">
          <div className="card p-6">
            <h2 className="font-semibold text-slate-700 mb-4 text-sm uppercase tracking-wider">Info Tenant</h2>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <Detail label="Email Kontak" value={tenant.contactEmail || '-'} />
              <Detail label="Telp Kontak" value={tenant.contactPhone || '-'} />
              <Detail label="Owner User ID" value={tenant.ownerUserId || '-'} />
              <Detail label="Terdaftar" value={formatDate(tenant.createdAt)} />
              <Detail label="Trial Berakhir" value={tenant.trialEndsAt ? formatDate(tenant.trialEndsAt) : '-'} />
              <Detail label="Trial Sisa Hari"
                value={trialRemaining === null ? '-' : (trialRemaining < 0 ? `${-trialRemaining} hari LEWAT` : `${trialRemaining} hari`)}
              />
            </div>
          </div>

          <div className="card p-6">
            <h2 className="font-semibold text-slate-700 mb-4 text-sm uppercase tracking-wider">Usage Stats</h2>
            <div className="grid grid-cols-4 gap-4">
              <Stat label="Users" value={tenant._count.users} />
              <Stat label="Produk" value={tenant._count.products} />
              <Stat label="Transaksi" value={tenant._count.transactions} />
              <Stat label="Activity Logs" value={tenant._count.activityLogs} />
            </div>
            <div className="mt-4 pt-4 border-t">
              <div className="text-xs text-slate-500">Total Penjualan (all-time)</div>
              <div className="text-lg font-bold">{formatRp(tenant.totalSalesAllTime)}</div>
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="px-6 py-3 border-b">
              <h2 className="font-semibold text-slate-700 text-sm uppercase tracking-wider">5 Transaksi Terakhir</h2>
            </div>
            {tenant.lastTrx.length === 0 ? (
              <div className="p-6 text-center text-slate-400">Belum ada transaksi</div>
            ) : (
              <table className="w-full">
                <tbody>
                  {tenant.lastTrx.map((t) => (
                    <tr key={t.code} className="border-t">
                      <td className="table-td font-mono text-xs">{t.code}</td>
                      <td className="table-td text-xs text-slate-500">{formatDate(t.createdAt)}</td>
                      <td className="table-td text-right font-semibold">{formatRp(t.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Actions panel */}
        <div className="space-y-4">
          <div className="card p-4 space-y-2">
            <div className="font-semibold text-slate-700 mb-2 text-sm uppercase tracking-wider">Aksi</div>

            {tenant.status !== 'SUSPENDED' ? (
              <button disabled={working}
                onClick={async () => {
                  if (!(await confirmDialog({
                    title: `Suspend ${tenant.name}?`,
                    message: 'Operasi tulis (simpan/edit) dari tenant ini akan langsung diblokir. Tenant masih bisa login untuk upgrade.',
                    confirmLabel: 'Ya, suspend',
                    tone: 'danger',
                  }))) return;
                  act(() => platformApi.post(`/platform/tenants/${id}/suspend`), 'Tenant di-suspend');
                }}
                className="w-full btn-secondary text-sm text-red-700 hover:bg-red-50 border-red-300">
                <Pause size={14} /> Suspend
              </button>
            ) : (
              <button disabled={working}
                onClick={() => act(() => platformApi.post(`/platform/tenants/${id}/reactivate`), 'Tenant di-reactivate')}
                className="w-full btn-secondary text-sm text-emerald-700 hover:bg-emerald-50 border-emerald-300">
                <Play size={14} /> Reactivate
              </button>
            )}

            <div className="border-t pt-2 mt-2 space-y-1">
              <div className="text-xs text-slate-500 mb-2">Perpanjang trial:</div>
              {[7, 14, 30].map((days) => (
                <button key={days} disabled={working}
                  onClick={() => act(
                    () => platformApi.post(`/platform/tenants/${id}/extend-trial`, { days }),
                    `Trial diperpanjang ${days} hari`
                  )}
                  className="w-full btn-secondary text-sm justify-start">
                  <Clock size={14} /> +{days} hari
                </button>
              ))}
            </div>

            <div className="border-t pt-2 mt-2 space-y-1">
              <div className="text-xs text-slate-500 mb-2">Plan:</div>
              {['TRIAL', 'FREE', 'PRO'].map((plan) => (
                <button key={plan} disabled={working || tenant.plan === plan}
                  onClick={() => act(
                    () => platformApi.post(`/platform/tenants/${id}/plan`, { plan }),
                    `Plan diubah ke ${plan}`
                  )}
                  className={`w-full btn-secondary text-sm justify-start ${tenant.plan === plan ? 'bg-brand-50 border-brand-300' : ''}`}>
                  <ArrowUpCircle size={14} /> {plan}
                  {tenant.plan === plan && <span className="ml-auto text-xs text-brand-700">(aktif)</span>}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Detail({ label, value }) {
  return (
    <div>
      <div className="text-xs text-slate-500 uppercase tracking-wider">{label}</div>
      <div className="font-medium text-slate-800">{value}</div>
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div className="text-center">
      <div className="text-xs text-slate-500 uppercase tracking-wider">{label}</div>
      <div className="text-2xl font-bold text-slate-800">{value.toLocaleString('id-ID')}</div>
    </div>
  );
}
