#!/usr/bin/env node
/**
 * monomory — Zero-Dependency Universal MCP Bridge (stdio -> HTTP) for Docker Containers
 *
 * Runtime requirement: Node.js 18+ (uses built-in fetch & readline — zero npm install).
 * Mount or COPY this single file into any Docker container running Claude Code, Codex,
 * OpenCode, or any stdio-based MCP CLI.
 *
 * Environment variables inside the container:
 *   MONOMORY_MCP_URL         Target MCP HTTP URL (default: http://host.docker.internal:3300/api/mcp; also accepts MONOMORY_URL)
 *   MONOMORY_MCP_TOKEN_FILE  Path to a Docker secret file containing the Bearer token (also reads MONORITY_MCP_TOKEN_FILE)
 *   MONOMORY_MCP_TOKEN       Bearer token matching host MONORITY_MCP_TOKEN (also reads MONORITY_MCP_TOKEN)
 *   MONOMORY_MCP_TIMEOUT_MS  HTTP request timeout in ms (default: 15000, range: 1000-120000)
 *   MONOMORY_MCP_DEBUG       Set to "1" to log bridge diagnostics to stderr (never stdout)
 *
 * Quick connectivity check inside your container:
 *   node /usr/local/bin/monomory-mcp-bridge.mjs --check
 */
import fs from 'node:fs';
import readline from 'node:readline';

const DEFAULT_MCP_URL = 'http://host.docker.internal:3300/api/mcp';
const rawUrl = (process.env.MONOMORY_MCP_URL || process.env.MONOMORY_URL || DEFAULT_MCP_URL).trim();

function resolveMcpToken() {
  const tokenFile = (
    process.env.MONOMORY_MCP_TOKEN_FILE ||
    process.env.MONORITY_MCP_TOKEN_FILE ||
    ''
  ).trim();
  if (tokenFile) {
    if (tokenFile.includes('\0')) {
      process.stderr.write('[monomory-bridge] Invalid MONOMORY_MCP_TOKEN_FILE path.\n');
      process.exit(1);
    }
    try {
      const fromFile = fs.readFileSync(tokenFile, 'utf8').trim();
      if (!fromFile) {
        process.stderr.write(`[monomory-bridge] Empty token file: "${tokenFile}".\n`);
        process.exit(1);
      }
      return fromFile;
    } catch (err) {
      process.stderr.write(
        `[monomory-bridge] Cannot read MONOMORY_MCP_TOKEN_FILE ("${tokenFile}"): ${err instanceof Error ? err.message : String(err)}\n`,
      );
      process.exit(1);
    }
  }
  return (process.env.MONOMORY_MCP_TOKEN || process.env.MONORITY_MCP_TOKEN || '').trim();
}

const mcpToken = resolveMcpToken();
const debugEnabled = process.env.MONOMORY_MCP_DEBUG === '1';

const rawTimeout = Number(process.env.MONOMORY_MCP_TIMEOUT_MS || 15000);
const timeoutMs =
  Number.isFinite(rawTimeout) && rawTimeout >= 1000 && rawTimeout <= 120000
    ? Math.round(rawTimeout)
    : 15000;

let targetUrl;
try {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Unsupported protocol: ${parsed.protocol}`);
  }
  targetUrl = parsed.toString();
} catch (err) {
  process.stderr.write(
    `[monomory-bridge] Invalid MONOMORY_MCP_URL ("${rawUrl}"): ${err instanceof Error ? err.message : String(err)}\n`,
  );
  process.exit(1);
}

function logDebug(msg) {
  if (debugEnabled) {
    process.stderr.write(`[monomory-bridge] ${msg}\n`);
  }
}

function writeJsonRpc(payload) {
  process.stdout.write(`${JSON.stringify(payload)}\n`);
}

function makeError(id, code, message) {
  return {
    jsonrpc: '2.0',
    id: id ?? null,
    error: { code, message },
  };
}

async function forwardJsonRpc(requestObj) {
  const id = requestObj && typeof requestObj === 'object' ? (requestObj.id ?? null) : null;
  const isNotification =
    requestObj &&
    typeof requestObj === 'object' &&
    typeof requestObj.method === 'string' &&
    !('id' in requestObj);

  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (mcpToken) {
    headers.Authorization = `Bearer ${mcpToken}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    logDebug(`POST ${targetUrl} method=${requestObj?.method ?? 'unknown'}`);
    const response = await fetch(targetUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(requestObj),
      signal: controller.signal,
    });

    if (response.status === 204) {
      return null;
    }

    const rawText = await response.text();
    let parsedBody = null;
    if (rawText.trim()) {
      try {
        parsedBody = JSON.parse(rawText);
      } catch {
        parsedBody = null;
      }
    }

    if (parsedBody && typeof parsedBody === 'object' && parsedBody.jsonrpc === '2.0') {
      return parsedBody;
    }

    if (response.status === 401) {
      return isNotification
        ? null
        : makeError(
            id,
            -32001,
            'Authentification MCP refusée (401) : vérifiez MONOMORY_MCP_TOKEN dans le conteneur et MONORITY_MCP_TOKEN sur l’hôte.',
          );
    }

    if (response.status === 403) {
      return isNotification
        ? null
        : makeError(
            id,
            -32003,
            'Accès refusé par le serveur hôte (403) : vérifiez que MONORITY_MCP_TOKEN est bien défini sur votre hôte monomory.',
          );
    }

    if (!response.ok) {
      return isNotification
        ? null
        : makeError(
            id,
            -32000,
            `Erreur HTTP ${response.status} depuis ${targetUrl}: ${rawText.slice(0, 200) || response.statusText}`,
          );
    }

    return isNotification
      ? null
      : makeError(id, -32603, 'Réponse MCP invalide (JSON-RPC 2.0 attendu).');
  } catch (err) {
    if (isNotification) return null;
    const isAbort = err instanceof Error && err.name === 'AbortError';
    const detail = isAbort
      ? `Délai dépassé (${timeoutMs} ms) en contactant ${targetUrl}.`
      : `Impossible de joindre monomory sur ${targetUrl} (${err instanceof Error ? err.message : String(err)}). Vérifiez que "npm run app" tourne sur l’hôte.`;
    return makeError(id, -32000, detail);
  } finally {
    clearTimeout(timer);
  }
}

async function runHealthCheck() {
  const initRes = await forwardJsonRpc({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'docker-bridge-check', version: '1.0.0' } },
  });
  if (!initRes || initRes.error) {
    process.stderr.write(
      `[monomory-bridge] ECHEC initialize -> ${JSON.stringify(initRes?.error ?? 'no response')}\n`,
    );
    process.exit(1);
  }

  const toolsRes = await forwardJsonRpc({
    jsonrpc: '2.0',
    id: 2,
    method: 'tools/list',
    params: {},
  });
  if (!toolsRes || toolsRes.error) {
    process.stderr.write(
      `[monomory-bridge] ECHEC tools/list -> ${JSON.stringify(toolsRes?.error ?? 'no response')}\n`,
    );
    process.exit(1);
  }

  const tools = Array.isArray(toolsRes.result?.tools)
    ? toolsRes.result.tools.map((t) => t.name)
    : [];
  process.stdout.write(
    `OK: pont MCP monomory opérationnel sur ${targetUrl} (${tools.length} outils: ${tools.join(', ')})\n`,
  );
  process.exit(0);
}

if (process.argv.includes('--check')) {
  void runHealthCheck();
} else {
  const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });

  // Preserve strict JSON-RPC ordering across consecutive stdin lines
  let queue = Promise.resolve();

  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;

    queue = queue.then(async () => {
      let parsed;
      try {
        parsed = JSON.parse(trimmed);
      } catch (err) {
        writeJsonRpc(
          makeError(null, -32700, err instanceof Error ? err.message : 'JSON-RPC parse error'),
        );
        return;
      }

      const response = await forwardJsonRpc(parsed);
      if (response) {
        writeJsonRpc(response);
      }
    });
  });

  rl.on('close', () => {
    void queue.finally(() => {
      process.exit(0);
    });
  });
}
