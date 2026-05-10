import axios from 'axios';
import { useAuth } from '../store/auth';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
});

api.interceptors.request.use((config) => {
  const { token, tenant } = useAuth.getState();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  if (tenant?.slug) config.headers['X-Tenant-Slug'] = tenant.slug;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    const status = err.response?.status;
    const code = err.response?.data?.code;

    if (status === 401) {
      useAuth.getState().logout();
      if (!['/login', '/signup'].includes(window.location.pathname)) {
        window.location.href = '/login';
      }
    } else if (status === 403 && (code === 'tenant_suspended' || code === 'trial_expired')) {
      if (window.location.pathname !== '/suspended') {
        window.location.href = '/suspended';
      }
    }
    return Promise.reject(err);
  }
);

export default api;

/**
 * Download file dari endpoint yang butuh auth (Authorization: Bearer).
 * Contoh: apiDownload('/reports/export/sales-daily.xlsx', 'penjualan.xlsx', { from, to }).
 *
 * Kenapa pakai axios blob + createObjectURL: <a href="..."> tidak kirim header
 * Authorization, jadi kalau download langsung, server akan 401.
 */
export async function apiDownload(url, filename, params = {}) {
  const response = await api.get(url, { params, responseType: 'blob' });
  // Coba ambil filename dari content-disposition header dulu
  const cd = response.headers?.['content-disposition'];
  const match = cd && /filename="?([^";]+)"?/.exec(cd);
  const finalName = match ? match[1] : filename;

  const blob = response.data;
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = finalName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(href);
}
