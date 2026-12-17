import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCloudSyncRouter } from './server/authSyncRoutes';
import { createAiRouter } from './server/routes/aiRoutes';
import { createLocalMcpRouter } from './server/routes/localMcpRoutes';
import { securityHeadersMiddleware } from './server/security';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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

  const BIND_HOST = isAiStudioSandbox ? '0.0.0.0' : '127.0.0.1';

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

  // Vite middleware in development, static dist/ in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, BIND_HOST, () => {
    const label =
      runtimeMode === 'local-app'
        ? 'app locale (.monority/memory.json)'
        : 'site vitrine & preview';
    const displayHost = BIND_HOST === '0.0.0.0' ? 'localhost' : BIND_HOST;
    console.log(`monomory [${label}] → http://${displayHost}:${PORT} (bind: ${BIND_HOST})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
