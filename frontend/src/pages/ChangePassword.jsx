import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../lib/api';
import PageHeader from '../components/PageHeader';

export default function ChangePassword() {
  const navigate = useNavigate();
  const [oldPassword, setOld] = useState('');
  const [newPassword, setNew] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (newPassword !== confirm) return toast.error('Konfirmasi password tidak cocok');
    if (newPassword.length < 6) return toast.error('Password minimal 6 karakter');
    setLoading(true);
    try {
      await api.post('/auth/change-password', { oldPassword, newPassword });
      toast.success('Password berhasil diubah');
      navigate('/dashboard');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal ubah password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <PageHeader title="Ganti Password" subtitle="Pastikan password baru aman dan mudah diingat" />
      <div className="p-8">
        <form onSubmit={submit} className="card p-6 max-w-md space-y-4">
          <div>
            <label className="label">Password lama</label>
            <input type="password" className="input" value={oldPassword}
              onChange={(e) => setOld(e.target.value)} required />
          </div>
          <div>
            <label className="label">Password baru</label>
            <input type="password" className="input" value={newPassword}
              onChange={(e) => setNew(e.target.value)} required />
          </div>
          <div>
            <label className="label">Konfirmasi password baru</label>
            <input type="password" className="input" value={confirm}
              onChange={(e) => setConfirm(e.target.value)} required />
          </div>
          <button type="submit" disabled={loading} className="btn-primary w-full">
            {loading ? 'Menyimpan...' : 'Ganti Password'}
          </button>
        </form>
      </div>
    </div>
  );
}
