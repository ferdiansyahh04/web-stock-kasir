import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  LogIn, Eye, EyeOff, ShoppingCart, BarChart3, Zap, ShieldCheck,
} from 'lucide-react';
import api, { toastApiError } from '../lib/api';
import { useAuth } from '../store/auth';
import { getSlugFromLocation } from '../lib/tenant';
import Logo from '../components/Logo';

export default function Login() {
  const navigate = useNavigate();
  const login = useAuth((s) => s.login);

  const [slug, setSlug] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const auto = getSlugFromLocation();
    if (auto) setSlug(auto);
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { data } = await api.post('/auth/login', {
        slug: slug.trim().toLowerCase(),
        username: username.trim().toLowerCase(),
        password,
      });
      login(data.token, data.user, data.tenant);
      toast.success(`Selamat datang, ${data.user.name}`);
      if (data.user.mustChangePwd) navigate('/change-password');
      else navigate('/dashboard');
    } catch (err) {
      toastApiError(err, 'Gagal login');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-[1.05fr_1fr] auth-hero relative">
      {/* ============== Hero panel (kiri, hidden di mobile) ============== */}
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

        <div className="relative z-10 max-w-lg">
          <h2 className="text-4xl xl:text-5xl font-bold tracking-tight leading-tight">
            Kelola toko kamu dengan <span className="bg-gradient-to-r from-brand-300 to-cyan-200 bg-clip-text text-transparent">elegan</span> dan cepat.
          </h2>
          <p className="mt-4 text-white/70 text-base leading-relaxed">
            Kasir, stok, laporan, dan pelanggan dalam satu layar. Dibuat untuk toko komputer, minimarket, kelontong, dan UMKM Indonesia.
          </p>

          <div className="mt-10 grid grid-cols-2 gap-3 max-w-md">
            <FeaturePill icon={ShoppingCart} text="Kasir kilat" />
            <FeaturePill icon={BarChart3} text="Laporan real-time" />
            <FeaturePill icon={Zap} text="Ringan & cepat" />
            <FeaturePill icon={ShieldCheck} text="Data aman" />
          </div>
        </div>

        <div className="relative z-10 text-xs text-white/40">
          © {new Date().getFullYear()} Posiva. Crafted for Indonesian shops.
        </div>

        {/* Dekorasi kartu mengambang — visual garnish saja. */}
        <FloatingStatCard />
      </div>

      {/* ============== Form panel (kanan) ============== */}
      <div className="relative flex items-center justify-center p-4 sm:p-8 bg-surface-muted overflow-y-auto">
        <div className="w-full max-w-md">
          {/* Logo kecil untuk mobile */}
          <div className="lg:hidden text-center mb-6">
            <Logo size={72} className="mx-auto mb-2" />
            <div className="text-lg font-bold text-ink">Posiva</div>
            <div className="text-xs text-ink-faint">Smart POS</div>
          </div>

          <div className="card p-6 sm:p-8 animate-fade-in-up">
            <div className="mb-6">
              <div className="text-xs font-semibold tracking-[0.14em] uppercase text-brand-600 dark:text-brand-400">
                Masuk ke Posiva
              </div>
              <h1 className="text-2xl font-bold tracking-tight mt-1">Selamat datang kembali</h1>
              <p className="text-sm text-ink-muted mt-1">
                Masukkan kredensial toko kamu untuk lanjut.
              </p>
            </div>

            <form onSubmit={submit} className="space-y-4">
              <div>
                <label className="label">Kode Toko</label>
                <input
                  type="text"
                  className="input"
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder="contoh: tokobudi"
                  autoCapitalize="none"
                  autoFocus={!slug}
                  required
                />
                <p className="text-xs text-ink-faint mt-1">
                  Kode toko yang dibuat saat daftar.
                </p>
              </div>
              <div>
                <label className="label">Username</label>
                <input
                  type="text"
                  className="input"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoCapitalize="none"
                  autoFocus={!!slug}
                  required
                />
              </div>
              <div>
                <label className="label">Password</label>
                <div className="relative">
                  <input
                    type={showPwd ? 'text' : 'password'}
                    className="input pr-11"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((v) => !v)}
                    className="absolute inset-y-0 right-0 px-3 text-ink-faint hover:text-ink"
                    tabIndex={-1}
                    aria-label={showPwd ? 'Sembunyikan password' : 'Tampilkan password'}
                  >
                    {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <button type="submit" disabled={loading} className="btn-primary btn-lg w-full">
                <LogIn size={18} />
                {loading ? 'Memproses...' : 'Masuk'}
              </button>

              <div className="text-sm text-ink-muted text-center pt-4 border-t border-line">
                Belum punya toko?{' '}
                <Link to="/signup" className="text-brand-600 dark:text-brand-400 font-semibold hover:underline">
                  Daftar gratis →
                </Link>
              </div>
            </form>
          </div>

          <div className="mt-4 text-center text-xs text-ink-faint">
            Dengan masuk, kamu setuju pada syarat & ketentuan Posiva.
          </div>
        </div>
      </div>
    </div>
  );
}

function FeaturePill({ icon: Icon, text }) {
  return (
    <div className="flex items-center gap-2.5 px-4 py-3 rounded-xl bg-white/5 border border-white/10 backdrop-blur">
      <div className="w-8 h-8 rounded-lg bg-brand-500/20 text-brand-300 flex items-center justify-center">
        <Icon size={16} />
      </div>
      <span className="text-sm font-medium text-white/90">{text}</span>
    </div>
  );
}

/* Kartu dekoratif: memberi "aura" produk yang sudah jadi tanpa pakai screenshot. */
function FloatingStatCard() {
  return (
    <div className="pointer-events-none select-none absolute right-10 bottom-32 w-64 animate-float hidden xl:block">
      <div className="relative">
        <div className="absolute inset-0 bg-brand-400/30 blur-2xl rounded-3xl" />
        <div className="relative rounded-2xl bg-white/95 text-slate-900 p-4 shadow-2xl border border-white/20">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Penjualan hari ini
            </span>
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700">
              +12%
            </span>
          </div>
          <div className="text-2xl font-bold tnum">Rp 4.287.500</div>
          <div className="flex items-end gap-0.5 h-10 mt-3">
            {[40, 55, 35, 70, 45, 80, 65, 90].map((h, i) => (
              <div
                key={i}
                className="flex-1 rounded-sm bg-gradient-to-t from-brand-500 to-brand-300"
                style={{ height: `${h}%` }}
              />
            ))}
          </div>
          <div className="mt-2 text-[10px] text-slate-400">87 transaksi — 14 hari terakhir</div>
        </div>
      </div>
    </div>
  );
}
