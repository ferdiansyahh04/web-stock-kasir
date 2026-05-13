import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { KeyRound, ArrowLeft } from 'lucide-react';
import platformApi from '../lib/platformApi';
import { usePlatformAuth } from '../store/platformAuth';
import { toastApiError } from '../lib/toastError';

export default function AdminChangePassword() {
  const navigate = useNavigate();
  const logout = usePlatformAuth((s) => s.logout);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      return toast.error('Konfirmasi password tidak sama');
    }
    if (newPassword.length < 8) {
      return toast.error('Password minimal 8 karakter');
    }
    if (oldPassword === newPassword) {
      return toast.error('Password baru harus beda dengan yang lama');
    }

    setLoading(true);
    try {
      await platformApi.post('/platform/auth/change-password', {
        oldPassword, newPassword,
      });
      toast.success('Password berhasil diubah. Login ulang diperlukan.');
      setTimeout(() => { logout(); navigate('/login'); }, 800);
    } catch (err) {
      toastApiError(err, 'Gagal mengubah password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <div className="px-8 py-6 bg-white border-b border-slate-200">
        <button onClick={() => navigate(-1)} className="text-sm text-slate-500 hover:text-slate-700 inline-flex items-center gap-1 mb-2">
          <ArrowLeft size={14} /> Kembali
        </button>
        <h1 className="text-2xl font-bold text-slate-800">Ganti Password</h1>
        <p className="text-sm text-slate-500">Platform admin — setelah ganti, perlu login ulang</p>
      </div>

      <div className="p-8">
        <form onSubmit={submit} className="card p-6 max-w-md space-y-4">
          <div>
            <label className="label">Password Saat Ini</label>
            <input type="password" className="input" value={oldPassword}
              onChange={(e) => setOldPassword(e.target.value)} required autoFocus />
          </div>
          <div>
            <label className="label">Password Baru</label>
            <input type="password" className="input" value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)} required minLength={8} />
            <p className="text-xs text-slate-400 mt-1">Minimal 8 karakter, gabungkan huruf, angka, dan simbol.</p>
          </div>
          <div>
            <label className="label">Konfirmasi Password Baru</label>
            <input type="password" className="input" value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)} required minLength={8} />
          </div>
          <button type="submit" disabled={loading} className="btn-primary w-full">
            <KeyRound size={16} /> {loading ? 'Menyimpan...' : 'Ganti Password'}
          </button>
        </form>
      </div>
    </div>
  );
}
