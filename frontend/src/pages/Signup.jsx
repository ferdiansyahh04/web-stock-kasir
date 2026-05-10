import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Rocket, Store, Check, X } from 'lucide-react';
import api from '../lib/api';
import { useAuth } from '../store/auth';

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
  const [slugStatus, setSlugStatus] = useState(null); // { available, reason } | null
  const [loading, setLoading] = useState(false);
  const [website, setWebsite] = useState(''); // honeypot
  const formStartedAtRef = useRef(Date.now());

  // Auto-generate slug dari nama toko sampai user mengetik manual di field slug.
  useEffect(() => {
    if (!slugTouched) {
      setForm((f) => ({ ...f, slug: slugify(f.tenantName) }));
    }
  }, [form.tenantName, slugTouched]);

  // Debounced slug availability check
  useEffect(() => {
    if (!form.slug || form.slug.length < 3) {
      setSlugStatus(null);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const { data } = await api.get('/public/check-slug', { params: { slug: form.slug } });
        setSlugStatus(data);
      } catch {
        setSlugStatus(null);
      }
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
        website, // honeypot (harus kosong)
        formStartedAt: formStartedAtRef.current,
      });
      login(data.token, data.user, data.tenant);
      toast.success(`Toko ${data.tenant.name} siap dipakai!`);
      navigate('/dashboard');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal daftar');
    } finally {
      setLoading(false);
    }
  };

  const slugBadge = (() => {
    if (!form.slug || form.slug.length < 3) return null;
    if (!slugStatus) return <span className="text-xs text-slate-400">Memeriksa...</span>;
    if (slugStatus.available) {
      return <span className="text-xs text-emerald-600 flex items-center gap-1"><Check size={14} /> Tersedia</span>;
    }
    const reason = {
      taken: 'Sudah dipakai',
      reserved: 'Dicadangkan',
      invalid: 'Format tidak valid',
    }[slugStatus.reason] || 'Tidak tersedia';
    return <span className="text-xs text-red-600 flex items-center gap-1"><X size={14} /> {reason}</span>;
  })();

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-brand-700 to-slate-900 p-4">
      <div className="w-full max-w-lg">
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-white/10 backdrop-blur mb-3">
            <Store size={32} className="text-white" />
          </div>
          <h1 className="text-2xl font-bold text-white">Daftar Toko Baru</h1>
          <p className="text-white/70 text-sm mt-1">Gratis 14 hari, tanpa kartu kredit</p>
        </div>
        <form onSubmit={submit} className="card p-6 space-y-4">
          <div>
            <label className="label">Nama Toko</label>
            <input type="text" className="input" value={form.tenantName} onChange={set('tenantName')}
              placeholder="Toko Budi Komputer" required minLength={2} />
          </div>
          <div>
            <div className="flex items-center justify-between">
              <label className="label">Kode Toko</label>
              {slugBadge}
            </div>
            <input type="text" className="input" value={form.slug} onChange={setSlug}
              placeholder="tokobudi" required minLength={3} maxLength={40} />
            <p className="text-xs text-slate-400 mt-1">
              URL login: <span className="font-mono">{form.slug || 'kodetoko'}.posiva.my.id</span>
            </p>
          </div>
          <div>
            <label className="label">Nama Pemilik</label>
            <input type="text" className="input" value={form.ownerName} onChange={set('ownerName')}
              placeholder="Budi Santoso" required minLength={2} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Username Admin</label>
              <input type="text" className="input" value={form.username} onChange={set('username')}
                placeholder="admin" required minLength={3} pattern="[a-zA-Z0-9_]+" />
            </div>
            <div>
              <label className="label">Password</label>
              <input type="password" className="input" value={form.password} onChange={set('password')}
                required minLength={6} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Email (opsional)</label>
              <input type="email" className="input" value={form.contactEmail} onChange={set('contactEmail')}
                placeholder="email@toko.com" />
            </div>
            <div>
              <label className="label">HP (opsional)</label>
              <input type="tel" className="input" value={form.contactPhone} onChange={set('contactPhone')}
                placeholder="0812xxxxxxx" />
            </div>
          </div>

          {/* Honeypot — bot auto-fill semua field, user manusia tidak lihat ini */}
          <div aria-hidden="true" style={{ position: 'absolute', left: '-9999px', top: '-9999px', height: 0, width: 0, overflow: 'hidden' }}>
            <label>Website (jangan diisi)</label>
            <input
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
            />
          </div>

          <button type="submit" disabled={loading || (slugStatus && !slugStatus.available)} className="btn-primary w-full">
            <Rocket size={18} /> {loading ? 'Memproses...' : 'Daftar & Mulai'}
          </button>
          <div className="text-xs text-slate-500 text-center pt-3 border-t border-slate-100">
            Sudah punya toko?{' '}
            <Link to="/login" className="text-brand-700 font-semibold hover:underline">
              Login di sini
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
