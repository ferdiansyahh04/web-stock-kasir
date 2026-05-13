/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: [
          'Inter var',
          'Inter',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'Segoe UI',
          'Roboto',
          'sans-serif',
        ],
        mono: [
          'JetBrains Mono',
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'Consolas',
          'monospace',
        ],
      },
      colors: {
        // Primary brand — teal→emerald gradient family.
        brand: {
          50:  '#ecfeff',
          100: '#cffafe',
          200: '#a5f3fc',
          300: '#67e8f9',
          400: '#22d3ee',
          500: '#14b8a6',
          600: '#0d9488',
          700: '#0f766e',
          800: '#115e59',
          900: '#134e4a',
          950: '#042f2e',
        },
        // Accent — warm amber for loyalty / badges.
        accent: {
          50:  '#fff7ed',
          100: '#ffedd5',
          500: '#f59e0b',
          600: '#d97706',
          700: '#b45309',
        },
        // Semantic surfaces & tokens yang merujuk ke CSS variables di :root / .dark.
        surface: {
          DEFAULT: 'rgb(var(--surface) / <alpha-value>)',
          muted:   'rgb(var(--surface-muted) / <alpha-value>)',
          elev:    'rgb(var(--surface-elev) / <alpha-value>)',
        },
        ink: {
          DEFAULT: 'rgb(var(--ink) / <alpha-value>)',
          muted:   'rgb(var(--ink-muted) / <alpha-value>)',
          faint:   'rgb(var(--ink-faint) / <alpha-value>)',
        },
        line: {
          DEFAULT: 'rgb(var(--line) / <alpha-value>)',
          strong:  'rgb(var(--line-strong) / <alpha-value>)',
        },
      },
      boxShadow: {
        soft:   '0 1px 2px rgba(15,23,42,0.04), 0 2px 8px rgba(15,23,42,0.04)',
        card:   '0 1px 3px rgba(15,23,42,0.05), 0 4px 16px -4px rgba(15,23,42,0.06)',
        lift:   '0 8px 24px -8px rgba(15,23,42,0.16), 0 2px 6px rgba(15,23,42,0.04)',
        ring:   '0 0 0 4px rgba(20,184,166,0.18)',
        glow:   '0 12px 40px -12px rgba(20,184,166,0.45)',
      },
      backgroundImage: {
        'mesh-brand':
          'radial-gradient(at 12% 12%, rgba(20,184,166,0.22) 0, transparent 45%), radial-gradient(at 88% 18%, rgba(45,212,191,0.18) 0, transparent 42%), radial-gradient(at 50% 90%, rgba(14,116,144,0.2) 0, transparent 48%)',
        'grid-faint':
          'linear-gradient(rgba(148,163,184,0.12) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.12) 1px, transparent 1px)',
      },
      backgroundSize: {
        'grid-24': '24px 24px',
      },
      borderRadius: {
        xl: '0.9rem',
        '2xl': '1.15rem',
      },
      keyframes: {
        'fade-in':       { from: { opacity: 0 }, to: { opacity: 1 } },
        'fade-in-up':    { from: { opacity: 0, transform: 'translateY(8px)' }, to: { opacity: 1, transform: 'translateY(0)' } },
        'scale-in':      { from: { opacity: 0, transform: 'scale(0.96)' }, to: { opacity: 1, transform: 'scale(1)' } },
        shimmer:         { '0%': { backgroundPosition: '-400px 0' }, '100%': { backgroundPosition: '400px 0' } },
        'pulse-ring':    { '0%': { boxShadow: '0 0 0 0 rgba(20,184,166,0.45)' }, '70%': { boxShadow: '0 0 0 14px rgba(20,184,166,0)' }, '100%': { boxShadow: '0 0 0 0 rgba(20,184,166,0)' } },
        float:           { '0%,100%': { transform: 'translateY(0)' }, '50%': { transform: 'translateY(-6px)' } },
      },
      animation: {
        'fade-in':    'fade-in 180ms ease-out',
        'fade-in-up': 'fade-in-up 220ms ease-out',
        'scale-in':   'scale-in 180ms ease-out',
        shimmer:      'shimmer 1.6s linear infinite',
        'pulse-ring': 'pulse-ring 2s ease-out infinite',
        float:        'float 6s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
