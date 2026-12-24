import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:18095',
        changeOrigin: true,
      },
      '/m': {
        target: 'http://127.0.0.1:18095',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom', 'react/jsx-runtime', 'react-router-dom'],
          xyflow: ['@xyflow/react'],
          lucide: ['lucide-react'],
          qrcode: ['qrcode'],
        },
      },
    },
  },
});
