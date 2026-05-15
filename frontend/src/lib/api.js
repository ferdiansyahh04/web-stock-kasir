import axios from 'axios';
import toast from 'react-hot-toast';
import { useAuth } from '../store/auth';

// =============================================================================
// SEC6 + SEC12 — Access token di memori, refresh token di cookie httpOnly.
//
// Alur:
//   1. Boot tab: token=null. App memanggil bootstrapAuth() yang hit /auth/refresh.
//      Cookie RT di-kirim otomatis oleh browser; backend balas access token baru.
//   2. Tiap request kena axios interceptor → kalau 401, coba refresh sekali,
//      retry request asli. Kalau refresh juga 401 → redirect /login.
//   3. Logout → POST /auth/logout (revoke RT di server) + auth.reset().
// =============================================================================

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  // Wajib supaya cookie RT + cookie uploads ikut dikirim/diterima.
  withCredentials: true,
});

// ----- Request: attach Authorization header -----
api.interceptors.request.use((config) => {
  const { token, tenant } = useAuth.getState();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  if (tenant?.slug) config.headers['X-Tenant-Slug'] = tenant.slug;
  return config;
});

// ----- Response: handle 401 dengan refresh-and-retry -----
//
// Race-safe: kalau ada banyak request paralel yg semua kena 401, hanya satu
// yang trigger refresh; sisanya menunggu Promise yang sama.
let inflightRefresh = null;

async function refreshAccessToken() {
  if (inflightRefresh) return inflightRefresh;
  inflightRefresh = (async () => {
    try {
      // Pakai axios biasa (bukan `api`) supaya tidak rekursif via interceptor.
      const res = await axios.post(
        (import.meta.env.VITE_API_URL || '/api') + '/auth/refresh',
        {},
        { withCredentials: true }
      );
      const data = res.data;
      const auth = useAuth.getState();
      auth.setAccessToken(data.token);
      if (data.user) auth.setUser(data.user);
      if (data.tenant) auth.setTenant(data.tenant);
      return data.token;
    } catch (e) {
      useAuth.getState().reset();
      throw e;
    } finally {
      inflightRefresh = null;
    }
  })();
  return inflightRefresh;
}

const PLAN_CODES = new Set([
  'plan_feature_blocked',
  'plan_quota_exceeded',
  'plan_role_blocked',
  'plan_report_range_blocked',
]);

api.interceptors.response.use(
  (res) => res,
  async (err) => {
    const config = err.config || {};
    const status = err.response?.status;
    const code = err.response?.data?.code;
    const message = err.response?.data?.message;
    const url = String(config.url || '');

    // Endpoint yang TIDAK di-retry-with-refresh (refresh sendiri, login, logout, signup).
    // Kalau /auth/refresh gagal kita memang harus push ke /login.
    const isAuthRouteThatShouldNotRetry =
      url.includes('/auth/refresh') ||
      url.includes('/auth/login') ||
      url.includes('/auth/logout') ||
      url.includes('/public/signup');

    if (status === 401 && !config._retried && !isAuthRouteThatShouldNotRetry) {
      config._retried = true;
      try {
        const newToken = await refreshAccessToken();
        config.headers = config.headers || {};
        config.headers.Authorization = `Bearer ${newToken}`;
        return api.request(config);
      } catch {
        // Fall-through ke handler 401 standar di bawah
      }
    }

    if (status === 401) {
      // Sudah benar-benar tidak ada session → bersihkan + redirect.
      useAuth.getState().reset();
      const path = window.location.pathname;
      if (!['/login', '/signup'].includes(path)) {
        window.location.href = '/login';
      }
    } else if (status === 403 && (code === 'tenant_suspended' || code === 'trial_expired')) {
      if (window.location.pathname !== '/suspended') {
        window.location.href = '/suspended';
      }
    } else if (status === 403 && PLAN_CODES.has(code)) {
      err.isPlanError = true;
      toast.error(
        `${message || 'Fitur terbatas pada plan kamu'}\nBuka menu Langganan untuk upgrade.`,
        { duration: 5000, id: `plan-${code}` }
      );
    }
    return Promise.reject(err);
  }
);

/**
 * SEC6: Bootstrap auth saat tab dibuka. Coba tukar refresh-token cookie
 * dengan access token baru. Dipanggil sekali di main.jsx sebelum render App.
 *
 * Kalau:
 *   - Ada cookie valid → set token + user + tenant, app langsung running.
 *   - Tidak ada / cookie expired → reset state, ProtectedRoute akan
 *     redirect ke /login.
 */
export async function bootstrapAuth() {
  const auth = useAuth.getState();
  try {
    await refreshAccessToken();
  } catch {
    // Tidak fatal — user mungkin memang belum login.
  } finally {
    auth.finishBootstrap();
  }
}

export { toastApiError } from './toastError.js';

export default api;

/**
 * Download file dari endpoint yang butuh auth.
 * Tetap pakai axios `api` instance supaya interceptor refresh ikut bekerja
 * untuk download endpoint juga.
 */
export async function apiDownload(url, filename, params = {}) {
  const response = await api.get(url, { params, responseType: 'blob' });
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
