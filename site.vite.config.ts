import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';

// Build du SITE VITRINE uniquement (deploiement statique separe, ex. Vercel).
// - sortie : dist-site/
// - aucun service worker ni manifeste PWA : la PWA appartient a l'application
// - l'application locale (app.html) n'est jamais construite ici
const copyUnbundledSrcAssets = {
  name: 'copy-unbundled-src-assets',
  apply: 'build' as const,
  closeBundle(error?: Error): void {
    if (error) {
      return;
    }
    const distDir = path.resolve(import.meta.dirname, 'dist-site');
    const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
    const distAssets = path.resolve(distDir, 'src/assets');
    if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
      fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
    }
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss(), copyUnbundledSrcAssets],
  resolve: {
    dedupe: ['react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime'],
    alias: {
      '@': path.resolve(import.meta.dirname, '.'),
    },
  },
  build: {
    outDir: 'dist-site',
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      input: {
        site: path.resolve(import.meta.dirname, 'index.html'),
      },
      output: {
        manualChunks(id: string) {
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) {
            return 'vendor-react';
          }
          return undefined;
        },
      },
    },
  },
});
