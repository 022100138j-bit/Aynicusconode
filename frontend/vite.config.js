import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const { VITE_API_TARGET = 'http://127.0.0.1:3001' } = loadEnv(mode, process.cwd());
  return {
    plugins: [react()],
    optimizeDeps: { include: ['maplibre-gl'] },
    server: {
      host: 'localhost',
      port: 5173,
      strictPort: true,
      proxy: { '/api': VITE_API_TARGET, '/uploads': VITE_API_TARGET },
    },
  };
});
