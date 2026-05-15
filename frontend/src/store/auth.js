import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

// SEC6 + SEC12 — Auth store split:
//   - `token` (access JWT) → IN-MEMORY ONLY. Tidak persisted ke storage.
//     Hilang saat reload tab → `bootstrapAuth()` panggil /auth/refresh untuk
//     dapat access token baru dari refresh token cookie httpOnly.
//   - `user` + `tenant` → persisted di localStorage supaya tidak ada flash
//     login screen saat reload (UX). Ini bukan rahasia (cuma display data),
//     dan kalau di-tamper, server tetap source-of-truth via cookie.
//
// Kalau attacker punya XSS (worst case), mereka bisa baca access token di
// memori dan exfil — tapi token cuma valid 15 menit, dan mereka tidak bisa
// dapat refresh token (httpOnly).

const _state = (set) => ({
  token: null,
  user: null,
  tenant: null,
  isBootstrapping: true, // true sampai bootstrapAuth() selesai

  setAccessToken: (token) => set({ token }),
  login: (token, user, tenant) => set({ token, user, tenant: tenant || null }),
  setUser: (user) => set({ user }),
  setTenant: (tenant) => set({ tenant }),
  finishBootstrap: () => set({ isBootstrapping: false }),
  // logout reset state — actual revoke RT dilakukan caller via api.post('/auth/logout').
  reset: () => set({ token: null, user: null, tenant: null }),
});

export const useAuth = create(
  persist(_state, {
    name: 'auth-storage',
    storage: createJSONStorage(() => localStorage),
    // PENTING: token tidak di-persist. Hanya user + tenant.
    partialize: (state) => ({ user: state.user, tenant: state.tenant }),
  })
);

// =============================================================================
// Helpers feature/quota — sama dengan implementasi lama, tetap dieksport.
// =============================================================================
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
