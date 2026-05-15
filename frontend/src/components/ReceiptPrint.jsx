// Komponen struk yang siap cetak ke printer thermal 58mm / 80mm.
//
// Cara kerja print:
//   - Komponen dirender di dalam wrapper `id="receipt-print-area"` mode hidden.
//   - Saat user klik "Cetak", kita panggil window.print().
//   - CSS @media print akan:
//     * hide semua elemen di body KECUALI `#receipt-print-area`
//     * set @page size sesuai paper size (58mm / 80mm)
//     * reset margin/padding, font mono kecil
//   - OS / driver printer yang urus layout sebenarnya ke printer thermal
//     (user tinggal set printer thermal sebagai default printer Windows/macOS).
//
// CSS diset di index.css (lihat blok '@media print').

import { formatRp } from '../lib/format';

export default function ReceiptPrint({ trx, tenant }) {
  if (!trx) return null;

  const paper = tenant?.receiptPaper || '80mm';
  const paperClass = paper === '58mm' ? 'receipt-58' : 'receipt-80';

  const storeName  = tenant?.name || 'Toko Saya';
  const address    = tenant?.receiptAddress;
  const phone      = tenant?.receiptPhone;
  const footer     = tenant?.receiptFooter || 'Terima kasih, sampai jumpa kembali';

  const items = trx.items || [];
  const dt = new Date(trx.createdAt);

  return (
    <div id="receipt-print-area" className={`receipt-paper ${paperClass}`}>
      <div className="receipt-header">
        <div className="receipt-store">{storeName}</div>
        {address && <div className="receipt-sub">{address}</div>}
        {phone && <div className="receipt-sub">Telp: {phone}</div>}
      </div>

      <div className="receipt-meta">
        <div>No: {trx.code}</div>
        <div>
          {dt.toLocaleDateString('id-ID')} {dt.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
        </div>
        {trx.user?.name && <div>Kasir: {trx.user.name}</div>}
      </div>

      <div className="receipt-hr" />

      <div className="receipt-items">
        {items.map((it, idx) => (
          <div key={it.id || idx} className="receipt-item">
            <div className="receipt-item-name">{it.productName || it.name}</div>
            <div className="receipt-item-line">
              <span>
                {it.quantity} x {formatRp(it.sellPrice)}
              </span>
              <span>{formatRp(it.subtotal ?? it.sellPrice * it.quantity)}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="receipt-hr" />

      <div className="receipt-totals">
        <Row label="Subtotal" value={formatRp(trx.subtotal)} />
        {trx.discount > 0 && <Row label="Diskon" value={`-${formatRp(trx.discount)}`} />}
        {trx.tax > 0 && <Row label="Pajak" value={formatRp(trx.tax)} />}
        {trx.pointsRedeemed > 0 && <Row label={`Tukar ${trx.pointsRedeemed} poin`} value={`-${formatRp(trx.pointsRedeemed * (tenant?.loyaltyRedeemRate || 1))}`} />}
        <Row label="TOTAL" value={formatRp(trx.total)} bold />
        <Row label={`Bayar (${trx.paymentType})`} value={formatRp(trx.paid)} />
        {trx.paymentRef && <Row label="Ref" value={trx.paymentRef} />}
        <Row label="Kembali" value={formatRp(trx.change)} />
      </div>

      {trx.customer && (
        <>
          <div className="receipt-hr" />
          <div className="receipt-loyalty">
            <div>Member: {trx.customer.name}</div>
            <div>HP: {trx.customer.phone}</div>
            {trx.pointsEarned > 0 && <div>Poin diperoleh: +{trx.pointsEarned}</div>}
            <div>Total poin: <b>{trx.customer.totalPoints}</b></div>
          </div>
        </>
      )}

      <div className="receipt-hr" />

      <div className="receipt-footer">{footer}</div>
      {tenant?.limits?.showBranding && (
        <div className="receipt-branding">Powered by Posiva</div>
      )}
    </div>
  );
}

function Row({ label, value, bold }) {
  return (
    <div className={`receipt-row ${bold ? 'receipt-bold' : ''}`}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}

// Helper: trigger print dari luar. Dipanggil setelah modal siap.
// Inject @page size dinamis (58mm vs 80mm) lewat style tag karena
// @page tidak bisa diganti via class CSS biasa.
export function printReceipt(paper = '80mm') {
  const size = paper === '58mm' ? '58mm auto' : '80mm auto';
  // Bersihkan style lama kalau ada
  document.getElementById('receipt-page-size')?.remove();
  const style = document.createElement('style');
  style.id = 'receipt-page-size';
  style.textContent = `@media print { @page { size: ${size}; margin: 0; } }`;
  document.head.appendChild(style);

  setTimeout(() => {
    window.print();
    // Cleanup setelah dialog print ditutup
    setTimeout(() => style.remove(), 500);
  }, 100);
}
