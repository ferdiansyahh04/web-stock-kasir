// Store khusus platform admin, terpisah dari useAuth tenant.
// Sengaja beda key 'platform-auth-storage' supaya tidak bentrok dengan tenant auth.
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export const usePlatformAuth = create(
  persist(
    (set) => ({
      token: null,
      admin: null, // { id, username, name, role, email }
      login: (token, admin) => set({ token, admin }),
      logout: () => set({ token: null, admin: null }),
    }),
    { name: 'platform-auth-storage' }
  )
);
