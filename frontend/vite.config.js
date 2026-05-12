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
});
