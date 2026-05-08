import { useEffect, useState } from 'react';
import api from '../lib/api';
import PageHeader from '../components/PageHeader';
import Modal from '../components/Modal';
import { formatDate, formatRp } from '../lib/format';
import { Eye } from 'lucide-react';

export default function Transactions() {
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
      <div className="p-8">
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

      <Modal open={!!detail} onClose={() => setDetail(null)} title={`Detail ${detail?.code}`} size="lg">
        {detail && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div><span className="text-slate-500">Waktu:</span> {formatDate(detail.createdAt)}</div>
              <div><span className="text-slate-500">Kasir:</span> {detail.user?.name}</div>
              <div><span className="text-slate-500">Bayar:</span> {detail.paymentType}</div>
              <div><span className="text-slate-500">Catatan:</span> {detail.note || '-'}</div>
            </div>
            <table className="w-full text-sm">
              <thead className="bg-slate-50">
                <tr>
                  <th className="p-2 text-left">Produk</th>
                  <th className="p-2 text-right">Qty</th>
                  <th className="p-2 text-right">Harga</th>
                  <th className="p-2 text-right">Subtotal</th>
                </tr>
              </thead>
              <tbody>
                {detail.items.map((it) => (
                  <tr key={it.id} className="border-t">
                    <td className="p-2">{it.productName}</td>
                    <td className="p-2 text-right">{it.quantity}</td>
                    <td className="p-2 text-right">{formatRp(it.sellPrice)}</td>
                    <td className="p-2 text-right">{formatRp(it.subtotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="border-t pt-3 space-y-1 text-sm">
              <div className="flex justify-between"><span>Subtotal</span><span>{formatRp(detail.subtotal)}</span></div>
              <div className="flex justify-between"><span>Diskon</span><span>-{formatRp(detail.discount)}</span></div>
              <div className="flex justify-between"><span>Pajak</span><span>{formatRp(detail.tax)}</span></div>
              <div className="flex justify-between font-bold text-base"><span>Total</span><span>{formatRp(detail.total)}</span></div>
              <div className="flex justify-between"><span>Bayar</span><span>{formatRp(detail.paid)}</span></div>
              <div className="flex justify-between"><span>Kembali</span><span>{formatRp(detail.change)}</span></div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
