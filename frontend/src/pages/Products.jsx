import { useEffect, useState } from 'react';
import { Plus, Search, Edit2, Trash2, Package, Upload, Download, Lock, ImageIcon } from 'lucide-react';
import toast from 'react-hot-toast';
import api, { toastApiError } from '../lib/api';
import { useAuth, canUseFeature, getQuota } from '../store/auth';
import { formatRp } from '../lib/format';
import PageHeader from '../components/PageHeader';
import Modal from '../components/Modal';
import { confirm as confirmDialog } from '../components/ConfirmDialog';
import ImageUpload from '../components/ImageUpload';

const empty = {
  sku: '', barcode: '', name: '', description: '', unit: 'pcs',
  costPrice: 0, sellPrice: 0, stock: 0, minStock: 0, categoryId: '', isActive: true,
  imageUrl: null, imageThumbUrl: null,
};

export default function Products() {
  const { user, tenant } = useAuth();
  const isAdmin = user?.role === 'admin';
  const canImport = canUseFeature(tenant, 'canImportExcel');
  const productQuota = getQuota(tenant, 'product');
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(empty);
  const [editId, setEditId] = useState(null);
  const [loading, setLoading] = useState(false);

  // Import Excel state
  const [importOpen, setImportOpen] = useState(false);
  const [importFile, setImportFile] = useState(null);
  const [importPreview, setImportPreview] = useState(null); // { summary, preview }
  const [importLoading, setImportLoading] = useState(false);

  const load = () => {
    api.get('/products', { params: { q: q || undefined, categoryId: filter || undefined } })
      .then((r) => setProducts(r.data));
  };

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [q, filter]);
  useEffect(() => { api.get('/categories').then((r) => setCategories(r.data)); }, []);

  const openCreate = () => { setForm(empty); setEditId(null); setOpen(true); };
  const openEdit = (p) => {
    setForm({
      sku: p.sku, barcode: p.barcode || '', name: p.name, description: p.description || '',
      unit: p.unit, costPrice: p.costPrice, sellPrice: p.sellPrice, stock: p.stock,
      minStock: p.minStock, categoryId: p.categoryId || '', isActive: p.isActive,
      imageUrl: p.imageUrl || null, imageThumbUrl: p.imageThumbUrl || null,
    });
    setEditId(p.id);
    setOpen(true);
  };

  const uploadImage = async (file) => {
    if (!editId) {
      toast.error('Simpan produk dulu, baru upload foto');
      return;
    }
    const fd = new FormData();
    fd.append('file', file);
    const { data } = await api.post(`/products/${editId}/image`, fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    setForm((f) => ({ ...f, imageUrl: data.imageUrl, imageThumbUrl: data.imageThumbUrl }));
    toast.success('Foto berhasil diupload');
    load();
  };

  const deleteImage = async () => {
    if (!editId) return;
    if (!(await confirmDialog({
      title: 'Hapus foto produk?',
      message: 'Foto akan dihapus permanen. Kamu bisa upload yang baru kapan saja.',
      confirmLabel: 'Hapus',
      tone: 'danger',
    }))) return;
    await api.delete(`/products/${editId}/image`);
    setForm((f) => ({ ...f, imageUrl: null, imageThumbUrl: null }));
    toast.success('Foto dihapus');
    load();
  };

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const payload = {
        ...form,
        costPrice: Number(form.costPrice),
        sellPrice: Number(form.sellPrice),
        stock: Number(form.stock),
        minStock: Number(form.minStock),
        categoryId: form.categoryId ? Number(form.categoryId) : null,
        barcode: form.barcode || null,
      };
      if (editId) {
        delete payload.stock;
        await api.put(`/products/${editId}`, payload);
        toast.success('Produk diperbarui');
      } else {
        await api.post('/products', payload);
        toast.success('Produk ditambahkan');
      }
      setOpen(false);
      load();
    } catch (err) {
      toastApiError(err, 'Gagal menyimpan');
    } finally {
      setLoading(false);
    }
  };

  const remove = async (p) => {
    if (!(await confirmDialog({
      title: `Nonaktifkan produk ${p.name}?`,
      message: 'Produk akan disembunyikan dari daftar POS. Bisa diaktifkan kembali lewat edit.',
      confirmLabel: 'Nonaktifkan',
      tone: 'danger',
    }))) return;
    try {
      await api.delete(`/products/${p.id}`);
      toast.success('Produk dinonaktifkan');
      load();
    } catch (err) {
      toastApiError(err, 'Gagal');
    }
  };

  // ---------- Import Excel handlers ----------
  const downloadTemplate = async () => {
    try {
      const { data } = await api.get('/products/import/template', { responseType: 'blob' });
      const url = URL.createObjectURL(data);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'template-import-produk.xlsx';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error('Gagal download template');
    }
  };

  const openImport = () => {
    setImportFile(null);
    setImportPreview(null);
    setImportOpen(true);
  };

  const previewImport = async () => {
    if (!importFile) return toast.error('Pilih file Excel dulu');
    setImportLoading(true);
    try {
      const fd = new FormData();
      fd.append('file', importFile);
      const { data } = await api.post('/products/import?dryRun=true', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setImportPreview(data);
    } catch (err) {
      toastApiError(err, 'Gagal parse file');
    } finally {
      setImportLoading(false);
    }
  };

  const confirmImport = async () => {
    if (!importFile) return;
    if (!importPreview || importPreview.summary.errors > 0) {
      return toast.error('Masih ada baris error, perbaiki file dulu');
    }
    if (!(await confirmDialog({
      title: `Import ${importPreview.summary.valid} produk?`,
      message: 'SKU yang sudah ada akan di-update; SKU baru akan dibuat. Stok dan harga akan disesuaikan dengan file.',
      confirmLabel: 'Ya, import sekarang',
      tone: 'primary',
    }))) return;

    setImportLoading(true);
    try {
      const fd = new FormData();
      fd.append('file', importFile);
      const { data } = await api.post('/products/import', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      toast.success(`Berhasil: ${data.summary.created} baru, ${data.summary.updated} update`);
      setImportOpen(false);
      setImportFile(null);
      setImportPreview(null);
      load();
    } catch (err) {
      toastApiError(err, 'Gagal import');
    } finally {
      setImportLoading(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Produk"
        subtitle={productQuota.isUnlimited
          ? 'Master data barang'
          : `Master data barang · ${productQuota.current}/${productQuota.limit} produk`
        }
        actions={isAdmin && (
          <>
            {canImport ? (
              <button onClick={openImport} className="btn-secondary"><Upload size={16} /> Import Excel</button>
            ) : (
              <button onClick={() => toast('Upgrade ke PRO untuk import Excel', { icon: '🔒' })}
                className="btn-secondary text-slate-400 cursor-help" title="Plan FREE tidak bisa import Excel">
                <Lock size={14} /> Import Excel
              </button>
            )}
            <button onClick={openCreate} className="btn-primary"><Plus size={18} /> Tambah Produk</button>
          </>
        )}
      />

      {!productQuota.isUnlimited && productQuota.percent >= 80 && (
        <div className="px-4 lg:px-8 pt-4">
          <div className={`card p-3 flex items-center gap-3 border-l-4 ${
            productQuota.percent >= 100 ? 'border-red-500 bg-red-50' : 'border-amber-500 bg-amber-50'
          }`}>
            <div className="flex-1 text-sm">
              <div className="font-semibold text-slate-800">
                {productQuota.percent >= 100
                  ? `Kuota produk tercapai (${productQuota.current}/${productQuota.limit})`
                  : `Hampir mencapai kuota produk (${productQuota.current}/${productQuota.limit})`}
              </div>
              <div className="text-xs text-slate-600">Upgrade ke plan PRO untuk unlimited produk.</div>
            </div>
          </div>
        </div>
      )}

      <div className="p-4 lg:p-8">
        <div className="card mb-4 p-4 flex gap-3 flex-wrap">
          <div className="relative flex-1 min-w-[200px]">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} className="input pl-9"
              placeholder="Cari nama / SKU / barcode..." />
          </div>
          <select value={filter} onChange={(e) => setFilter(e.target.value)} className="input sm:max-w-xs">
            <option value="">Semua kategori</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>

        <div className="card overflow-hidden">
          <div className="table-wrap">
          <table className="w-full">
            <thead>
              <tr>
                <th className="table-th w-16">Foto</th>
                <th className="table-th">SKU</th>
                <th className="table-th">Nama</th>
                <th className="table-th">Kategori</th>
                <th className="table-th text-right">Harga Jual</th>
                <th className="table-th text-right">Stok</th>
                <th className="table-th">Status</th>
                {isAdmin && <th className="table-th text-right">Aksi</th>}
              </tr>
            </thead>
            <tbody>
              {products.length === 0 && (
                <tr><td colSpan={isAdmin ? 8 : 7} className="text-center py-8 text-slate-400">
                  <Package size={32} className="mx-auto mb-2 opacity-50" />
                  Belum ada produk
                </td></tr>
              )}
              {products.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50">
                  <td className="table-td">
                    {p.imageThumbUrl ? (
                      <img
                        src={p.imageThumbUrl}
                        alt={p.name}
                        className="w-10 h-10 object-cover rounded-lg border border-line bg-surface-muted"
                        loading="lazy"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-lg bg-surface-muted border border-line flex items-center justify-center text-ink-faint">
                        <ImageIcon size={16} />
                      </div>
                    )}
                  </td>
                  <td className="table-td font-mono text-xs">{p.sku}</td>
                  <td className="table-td">
                    <div className="font-medium">{p.name}</div>
                    {p.barcode && <div className="text-xs text-slate-400">Barcode: {p.barcode}</div>}
                  </td>
                  <td className="table-td text-slate-600">{p.category?.name || '-'}</td>
                  <td className="table-td text-right font-semibold">{formatRp(p.sellPrice)}</td>
                  <td className="table-td text-right">
                    <span className={p.stock <= p.minStock ? 'text-red-600 font-semibold' : ''}>
                      {p.stock} {p.unit}
                    </span>
                    {p.stock <= p.minStock && (
                      <div className="text-[10px] text-red-500">⚠ minimum {p.minStock}</div>
                    )}
                  </td>
                  <td className="table-td">
                    {p.isActive
                      ? <span className="badge bg-emerald-100 text-emerald-700">Aktif</span>
                      : <span className="badge bg-slate-100 text-slate-500">Nonaktif</span>}
                  </td>
                  {isAdmin && (
                    <td className="table-td text-right">
                      <button onClick={() => openEdit(p)} className="p-2 hover:bg-slate-100 rounded" title="Edit">
                        <Edit2 size={16} />
                      </button>
                      <button onClick={() => remove(p)} className="p-2 hover:bg-red-50 text-red-600 rounded" title="Nonaktifkan">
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

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={editId ? 'Edit Produk' : 'Tambah Produk'}
        size="lg"
        footer={
          <>
            <button onClick={() => setOpen(false)} className="btn-secondary">Batal</button>
            <button onClick={submit} disabled={loading} className="btn-primary">
              {loading ? 'Menyimpan...' : 'Simpan'}
            </button>
          </>
        }
      >
        <form onSubmit={submit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="label">SKU</label>
            <input className="input" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} required />
          </div>
          <div>
            <label className="label">Barcode</label>
            <input className="input" value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} />
          </div>
          <div className="col-span-2">
            <label className="label">Nama Produk</label>
            <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          </div>
          <div>
            <label className="label">Kategori</label>
            <select className="input" value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
              <option value="">- Pilih -</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Satuan</label>
            <input className="input" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} />
          </div>
          <div>
            <label className="label">Harga Beli</label>
            <input type="number" min="0" step="1" inputMode="numeric" className="input tnum" value={form.costPrice} onChange={(e) => setForm({ ...form, costPrice: e.target.value })} />
          </div>
          <div>
            <label className="label">Harga Jual</label>
            <input type="number" min="0" step="1" inputMode="numeric" className="input tnum" value={form.sellPrice} onChange={(e) => setForm({ ...form, sellPrice: e.target.value })} />
          </div>
          {!editId && (
            <div>
              <label className="label">Stok Awal</label>
              <input type="number" min="0" step="1" inputMode="numeric" className="input tnum" value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} />
            </div>
          )}
          <div>
            <label className="label">Stok Minimum</label>
            <input type="number" min="0" step="1" inputMode="numeric" className="input tnum" value={form.minStock} onChange={(e) => setForm({ ...form, minStock: e.target.value })} />
          </div>
          <div className="col-span-2">
            <label className="label">Foto Produk</label>
            <ImageUpload
              value={form.imageUrl}
              onUpload={uploadImage}
              onDelete={deleteImage}
              disabled={!editId}
              hint={editId
                ? 'Seret file gambar atau klik untuk pilih. Otomatis di-resize ke WEBP.'
                : 'Simpan produk dulu supaya bisa upload foto. Foto akan otomatis ter-link ke SKU yang baru dibuat.'}
            />
          </div>
          <div className="col-span-2">
            <label className="label">Deskripsi</label>
            <textarea rows={2} className="input" value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
        </form>
      </Modal>

      {/* ==== MODAL IMPORT EXCEL ==== */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import Produk dari Excel"
        size="xl"
        footer={
          <>
            <button onClick={() => setImportOpen(false)} className="btn-secondary">Tutup</button>
            {importPreview && importPreview.summary.valid > 0 && importPreview.summary.errors === 0 && (
              <button onClick={confirmImport} disabled={importLoading} className="btn-primary">
                {importLoading ? 'Mengimport...' : `Import ${importPreview.summary.valid} Produk`}
              </button>
            )}
          </>
        }
      >
        <div className="space-y-4">
          {!importPreview && (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 text-sm space-y-2">
              <p className="font-semibold text-blue-900">Langkah-langkah:</p>
              <ol className="list-decimal list-inside text-blue-800 space-y-1">
                <li>Download template Excel di bawah</li>
                <li>Isi data produk kamu (kolom <b>sku</b>, <b>nama</b>, <b>harga_jual</b> wajib diisi)</li>
                <li>Upload file dan klik <b>Preview</b> untuk cek data</li>
                <li>Kalau semua valid, klik <b>Import</b> untuk simpan</li>
              </ol>
              <p className="text-xs text-blue-700 pt-1">
                Produk dengan SKU yang sudah ada akan di-<b>update</b>, yang belum ada akan <b>dibuat baru</b>.
                Kategori baru akan otomatis dibuat.
              </p>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button onClick={downloadTemplate} className="btn-secondary text-sm">
              <Download size={14} /> Download Template
            </button>
            <label className="btn-secondary text-sm cursor-pointer">
              <Upload size={14} /> Pilih File
              <input
                type="file"
                accept=".xlsx,.xls"
                onChange={(e) => { setImportFile(e.target.files[0]); setImportPreview(null); }}
                className="hidden"
              />
            </label>
            {importFile && (
              <div className="flex items-center text-sm text-slate-700 bg-slate-100 px-3 rounded">
                📄 {importFile.name}
              </div>
            )}
            {importFile && (
              <button onClick={previewImport} disabled={importLoading} className="btn-primary text-sm">
                {importLoading ? 'Memproses...' : 'Preview'}
              </button>
            )}
          </div>

          {importPreview && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-3">
                <div className="card p-3 text-center">
                  <div className="text-2xl font-bold">{importPreview.summary.total}</div>
                  <div className="text-xs text-slate-500">Total Baris</div>
                </div>
                <div className="card p-3 text-center bg-emerald-50">
                  <div className="text-2xl font-bold text-emerald-700">{importPreview.summary.valid}</div>
                  <div className="text-xs text-emerald-600">Valid</div>
                </div>
                <div className="card p-3 text-center bg-red-50">
                  <div className="text-2xl font-bold text-red-700">{importPreview.summary.errors}</div>
                  <div className="text-xs text-red-600">Error</div>
                </div>
              </div>

              {importPreview.summary.errors > 0 && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm">
                  <div className="font-semibold text-red-900 mb-2">❌ Ada baris yang tidak valid:</div>
                  <div className="max-h-48 overflow-y-auto space-y-1">
                    {importPreview.preview.filter(p => p.error).map((p, i) => (
                      <div key={i} className="text-xs text-red-800">
                        <b>Baris {p.row}:</b> {p.error}
                      </div>
                    ))}
                  </div>
                  <p className="text-xs text-red-700 mt-2 italic">
                    Perbaiki file Excel, lalu upload ulang.
                  </p>
                </div>
              )}

              {importPreview.summary.valid > 0 && (
                <div>
                  <div className="text-sm font-semibold text-slate-700 mb-2">Preview 10 baris valid:</div>
                  <div className="border rounded-lg overflow-hidden max-h-64 overflow-y-auto">
                    <div className="overflow-x-auto">
                    <table className="w-full text-xs min-w-[520px]">
                      <thead className="bg-slate-50 sticky top-0">
                        <tr>
                          <th className="p-2 text-left">Row</th>
                          <th className="p-2 text-left">SKU</th>
                          <th className="p-2 text-left">Nama</th>
                          <th className="p-2 text-left">Kategori</th>
                          <th className="p-2 text-right">Harga Jual</th>
                          <th className="p-2 text-right">Stok</th>
                        </tr>
                      </thead>
                      <tbody>
                        {importPreview.preview.filter(p => !p.error).slice(0, 10).map((p, i) => (
                          <tr key={i} className="border-t">
                            <td className="p-2 text-slate-400">{p.row}</td>
                            <td className="p-2 font-mono">{p.data.sku}</td>
                            <td className="p-2">{p.data.name}</td>
                            <td className="p-2">{p.data.category || '-'}</td>
                            <td className="p-2 text-right">{formatRp(p.data.sellPrice)}</td>
                            <td className="p-2 text-right">{p.data.stock}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
