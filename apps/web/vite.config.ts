import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { createRequire } from 'module';
import { sentryVitePlugin } from '@sentry/vite-plugin';

// recharts (hoisted to the repo root) imports react-is, but a web-only install (as on
// Vercel) puts web's own react-is under apps/web/node_modules where the root copy
// can't see it. Pin it to the copy this app declares.
const reactIsDir = path.dirname(
  createRequire(path.resolve(__dirname, 'package.json')).resolve('react-is/package.json'),
);

export default defineConfig({
  plugins: [
    react(),
    // Uploads source maps so production stack traces are readable. Only runs when
    // SENTRY_AUTH_TOKEN is set at build time (Vercel), so local builds are unaffected.
    ...(process.env.SENTRY_AUTH_TOKEN
      ? [sentryVitePlugin({
          org: 'blurrycat-studio',
          project: 'schoolos-web',
          authToken: process.env.SENTRY_AUTH_TOKEN,
          sourcemaps: { filesToDeleteAfterUpload: ['./dist/**/*.map'] },
        })]
      : []),
  ],
  resolve: {
    alias: {
      'react-is': reactIsDir,
      '@': path.resolve(__dirname, './src'),
      '@schoolos/types': path.resolve(__dirname, '../../packages/types/src'),
      '@schoolos/utils': path.resolve(__dirname, '../../packages/utils/src'),
    },
  },
  server: {
    port: Number(process.env.PORT) || 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('react-router-dom') || id.includes('/react-dom/') || id.includes('/react/')) return 'vendor-react';
          if (id.includes('@tanstack')) return 'vendor-query';
          if (id.includes('framer-motion')) return 'vendor-motion';
          if (id.includes('firebase')) return 'vendor-firebase';
          if (id.includes('html5-qrcode')) return 'vendor-qrcode';
          return undefined;
        },
      },
    },
  },
});
