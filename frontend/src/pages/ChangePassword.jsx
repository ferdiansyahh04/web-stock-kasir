import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { KeyRound, Eye, EyeOff, Check, X } from 'lucide-react';
import api, { toastApiError } from '../lib/api';
import PageHeader from '../components/PageHeader';

export default function ChangePassword() {
  const navigate = useNavigate();
  const [oldPassword, setOld] = useState('');
  const [newPassword, setNew] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showOld, setShowOld] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);

  const rules = [
    { label: 'Minimal 6 karakter', ok: newPassword.length >= 6 },
    { label: 'Berbeda dari password lama', ok: newPassword.length > 0 && newPassword !== oldPassword },
    { label: 'Konfirmasi cocok', ok: newPassword.length > 0 && newPassword === confirm },
  ];
  const allOk = rules.every((r) => r.ok);

  const submit = async (e) => {
    e.preventDefault();
    if (!allOk) return toast.error('Periksa persyaratan password');
    setLoading(true);
    try {
      await api.post('/auth/change-password', { oldPassword, newPassword });
      toast.success('Password berhasil diubah');
      navigate('/dashboard');
    } catch (err) {
      toastApiError(err, 'Gagal ubah password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Ganti Password"
        subtitle="Pastikan password baru aman dan mudah diingat"
        icon={KeyRound}
      />
      <div className="p-4 lg:p-8">
        <form onSubmit={submit} className="card p-6 max-w-md space-y-4 animate-fade-in-up">
          <PasswordField
            label="Password lama"
            value={oldPassword}
            onChange={setOld}
            show={showOld}
            onToggle={() => setShowOld((v) => !v)}
          />
          <PasswordField
            label="Password baru"
            value={newPassword}
            onChange={setNew}
            show={showNew}
            onToggle={() => setShowNew((v) => !v)}
          />
          <PasswordField
            label="Konfirmasi password baru"
            value={confirm}
            onChange={setConfirm}
            show={showConfirm}
            onToggle={() => setShowConfirm((v) => !v)}
          />

          <div className="rounded-xl bg-surface-muted border border-line p-3 space-y-1.5">
            {rules.map((r, i) => (
              <div key={i} className={`flex items-center gap-2 text-xs ${r.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-ink-faint'}`}>
                <span className={`w-4 h-4 rounded-full flex items-center justify-center ${
                  r.ok ? 'bg-emerald-500/15' : 'bg-surface'
                }`}>
                  {r.ok ? <Check size={10} /> : <X size={10} />}
                </span>
                {r.label}
              </div>
            ))}
          </div>

          <button type="submit" disabled={loading || !allOk} className="btn-primary btn-lg w-full">
            {loading ? 'Menyimpan...' : 'Ganti Password'}
          </button>
        </form>
      </div>
    </div>
  );
}

function PasswordField({ label, value, onChange, show, onToggle }) {
  return (
    <div>
      <label className="label">{label}</label>
      <div className="relative">
        <input
          type={show ? 'text' : 'password'}
          className="input pr-10"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required
        />
        <button
          type="button"
          onClick={onToggle}
          className="absolute inset-y-0 right-0 px-3 text-ink-faint hover:text-ink"
          tabIndex={-1}
        >
          {show ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
    </div>
  );
}
