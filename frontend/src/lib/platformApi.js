// Axios instance khusus platform admin — pisah dari api.js biar token beda.
import axios from 'axios';
import { usePlatformAuth } from '../store/platformAuth';

const platformApi = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
});

platformApi.interceptors.request.use((config) => {
  const { token } = usePlatformAuth.getState();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

platformApi.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      usePlatformAuth.getState().logout();
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }
    return Promise.reject(err);
  }
);

export default platformApi;
