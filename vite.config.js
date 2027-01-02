import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const proxy = {
  '^/api/(catalog|size-charts|auth|profiles|looks|parse-url|image-proxy|tryon/references)(/|\\?|$)': {
    target: process.env.FITCHECK_CATALOG_PROXY_TARGET || 'http://127.0.0.1:4000',
    changeOrigin: true,
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          react: ['react', 'react-dom'],
        },
      },
    },
  },
  server: {
    host: true,
    port: 5173,
    open: false,
    proxy,
  },
  preview: { proxy },
});
