// Theme store — persist pilihan user, sinkron dengan class="dark" di <html>.
// Theme ditentukan lebih awal di index.html (inline script) untuk mencegah
// FOUC; store ini hanya mengurus toggle interaktif.
import { create } from 'zustand';

function readInitial() {
  if (typeof document === 'undefined') return 'light';
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

function apply(theme) {
  document.documentElement.classList.toggle('dark', theme === 'dark');
  try { localStorage.setItem('posiva-theme', theme); } catch {}
  // Update <meta name="theme-color"> supaya address bar mobile ikut berubah.
  const light = document.querySelector('meta[name="theme-color"][media*="light"]');
  const dark = document.querySelector('meta[name="theme-color"][media*="dark"]');
  if (light) light.media = theme === 'dark' ? 'not all' : '(prefers-color-scheme: light)';
  if (dark)  dark.media  = theme === 'dark' ? 'all' : '(prefers-color-scheme: dark)';
}

export const useTheme = create((set, get) => ({
  theme: readInitial(),
  setTheme: (t) => { apply(t); set({ theme: t }); },
  toggle: () => {
    const next = get().theme === 'dark' ? 'light' : 'dark';
    apply(next);
    set({ theme: next });
  },
}));
