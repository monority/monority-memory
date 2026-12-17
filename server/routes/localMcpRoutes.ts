import express, { type Router } from 'express';
import {
  connectAiClient,
  detectAiClients,
  isValidAiClientId,
  restoreAiClientBackup,
  runDoctor,
} from '../autoSetup';
import { createLocalEventHub } from '../localEvents';
import {
  getConfiguredMcpToken,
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

  const isMcpTokenConfigured = () => Boolean(getConfiguredMcpToken());
  const canMutateLocalMachine = runtimeMode === 'local-app' && !isAiStudioSandbox;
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
      storage_dir: storageInfo.baseDir,
      ai_configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      cloud_sync_configured: isNeonConfigured(),
      mcp_ready: true,
      docker_mcp_ready: isMcpTokenConfigured(),
      sse_clients: localEventHub.getClientCount(),
      local_store_mtime: runtimeMode === 'local-app' ? getLocalStoreMtimeMs() : 0,
    });
  });

  // Real-time Server-Sent Events stream for local loopback UI (protected by localOriginGuard;
  // Docker hosts are strictly rejected by localOriginGuard so UI stays usable alongside MONORITY_MCP_TOKEN)
  router.get('/local/events', localOriginGuard, (req, res) => {
    const unsubscribe = localEventHub.subscribe(res);
    req.on('close', unsubscribe);
  });

  // Local workspace state bridge for loopback browser UI (protected by localOriginGuard)
  router.get('/local/state', localOriginGuard, (req, res) => {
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

  // Auto-detect installed local AI clients (strictly loopback-only, read-only in sandbox/preview)
  router.get('/local/ai-clients', localOriginGuard, (_req, res) => {
    res.json({
      can_auto_configure: canMutateLocalMachine,
      platform: process.platform,
      clients: canMutateLocalMachine ? detectAiClients() : [],
    });
  });

  // 1-click AI client MCP configuration with automatic .bak backup (allowlisted IDs only)
  router.post('/local/ai-clients/connect', localOriginGuard, (req, res) => {
    if (!canMutateLocalMachine) {
      res.status(403).json({
        error: {
          code: 'PREVIEW_READ_ONLY',
          message:
            'La configuration automatique en 1 clic nécessite monomory lancé en local (npx monomory).',
        },
      });
      return;
    }
    const clientId = req.body?.client_id;
    if (!isValidAiClientId(clientId)) {
      res.status(400).json({
        error: { code: 'INVALID_CLIENT_ID', message: 'Client IA non reconnu.' },
      });
      return;
    }
    const result = connectAiClient(clientId);
    if (!result.ok) {
      res.status(422).json({ error: { code: 'CONFIG_WRITE_FAILED', message: result.message } });
      return;
    }
    res.json(result);
  });

  // 1-click restore from .monomory.bak backup (allowlisted IDs only)
  router.post('/local/ai-clients/restore', localOriginGuard, (req, res) => {
    if (!canMutateLocalMachine) {
      res.status(403).json({
        error: {
          code: 'PREVIEW_READ_ONLY',
          message: 'La restauration de sauvegarde est disponible uniquement en mode local.',
        },
      });
      return;
    }
    const clientId = req.body?.client_id;
    if (!isValidAiClientId(clientId)) {
      res.status(400).json({
        error: { code: 'INVALID_CLIENT_ID', message: 'Client IA non reconnu.' },
      });
      return;
    }
    const result = restoreAiClientBackup(clientId);
    if (!result.ok) {
      res.status(422).json({ error: { code: 'BACKUP_RESTORE_FAILED', message: result.message } });
      return;
    }
    res.json(result);
  });

  // Real local environment diagnostics for the UI (no secrets exposed)
  router.get('/local/doctor', localOriginGuard, async (_req, res) => {
    try {
      const report = await runDoctor({ skipPortCheck: true });
      res.json({
        ...report,
        can_auto_configure: canMutateLocalMachine,
      });
    } catch (err) {
      res.status(500).json({
        error: {
          code: 'DOCTOR_FAILED',
          message: err instanceof Error ? err.message : 'Erreur lors du diagnostic local.',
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
