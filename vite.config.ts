import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  /** Build applicatif seul : le site vitrine est deploye separement (Vercel). */
  const appOnly = process.env.MONOMORY_APP_ONLY === '1';
  const entryInputs: Record<string, string> = appOnly
    ? { app: path.resolve(import.meta.dirname, 'app.html') }
    : {
        site: path.resolve(import.meta.dirname, 'index.html'),
        app: path.resolve(import.meta.dirname, 'app.html'),
      };
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: '/app',
          name: 'monomory',
          short_name: 'monomory',
          description:
            'Mémoire projet locale pour vos IA : décisions tracées, scan Markdown à 0 token et pont MCP minimal.',
          theme_color: '#09090b',
          background_color: '#fafafa',
          display: 'standalone',
          start_url: '/app',
          scope: '/',
          launch_handler: { client_mode: 'focus-existing' },
          lang: 'fr',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          navigateFallback: '/app.html',
          navigateFallbackDenylist: [/^\/api\//],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      dedupe: ['react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime'],
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    optimizeDeps: {
      entries: ['index.html', 'app.html'],
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'lucide-react',
        '@monority/ui',
        '@monority/ui/button',
        '@monority/ui/button-link',
        '@monority/ui/callout',
        '@monority/ui/card',
        '@monority/ui/checkbox',
        '@monority/ui/code',
        '@monority/ui/container',
        '@monority/ui/data-list',
        '@monority/ui/divider',
        '@monority/ui/empty-state',
        '@monority/ui/grid',
        '@monority/ui/hooks',
        '@monority/ui/icon-button',
        '@monority/ui/icons',
        '@monority/ui/input',
        '@monority/ui/kbd',
        '@monority/ui/locale-switch',
        '@monority/ui/metric-grid',
        '@monority/ui/modal',
        '@monority/ui/pre-code',
        '@monority/ui/section',
        '@monority/ui/segmented-control',
        '@monority/ui/select',
        '@monority/ui/sheet',
        '@monority/ui/site-footer',
        '@monority/ui/skeleton',
        '@monority/ui/skip-link',
        '@monority/ui/slider',
        '@monority/ui/stack',
        '@monority/ui/stat-card',
        '@monority/ui/table',
        '@monority/ui/tabs',
        '@monority/ui/terminal',
        '@monority/ui/text',
        '@monority/ui/textarea',
        '@monority/ui/theme-toggle',
        '@monority/ui/title',
        '@monority/ui/topbar',
      ],
    },
    build: {
      sourcemap: false,
      rollupOptions: {
        input: entryInputs,
        output: {
          manualChunks(id: string) {
            if (/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) {
              return 'vendor-react';
            }
            if (/[\\/]node_modules[\\/]lucide-react[\\/]/.test(id)) {
              return 'vendor-icons';
            }
            return undefined;
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
