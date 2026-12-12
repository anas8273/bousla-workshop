import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { cloudflare } from '@cloudflare/vite-plugin';

export default defineConfig({
  plugins: [
    react(), tailwindcss(), cloudflare(),
    {
      name: 'exclude-local-secrets-from-release',
      apply: 'build',
      enforce: 'post',
      generateBundle: { order: 'post', handler(_, bundle) { delete bundle['.dev.vars']; } },
    },
  ],
  server: {
    port: 5173,
    strictPort: false,
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three')) return 'vendor-three';
          if (id.includes('node_modules/framer-motion')) return 'vendor-motion';
          if (id.includes('node_modules/qrcode') || id.includes('node_modules/html-to-image')) {
            return 'vendor-export';
          }
        },
      },
    },
  },
});
