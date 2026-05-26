import { useEffect, useState } from 'react';
import api from '../lib/api';
import PageHeader from '../components/PageHeader';
import Modal from '../components/Modal';
import ReceiptPrint, { printReceipt } from '../components/ReceiptPrint';
import { useAuth } from '../store/auth';
import { formatDate, formatRp } from '../lib/format';
import { Eye, Printer } from 'lucide-react';

export default function Transactions() {
  const tenant = useAuth((s) => s.tenant);
  const [list, setList] = useState([]);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [detail, setDetail] = useState(null);

  const load = () => {
    api.get('/transactions', { params: { from: from || undefined, to: to || undefined, limit: 200 } })
      .then((r) => setList(r.data));
  };
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [from, to]);

  return (
    <div>
      <PageHeader title="Transaksi" subtitle="Riwayat penjualan" />
      <div className="p-4 lg:p-8">
        <div className="card mb-4 p-4 flex gap-3 items-end flex-wrap">
          <div>
            <label className="label text-xs">Dari</label>
            <input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div>
            <label className="label text-xs">Sampai</label>
            <input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <button onClick={() => { setFrom(''); setTo(''); }} className="btn-secondary">Reset</button>
        </div>

        <div className="card overflow-hidden">
          <div className="table-wrap">
          <table className="w-full">
            <thead>
              <tr>
                <th className="table-th">Kode</th>
                <th className="table-th">Waktu</th>
                <th className="table-th">Kasir</th>
                <th className="table-th">Bayar</th>
                <th className="table-th text-right">Total</th>
                <th className="table-th text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {list.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50">
                  <td className="table-td font-mono text-xs">{t.code}</td>
                  <td className="table-td text-xs text-slate-500">{formatDate(t.createdAt)}</td>
                  <td className="table-td">{t.user?.name}</td>
                  <td className="table-td">
                    <span className="badge bg-slate-100 text-slate-700">{t.paymentType}</span>
                  </td>
                  <td className="table-td text-right font-semibold">{formatRp(t.total)}</td>
                  <td className="table-td text-right">
                    <button onClick={() => setDetail(t)} className="p-2 hover:bg-slate-100 rounded"><Eye size={16} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      </div>

      <Modal open={!!detail} onClose={() => setDetail(null)} title={`Detail ${detail?.code}`} size="lg"
        footer={detail && (
          <>
            <button onClick={() => setDetail(null)} className="btn-secondary">Tutup</button>
            <button onClick={() => printReceipt(tenant?.receiptPaper || '80mm')} className="btn-primary">
              <Printer size={16} /> Cetak Ulang
            </button>
          </>
        )}
      >
        {detail && (
          <div className="space-y-4">
            {/* Preview receipt — sekaligus dipakai untuk print (via #receipt-print-area) */}
            <div className="flex justify-center">
              <ReceiptPrint trx={detail} tenant={tenant} />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
