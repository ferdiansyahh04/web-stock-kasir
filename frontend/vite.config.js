import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Inject build timestamp → dipakai Logo.jsx untuk cache-bust /logo.png setiap deploy.
  define: {
    __BUILD_VERSION__: JSON.stringify(Date.now().toString()),
  },
  server: {
    port: 5173,
    host: true,
  },
  preview: {
    port: 5173,
    host: true,
  },
  build: {
    // Naikkan threshold warning ke 600KB supaya chunk lazy-loaded besar
    // (mis. admin) tidak memicu warning palsu saat build CI/CD.
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        // Split vendor besar ke chunk terpisah supaya:
        //   - Initial chunk tetap kecil (login page cepat)
        //   - Vendor jarang berubah → cache browser lebih efektif
        //   - Chart hanya di-download kalau user buka halaman yang butuh
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('recharts') || id.includes('d3-') || id.includes('victory-vendor')) {
              return 'charts';
            }
            if (id.includes('react-router')) return 'router';
            if (id.includes('lucide-react')) return 'icons';
            if (id.includes('react-dom') || id.includes('/react/')) return 'react';
          }
        },
      },
    },
  },
});
