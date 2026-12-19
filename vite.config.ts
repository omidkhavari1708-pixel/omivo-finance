import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  const { VITE_SUPABASE_URL: teamUrl } = loadEnv(mode, process.cwd(), 'VITE_SUPABASE_');
  const teamOrigin = /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(teamUrl ?? '')
    ? new URL(teamUrl).origin : '';

  return {
    base: './',
    preview: { allowedHosts: process.env.CODEX_PREVIEW_HOST ? [process.env.CODEX_PREVIEW_HOST] : [] },
    plugins: [
      react(),
      {
        name: 'omivo-content-security-policy',
        apply: 'build',
        transformIndexHtml: () => [{
          tag: 'meta',
          attrs: {
            'http-equiv': 'Content-Security-Policy',
            content: `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' blob: data:; connect-src 'self' ${teamOrigin}; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'none'`,
          },
          injectTo: 'head-prepend',
        }],
      },
      VitePWA({
        registerType: 'prompt',
        includeAssets: ['icon-192.png', 'icon-512.png', 'icon-maskable.png', 'apple-touch-icon.png'],
        manifest: {
          id: './',
          start_url: './',
          scope: './',
          lang: 'fa',
          dir: 'rtl',
          name: 'اُمیوو فایننس',
          short_name: 'اُمیوو',
          display: 'standalone',
          background_color: '#101010',
          theme_color: '#101010',
          icons: [
            { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          clientsClaim: true,
          globPatterns: ['**/*.{js,mjs,css,html,png,webp,woff2,webmanifest}'],
          navigateFallback: 'index.html',
          maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        },
      }),
    ],
  };
});
