import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { LogIn, ShieldCheck } from 'lucide-react';
import platformApi from '../lib/platformApi';
import { usePlatformAuth } from '../store/platformAuth';

export default function AdminLogin() {
  const navigate = useNavigate();
  const login = usePlatformAuth((s) => s.login);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { data } = await platformApi.post('/platform/auth/login', {
        username: username.trim().toLowerCase(),
        password,
      });
      login(data.token, data.admin);
      toast.success(`Selamat datang, ${data.admin.name}`);
      navigate('/');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Login gagal');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-900 p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-brand-700 mb-3">
            <ShieldCheck size={32} className="text-white" />
          </div>
          <h1 className="text-2xl font-bold text-white">Posiva Platform</h1>
          <p className="text-slate-400 text-sm mt-1">Super-admin console</p>
        </div>
        <form onSubmit={submit} className="card p-6 space-y-4">
          <div>
            <label className="label">Username</label>
            <input type="text" className="input" value={username}
              onChange={(e) => setUsername(e.target.value)} autoCapitalize="none" autoFocus required />
          </div>
          <div>
            <label className="label">Password</label>
            <input type="password" className="input" value={password}
              onChange={(e) => setPassword(e.target.value)} required />
          </div>
          <button type="submit" disabled={loading} className="btn-primary w-full">
            <LogIn size={16} /> {loading ? 'Memproses...' : 'Masuk'}
          </button>
          <p className="text-xs text-slate-400 text-center pt-2 border-t border-slate-100">
            Akses dibatasi untuk platform operator.
          </p>
        </form>
      </div>
    </div>
  );
}
