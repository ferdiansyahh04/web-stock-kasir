export const formatRp = (n) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 })
    .format(Number(n || 0));

export const formatDate = (d) => new Date(d).toLocaleString('id-ID', {
  day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
});

export const formatDateShort = (d) => new Date(d).toLocaleDateString('id-ID', {
  day: '2-digit', month: 'short', year: 'numeric',
});
