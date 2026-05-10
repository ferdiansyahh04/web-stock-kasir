import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { LogIn, Store } from 'lucide-react';
import api from '../lib/api';
import { useAuth } from '../store/auth';
import { getSlugFromLocation } from '../lib/tenant';

export default function Login() {
  const navigate = useNavigate();
  const login = useAuth((s) => s.login);

  const [slug, setSlug] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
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
      toast.error(err.response?.data?.message || 'Gagal login');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-brand-700 to-slate-900 p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-white/10 backdrop-blur mb-3">
            <Store size={32} className="text-white" />
          </div>
          <h1 className="text-2xl font-bold text-white">Posiva Kasir</h1>
          <p className="text-white/70 text-sm mt-1">Masuk ke toko Anda</p>
        </div>
        <form onSubmit={submit} className="card p-6 space-y-4">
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
            <p className="text-xs text-slate-400 mt-1">
              Kode toko yang kamu buat saat daftar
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
            <input
              type="password"
              className="input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          <button type="submit" disabled={loading} className="btn-primary w-full">
            <LogIn size={18} /> {loading ? 'Memproses...' : 'Masuk'}
          </button>
          <div className="text-xs text-slate-500 text-center pt-3 border-t border-slate-100">
            Belum punya toko?{' '}
            <Link to="/signup" className="text-brand-700 font-semibold hover:underline">
              Daftar gratis
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
