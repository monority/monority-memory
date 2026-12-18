import 'dotenv/config';
import express, { type Request } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCloudSyncRouter } from './server/authSyncRoutes';
import { getLocalStorageInfo } from './server/mcpService';
import { autoConnectAiClients, isHeadlessEnvironment } from './server/autoSetup';
import { installAutostart } from './server/autostart';
import { createAiRouter } from './server/routes/aiRoutes';
import { createLocalMcpRouter } from './server/routes/localMcpRoutes';
import { securityHeadersMiddleware } from './server/security';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function selectEntryHtml(
  _req: Request,
  _runtimeMode: 'local-app' | 'site-preview',
): 'app.html' {
  // Site vitrine et application sont separes : le serveur local ne sert que
  // l'application. Le site est deploye separement (statique).
  return 'app.html';
}

function isHtmlRoutePath(pathname: string): boolean {
  if (pathname.startsWith('/api/')) return false;
  const ext = path.extname(pathname);
  return !ext || ext === '.html';
}

async function startServer() {
  const app = express();
  const isAiStudioSandbox = Boolean(
    process.env.K_SERVICE || process.env.CLOUD_RUN_TIMEOUT_SECONDS,
  );
  const modeFlagIdx = process.argv.indexOf('--mode');
  const cliMode = modeFlagIdx !== -1 ? process.argv[modeFlagIdx + 1] : undefined;
  const requestedMode = (cliMode || process.env.MONOMORY_MODE || '').toLowerCase();
  const runtimeMode: 'local-app' | 'site-preview' =
    requestedMode === 'site'
      ? 'site-preview'
      : requestedMode === 'app'
        ? 'local-app'
        : isAiStudioSandbox
          ? 'site-preview'
          : 'local-app';

  const portFlagIdx = process.argv.indexOf('--port');
  const cliPort = portFlagIdx !== -1 ? Number(process.argv[portFlagIdx + 1]) : NaN;
  const customPort =
    Number.isInteger(cliPort) && cliPort > 0 && cliPort < 65536
      ? cliPort
      : Number(process.env.MONOMORY_PORT);
  const defaultLocalPort = runtimeMode === 'site-preview' ? 3301 : 3300;
  const PORT = isAiStudioSandbox
    ? 3000
    : Number.isInteger(customPort) && customPort > 0 && customPort < 65536
      ? customPort
      : defaultLocalPort;

  const hostFlagIdx = process.argv.indexOf('--host');
  const cliHost = hostFlagIdx !== -1 ? process.argv[hostFlagIdx + 1] : undefined;
  const customHost = (cliHost || process.env.MONOMORY_BIND_HOST || '').trim();
  const BIND_HOST = isAiStudioSandbox ? '0.0.0.0' : customHost || '127.0.0.1';

  app.set('trust proxy', isAiStudioSandbox ? 1 : false);
  app.disable('x-powered-by');
  app.use(securityHeadersMiddleware());
  app.use('/api/sync/push', express.json({ limit: '4mb' }));
  app.use('/api/local/state', express.json({ limit: '4mb' }));
  app.use(express.json({ limit: '512kb' }));

  // Modular API Routers
  app.use('/api', createLocalMcpRouter({ isAiStudioSandbox, runtimeMode }));
  app.use('/api', createCloudSyncRouter());
  app.use('/api/ai', createAiRouter());

  // Dual-entry HTML serving: Vite middleware in development, static dist/ in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });
    app.use(vite.middlewares);

    app.get('*', async (req, res, next) => {
      if (!isHtmlRoutePath(req.path)) {
        next();
        return;
      }
      try {
        const entryFile = selectEntryHtml(req, runtimeMode);
        const templatePath = path.resolve(__dirname, entryFile);
        const rawHtml = await fs.promises.readFile(templatePath, 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').end(transformed);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });
  } else {
    const distCandidate = path.resolve(__dirname, 'dist');
    const distPath = fs.existsSync(path.join(distCandidate, 'app.html'))
      ? distCandidate
      : path.resolve(__dirname, '..');
    // Site vitrine separe : aucune route ne doit exposer la page marketing.
    const redirectSiteEntry = (_req: Request, res: import('express').Response) => res.redirect(302, '/app');
    app.get('/index.html', redirectSiteEntry);
    app.get('/site', redirectSiteEntry);
    app.get('/site/', redirectSiteEntry);
    app.use(express.static(distPath, { index: false }));
    app.get('*', (req, res, next) => {
      if (!isHtmlRoutePath(req.path)) {
        next();
        return;
      }
      const entryFile = selectEntryHtml(req, runtimeMode);
      res.sendFile(path.join(distPath, entryFile));
    });
  }

  app.listen(PORT, BIND_HOST, () => {
    const storageInfo = getLocalStorageInfo();
    const label =
      runtimeMode === 'local-app'
        ? `app locale (.monority/${storageInfo.fileName} · ${storageInfo.engine})`
        : 'site vitrine & preview';
    const displayHost = BIND_HOST === '0.0.0.0' ? 'localhost' : BIND_HOST;
    console.log(`monomory [${label}] → http://${displayHost}:${PORT} (bind: ${BIND_HOST})`);
    // Zero-action AI auto-setup: wire every detected AI client on first launch.
    // Never blocks startup; opt out with MONOMORY_NO_AUTO_SETUP=1.
    if (
      runtimeMode === 'local-app' &&
      !isAiStudioSandbox &&
      process.env.MONOMORY_NO_AUTO_SETUP !== '1'
    ) {
      try {
        const summary = autoConnectAiClients();
        for (const item of summary.connected) {
          console.log(`monomory [auto-setup] ${item.name} — ${item.message}`);
        }
        if (summary.connected.length > 0) {
          console.log('monomory [auto-setup] Redémarrez vos outils IA pour activer les 4 outils MCP.');
        }
        for (const item of summary.failed) {
          console.warn(`monomory [auto-setup] ${item.name} — échec : ${item.message}`);
        }
      } catch (err) {
        console.warn(
          `monomory [auto-setup] ignoré : ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
    // Zero-action autostart: relaunch silently at next login (unless headless/Docker).
    if (
      runtimeMode === 'local-app' &&
      !isAiStudioSandbox &&
      !isHeadlessEnvironment() &&
      process.env.MONOMORY_NO_AUTOSTART !== '1'
    ) {
      try {
        const res = installAutostart();
        if (res.ok && !res.alreadyInstalled) {
          console.log(`monomory [autostart] ${res.message}`);
        } else if (!res.ok) {
          console.warn(`monomory [autostart] ${res.message}`);
        }
      } catch (err) {
        console.warn(
          `monomory [autostart] ignoré : ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
