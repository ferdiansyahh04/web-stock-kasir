import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Rocket, Check, X, Eye, EyeOff, ShoppingCart, BarChart3, Zap, ShieldCheck } from 'lucide-react';
import api, { toastApiError } from '../lib/api';
import { useAuth } from '../store/auth';
import Logo from '../components/Logo';

function slugify(s) {
  return s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

export default function Signup() {
  const navigate = useNavigate();
  const login = useAuth((s) => s.login);

  const [form, setForm] = useState({
    tenantName: '',
    slug: '',
    ownerName: '',
    username: '',
    password: '',
    contactEmail: '',
    contactPhone: '',
  });
  const [slugTouched, setSlugTouched] = useState(false);
  const [slugStatus, setSlugStatus] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showPwd, setShowPwd] = useState(false);
  const [website, setWebsite] = useState(''); // honeypot
  const formStartedAtRef = useRef(Date.now());

  useEffect(() => {
    if (!slugTouched) {
      setForm((f) => ({ ...f, slug: slugify(f.tenantName) }));
    }
  }, [form.tenantName, slugTouched]);

  useEffect(() => {
    if (!form.slug || form.slug.length < 3) { setSlugStatus(null); return; }
    const t = setTimeout(async () => {
      try {
        const { data } = await api.get('/public/check-slug', { params: { slug: form.slug } });
        setSlugStatus(data);
      } catch { setSlugStatus(null); }
    }, 400);
    return () => clearTimeout(t);
  }, [form.slug]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setSlug = (e) => {
    setSlugTouched(true);
    setForm((f) => ({ ...f, slug: slugify(e.target.value) }));
  };

  const submit = async (e) => {
    e.preventDefault();
    if (slugStatus && slugStatus.available === false) {
      toast.error('Kode toko belum tersedia');
      return;
    }
    setLoading(true);
    try {
      const { data } = await api.post('/public/signup', {
        tenantName: form.tenantName.trim(),
        slug: form.slug.trim(),
        ownerName: form.ownerName.trim(),
        username: form.username.trim().toLowerCase(),
        password: form.password,
        contactEmail: form.contactEmail.trim() || null,
        contactPhone: form.contactPhone.trim() || null,
        website,
        formStartedAt: formStartedAtRef.current,
      });
      login(data.token, data.user, data.tenant);
      toast.success(`Toko ${data.tenant.name} siap dipakai!`);
      navigate('/dashboard');
    } catch (err) {
      toastApiError(err, 'Gagal daftar');
    } finally {
      setLoading(false);
    }
  };

  const slugBadge = (() => {
    if (!form.slug || form.slug.length < 3) return null;
    if (!slugStatus) return <span className="text-xs text-ink-faint">Memeriksa...</span>;
    if (slugStatus.available) {
      return <span className="text-xs text-emerald-600 flex items-center gap-1"><Check size={14} /> Tersedia</span>;
    }
    const reason = {
      taken: 'Sudah dipakai',
      reserved: 'Dicadangkan',
      invalid: 'Format tidak valid',
    }[slugStatus.reason] || 'Tidak tersedia';
    return <span className="text-xs text-rose-600 flex items-center gap-1"><X size={14} /> {reason}</span>;
  })();

  return (
    <div className="min-h-screen grid lg:grid-cols-[1.05fr_1fr] auth-hero relative">
      {/* Hero panel (kiri) */}
      <div className="relative hidden lg:flex flex-col justify-between p-12 text-white overflow-hidden">
        <div className="flex items-center gap-3">
          <div className="relative">
            <div className="absolute inset-0 bg-brand-400/40 blur-xl rounded-2xl" />
            <div className="relative w-14 h-14 rounded-2xl bg-gradient-to-br from-brand-300 to-brand-600 flex items-center justify-center shadow-glow">
              <Logo size={40} />
            </div>
          </div>
          <div>
            <div className="text-xl font-bold tracking-tight">Posiva</div>
            <div className="text-xs text-white/60">Smart POS for modern shops</div>
          </div>
        </div>

        <div className="max-w-lg">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-400/20 text-emerald-200 text-xs font-semibold border border-emerald-400/30 mb-5">
            <Rocket size={12} />
            14 hari gratis, tanpa kartu kredit
          </div>
          <h2 className="text-4xl xl:text-5xl font-bold tracking-tight leading-tight">
            Mulai jualan lebih pintar dalam <span className="bg-gradient-to-r from-brand-300 to-cyan-200 bg-clip-text text-transparent">5 menit</span>.
          </h2>
          <p className="mt-4 text-white/70 text-base leading-relaxed">
            Buat toko, tambah produk, dan langsung transaksi. Tidak perlu install apa-apa.
          </p>

          <div className="mt-10 space-y-3">
            <HeroBullet icon={ShoppingCart} title="Kasir yang ngebut" desc="Scan barcode, pilih produk, cetak struk thermal." />
            <HeroBullet icon={BarChart3} title="Laporan yang hidup" desc="Grafik penjualan, laba, produk terlaris — up to date." />
            <HeroBullet icon={Zap} title="Multi-user + multi-role" desc="Admin, kasir, gudang. Setiap orang lihat apa yang dia butuh." />
            <HeroBullet icon={ShieldCheck} title="Data kamu aman" desc="Backup otomatis. Audit log setiap perubahan." />
          </div>
        </div>

        <div className="text-xs text-white/40">
          © {new Date().getFullYear()} Posiva. Crafted for Indonesian shops.
        </div>
      </div>

      {/* Form (kanan) */}
      <div className="relative flex items-center justify-center p-4 sm:p-8 bg-surface-muted overflow-y-auto">
        <div className="w-full max-w-lg py-4">
          <div className="lg:hidden text-center mb-6">
            <Logo size={72} className="mx-auto mb-2" />
            <div className="text-lg font-bold text-ink">Posiva</div>
            <div className="text-xs text-ink-faint">Smart POS</div>
          </div>

          <div className="card p-6 sm:p-8 animate-fade-in-up">
            <div className="mb-6">
              <div className="text-xs font-semibold tracking-[0.14em] uppercase text-brand-600 dark:text-brand-400">
                Daftar baru
              </div>
              <h1 className="text-2xl font-bold tracking-tight mt-1">Buat toko kamu</h1>
              <p className="text-sm text-ink-muted mt-1">
                Gratis 14 hari, bisa batal kapan saja.
              </p>
            </div>

            <form onSubmit={submit} className="space-y-4">
              <div>
                <label className="label">Nama Toko</label>
                <input
                  type="text" className="input"
                  value={form.tenantName} onChange={set('tenantName')}
                  placeholder="Toko Budi Komputer" required minLength={2}
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="label mb-0">Kode Toko</label>
                  {slugBadge}
                </div>
                <input
                  type="text" className="input font-mono"
                  value={form.slug} onChange={setSlug}
                  placeholder="tokobudi" required minLength={3} maxLength={40}
                />
                <p className="text-xs text-ink-faint mt-1">
                  URL login: <span className="font-mono text-ink-muted">{form.slug || 'kodetoko'}.posiva.my.id</span>
                </p>
              </div>
              <div>
                <label className="label">Nama Pemilik</label>
                <input
                  type="text" className="input"
                  value={form.ownerName} onChange={set('ownerName')}
                  placeholder="Budi Santoso" required minLength={2}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="label">Username Admin</label>
                  <input
                    type="text" className="input"
                    value={form.username} onChange={set('username')}
                    placeholder="admin" required minLength={3} pattern="[a-zA-Z0-9_]+"
                  />
                </div>
                <div>
                  <label className="label">Password</label>
                  <div className="relative">
                    <input
                      type={showPwd ? 'text' : 'password'}
                      className="input pr-10"
                      value={form.password} onChange={set('password')}
                      required minLength={6}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPwd((v) => !v)}
                      className="absolute inset-y-0 right-0 px-3 text-ink-faint hover:text-ink"
                      tabIndex={-1}
                    >
                      {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="label">Email (opsional)</label>
                  <input
                    type="email" className="input"
                    value={form.contactEmail} onChange={set('contactEmail')}
                    placeholder="email@toko.com"
                  />
                </div>
                <div>
                  <label className="label">HP (opsional)</label>
                  <input
                    type="tel" className="input"
                    value={form.contactPhone} onChange={set('contactPhone')}
                    placeholder="0812xxxxxxx"
                  />
                </div>
              </div>

              {/* Honeypot */}
              <div aria-hidden="true" style={{ position: 'absolute', left: '-9999px', top: '-9999px', height: 0, width: 0, overflow: 'hidden' }}>
                <label>Website (jangan diisi)</label>
                <input
                  type="text" tabIndex={-1} autoComplete="off"
                  value={website} onChange={(e) => setWebsite(e.target.value)}
                />
              </div>

              <button
                type="submit"
                disabled={loading || (slugStatus && !slugStatus.available)}
                className="btn-primary btn-lg w-full"
              >
                <Rocket size={18} /> {loading ? 'Memproses...' : 'Daftar & Mulai Gratis'}
              </button>

              <div className="text-sm text-ink-muted text-center pt-4 border-t border-line">
                Sudah punya toko?{' '}
                <Link to="/login" className="text-brand-600 dark:text-brand-400 font-semibold hover:underline">
                  Login di sini
                </Link>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

function HeroBullet({ icon: Icon, title, desc }) {
  return (
    <div className="flex items-start gap-3">
      <div className="mt-0.5 w-9 h-9 rounded-lg bg-white/10 border border-white/10 backdrop-blur flex items-center justify-center text-brand-300 shrink-0">
        <Icon size={16} />
      </div>
      <div>
        <div className="font-semibold text-white">{title}</div>
        <div className="text-sm text-white/60 leading-relaxed">{desc}</div>
      </div>
    </div>
  );
}
