// Dev-only: run the web app on localhost against the live Render API.
// The live API rejects browser requests from localhost origins (CORS), so this
// proxies /api through the dev server and drops the Origin header on the way.
// Start with:  VITE_API_BASE_URL=/api/v1 vite --config vite.liveapi.config.ts
import { defineConfig, mergeConfig } from 'vite';
import base from './vite.config';

export default mergeConfig(base, defineConfig({
  server: {
    proxy: {
      '/api': {
        target: 'https://schoolos-ai-eeiy.onrender.com',
        changeOrigin: true,
        secure: true,
        configure: (proxy) => {
          proxy.on('proxyReq', (req) => { req.removeHeader('origin'); req.removeHeader('referer'); });
        },
      },
    },
  },
}));
