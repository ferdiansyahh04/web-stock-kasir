import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export const useAuth = create(
  persist(
    (set) => ({
      token: null,
      user: null,
      tenant: null, // { id, slug, name, status, plan, trialEndsAt, limits, usage }
      login: (token, user, tenant) => set({ token, user, tenant: tenant || null }),
      setUser: (user) => set({ user }),
      setTenant: (tenant) => set({ tenant }),
      logout: () => set({ token: null, user: null, tenant: null }),
    }),
    { name: 'auth-storage' }
  )
);

// Helper: cek apakah fitur tertentu diizinkan di plan saat ini.
// Default aman: kalau tenant/limits belum ada, return false.
export function canUseFeature(tenant, feature) {
  return tenant?.limits?.[feature] === true;
}

export function getQuota(tenant, resource) {
  const limits = tenant?.limits || {};
  const usage = tenant?.usage || {};
  const map = {
    product: { limit: limits.maxProducts, current: usage.products },
    user: { limit: limits.maxUsers, current: usage.users },
    transaction: { limit: limits.maxMonthlyTransactions, current: usage.monthlyTransactions },
  };
  const q = map[resource] || { limit: null, current: 0 };
  const isUnlimited = q.limit == null;
  const percent = isUnlimited ? 0 : Math.min(100, Math.round((q.current / q.limit) * 100));
  return { ...q, isUnlimited, percent };
}
