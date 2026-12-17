import express, { type Router } from 'express';
import { createLocalEventHub } from '../localEvents';
import {
  getLocalStorageInfo,
  getLocalStoreMtimeMs,
  handleMcpJsonRpc,
  loadLocalMemoryStore,
  saveLocalMemoryStoreAsync,
  verifyMcpBearerAuth,
  type McpJsonRpcRequest,
} from '../mcpService';
import { isNeonConfigured } from '../neonDb';
import { createLocalOriginGuard } from '../security';
import { validateWorkspaceState } from '../validation';

export interface LocalMcpRouterOptions {
  isAiStudioSandbox: boolean;
  runtimeMode: 'local-app' | 'site-preview';
}

export function createLocalMcpRouter(options: LocalMcpRouterOptions): Router {
  const { isAiStudioSandbox, runtimeMode } = options;
  const router = express.Router();

  const isMcpTokenConfigured = () => Boolean(process.env.MONORITY_MCP_TOKEN?.trim());
  const localOriginGuard = createLocalOriginGuard({ isAiStudioSandbox });
  const mcpOriginGuard = createLocalOriginGuard({
    isAiStudioSandbox,
    jsonRpc: true,
    allowDockerHost: isMcpTokenConfigured,
  });
  const localEventHub = createLocalEventHub();

  // Health & service availability endpoint (never exposes secrets)
  router.get('/health', (_req, res) => {
    const storageInfo = getLocalStorageInfo();
    res.json({
      status: 'ok',
      runtime_mode: runtimeMode,
      localhost_only: !isAiStudioSandbox,
      storage_engine: storageInfo.engine,
      storage_file: storageInfo.fileName,
      ai_configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      cloud_sync_configured: isNeonConfigured(),
      mcp_ready: true,
      docker_mcp_ready: isMcpTokenConfigured(),
      sse_clients: localEventHub.getClientCount(),
      local_store_mtime: runtimeMode === 'local-app' ? getLocalStoreMtimeMs() : 0,
    });
  });

  // Real-time Server-Sent Events stream for instant MCP & disk sync
  router.get('/local/events', localOriginGuard, (req, res) => {
    if (!verifyMcpBearerAuth(req.headers.authorization)) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Jeton MCP requis.' } });
      return;
    }
    const unsubscribe = localEventHub.subscribe(res);
    req.on('close', unsubscribe);
  });

  // Local workspace state bridge (syncs browser UI with local store for MCP)
  router.get('/local/state', localOriginGuard, (req, res) => {
    if (!verifyMcpBearerAuth(req.headers.authorization)) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Jeton MCP requis.' } });
      return;
    }
    const sinceParam = Number(req.query.since);
    const currentMtime = getLocalStoreMtimeMs();
    if (
      Number.isFinite(sinceParam) &&
      sinceParam > 0 &&
      currentMtime > 0 &&
      currentMtime <= sinceParam
    ) {
      res.json({ unchanged: true, mtime_ms: currentMtime });
      return;
    }
    const state = loadLocalMemoryStore();
    res.json({ unchanged: false, mtime_ms: getLocalStoreMtimeMs(), state });
  });

  router.put('/local/state', localOriginGuard, async (req, res) => {
    if (!verifyMcpBearerAuth(req.headers.authorization)) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Jeton MCP requis.' } });
      return;
    }
    const validated = validateWorkspaceState(req.body?.state);
    if (!validated.ok) {
      res.status(400).json({ error: { code: 'INVALID_STATE', message: validated.message } });
      return;
    }
    try {
      const mtime_ms = await saveLocalMemoryStoreAsync(req.body.state);
      localEventHub.broadcastStoreUpdated(mtime_ms, 'api');
      res.json({ ok: true, mtime_ms });
    } catch (err) {
      res.status(500).json({
        error: {
          code: 'LOCAL_SAVE_FAILED',
          message: err instanceof Error ? err.message : 'Erreur d’écriture locale.',
        },
      });
    }
  });

  // Model Context Protocol (JSON-RPC 2.0) low-token endpoint
  router.post('/mcp', mcpOriginGuard, (req, res) => {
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
      const { response, dbMutated } = handleMcpJsonRpc(payload);
      if (dbMutated) {
        localEventHub.broadcastStoreUpdated(getLocalStoreMtimeMs(), 'mcp');
      }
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

  return router;
}
