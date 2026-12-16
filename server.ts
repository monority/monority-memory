import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  runCoherenceAudit,
  runResumeSynthesis,
  runSemanticSearch,
  runSourceExtraction,
} from './server/aiService';
import { createCloudSyncRouter } from './server/authSyncRoutes';
import {
  handleMcpJsonRpc,
  loadLocalMemoryStore,
  saveLocalMemoryStore,
  verifyMcpBearerAuth,
  type McpJsonRpcRequest,
} from './server/mcpService';
import { isNeonConfigured } from './server/neonDb';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const isAiStudioSandbox = Boolean(
    process.env.K_SERVICE || process.env.CLOUD_RUN_TIMEOUT_SECONDS,
  );
  const portFlagIdx = process.argv.indexOf('--port');
  const cliPort = portFlagIdx !== -1 ? Number(process.argv[portFlagIdx + 1]) : NaN;
  const customPort = Number.isInteger(cliPort) && cliPort > 0 && cliPort < 65536
    ? cliPort
    : Number(process.env.MONOMORY_PORT);
  const PORT = isAiStudioSandbox
    ? 3000
    : Number.isInteger(customPort) && customPort > 0 && customPort < 65536
      ? customPort
      : 3300;

  app.disable('x-powered-by');
  app.use('/api/sync/push', express.json({ limit: '4mb' }));
  app.use('/api/local/state', express.json({ limit: '4mb' }));
  app.use(express.json({ limit: '512kb' }));

  // Health & service availability endpoint (never exposes secrets)
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      ai_configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      cloud_sync_configured: isNeonConfigured(),
      mcp_ready: true,
    });
  });

  // Local workspace state bridge (syncs browser UI with local .monority/memory.json for MCP)
  app.get('/api/local/state', (req, res) => {
    if (!verifyMcpBearerAuth(req.headers.authorization)) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Jeton MCP requis.' } });
      return;
    }
    res.json({ state: loadLocalMemoryStore() });
  });

  app.put('/api/local/state', (req, res) => {
    if (!verifyMcpBearerAuth(req.headers.authorization)) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Jeton MCP requis.' } });
      return;
    }
    const candidate = req.body?.state;
    if (!candidate || typeof candidate !== 'object' || !candidate.workspace || !Array.isArray(candidate.projects)) {
      res.status(400).json({ error: { code: 'INVALID_STATE', message: 'Format MemoryDatabase invalide.' } });
      return;
    }
    saveLocalMemoryStore(candidate);
    res.json({ ok: true });
  });

  // Model Context Protocol (JSON-RPC 2.0) low-token endpoint
  app.post('/api/mcp', (req, res) => {
    if (!verifyMcpBearerAuth(req.headers.authorization)) {
      res.status(401).json({
        jsonrpc: '2.0',
        id: req.body?.id ?? null,
        error: { code: -32001, message: 'Unauthorized: invalid MCP bearer token.' },
      });
      return;
    }
    try {
      const payload = (req.body && typeof req.body === 'object' ? req.body : {}) as McpJsonRpcRequest;
      const { response } = handleMcpJsonRpc(payload);
      if (!response) {
        res.status(204).end();
        return;
      }
      res.json(response);
    } catch (err) {
      res.status(500).json({
        jsonrpc: '2.0',
        id: req.body?.id ?? null,
        error: {
          code: -32603,
          message: err instanceof Error ? err.message : 'Erreur interne MCP.',
        },
      });
    }
  });

  // Neon PostgreSQL Auth & Multi-Device Sync routes
  app.use('/api', createCloudSyncRouter());

  // Structured source extraction + deterministic quote anchoring + project classification
  app.post('/api/ai/extract', async (req, res) => {
    try {
      const result = await runSourceExtraction(req.body);
      res.json(result);
    } catch (err) {
      const error = err as Error & { statusCode?: number; code?: string };
      const status = typeof error.statusCode === 'number' ? error.statusCode : 500;
      const msg = error.message || 'Erreur lors de l’analyse IA.';
      if (msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
        res.status(403).json({
          error: {
            code: 'API_KEY_INVALID',
            message:
              'Clé API Gemini refusée. Vérifiez la clé configurée dans Settings > Secrets.',
          },
        });
        return;
      }
      if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
        res.status(429).json({
          error: {
            code: 'RATE_LIMITED',
            message: 'Quota API temporairement atteint. Réessayez dans quelques instants.',
          },
        });
        return;
      }
      res.status(status).json({
        error: {
          code: error.code || 'AI_EXTRACTION_FAILED',
          message: msg,
        },
      });
    }
  });

  // Assisted project Resume synthesis (never writes directly; user explicitly accepts)
  app.post('/api/ai/resume', async (req, res) => {
    try {
      const result = await runResumeSynthesis(req.body);
      res.json(result);
    } catch (err) {
      const error = err as Error & { statusCode?: number; code?: string };
      const status = typeof error.statusCode === 'number' ? error.statusCode : 500;
      res.status(status).json({
        error: {
          code: error.code || 'AI_RESUME_FAILED',
          message: error.message || 'Erreur lors de la synthèse de reprise.',
        },
      });
    }
  });

  // Phase 4: Vector semantic search via gemini-embedding-2
  app.post('/api/ai/semantic-search', async (req, res) => {
    try {
      const result = await runSemanticSearch(req.body);
      res.json(result);
    } catch (err) {
      const error = err as Error & { statusCode?: number; code?: string };
      const status = typeof error.statusCode === 'number' ? error.statusCode : 500;
      const msg = error.message || 'Erreur lors de la recherche sémantique.';
      if (msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
        res.status(403).json({
          error: {
            code: 'API_KEY_INVALID',
            message: 'Clé API Gemini refusée. Vérifiez la clé configurée dans Settings > Secrets.',
          },
        });
        return;
      }
      if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
        res.status(429).json({
          error: {
            code: 'RATE_LIMITED',
            message: 'Quota API temporairement atteint. Réessayez dans quelques instants.',
          },
        });
        return;
      }
      res.status(status).json({
        error: {
          code: error.code || 'AI_SEMANTIC_SEARCH_FAILED',
          message: msg,
        },
      });
    }
  });

  // Phase 4: Coherence audit (contradictions, obsolescence alerts, missing relations)
  app.post('/api/ai/audit', async (req, res) => {
    try {
      const result = await runCoherenceAudit(req.body);
      res.json(result);
    } catch (err) {
      const error = err as Error & { statusCode?: number; code?: string };
      const status = typeof error.statusCode === 'number' ? error.statusCode : 500;
      const msg = error.message || 'Erreur lors de l’audit de cohérence.';
      if (msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
        res.status(403).json({
          error: {
            code: 'API_KEY_INVALID',
            message: 'Clé API Gemini refusée. Vérifiez la clé configurée dans Settings > Secrets.',
          },
        });
        return;
      }
      if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
        res.status(429).json({
          error: {
            code: 'RATE_LIMITED',
            message: 'Quota API temporairement atteint. Réessayez dans quelques instants.',
          },
        });
        return;
      }
      res.status(status).json({
        error: {
          code: error.code || 'AI_AUDIT_FAILED',
          message: msg,
        },
      });
    }
  });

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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`monomory listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
