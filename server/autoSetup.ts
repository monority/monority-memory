import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { getConfiguredMcpToken, getLocalStorageInfo } from './mcpService';
import { getAutostartStatus } from './autostart';

export const AI_CLIENT_IDS = [
  'claude-code',
  'claude-desktop',
  'cursor',
  'windsurf',
  'opencode',
  'codex',
] as const;

export type AiClientId = (typeof AI_CLIENT_IDS)[number];

export type AiClientStatus = 'connected' | 'needs_update' | 'detected' | 'not_installed';

export interface AiClientDetection {
  id: AiClientId;
  name: string;
  description: string;
  configPathDisplay: string;
  status: AiClientStatus;
  installed: boolean;
  hasBackup: boolean;
  backupUpdatedAt: string | null;
}

export interface AiClientActionResult {
  ok: boolean;
  client?: AiClientDetection;
  backupCreated?: boolean;
  message: string;
}

export interface DoctorCheck {
  id: string;
  label: string;
  status: 'ok' | 'warn' | 'error' | 'fixed';
  detail: string;
  actionHint?: string;
}

export interface DoctorReport {
  ok: boolean;
  platform: NodeJS.Platform;
  nodeVersion: string;
  checks: DoctorCheck[];
}

export interface DockerKitResult {
  ok: boolean;
  targetDir: string;
  createdFiles: string[];
  skippedFiles: string[];
  composeFileName: string;
  tokenFilePath: string;
}

type ClientSchema = 'mcpServers' | 'opencode' | 'codex-toml';

interface ClientSpec {
  id: AiClientId;
  name: string;
  description: string;
  schema: ClientSchema;
  resolveConfigPath: (homeDir: string, platform: NodeJS.Platform) => string;
}

/**
 * Absolute path of the local memory store the app is currently using.
 * The MCP stdio entry MUST pin this path via MONORITY_DATA_FILE: without it,
 * `npx monomory mcp` resolves `<client cwd>/.monority/memory.sqlite`, which
 * differs from the store the user launched the app with (empty brief).
 */
function getExpectedDataFile(): string {
  const info = getLocalStorageInfo();
  return path.resolve(info.baseDir, info.fileName);
}

/**
 * Default store location used by the CLI when neither --data nor MONORITY_DATA_FILE
 * is provided: keep an existing `<cwd>/.monority` store for backward compatibility,
 * otherwise use the stable per-user store `~/.monority/memory.sqlite` so the app,
 * the login autostart and every MCP client share the same database.
 */
export function resolveDefaultDataFile(): string {
  const legacyDir = path.join(process.cwd(), '.monority');
  if (
    fs.existsSync(path.join(legacyDir, 'memory.sqlite')) ||
    fs.existsSync(path.join(legacyDir, 'memory.json'))
  ) {
    return path.join(legacyDir, 'memory.sqlite');
  }
  return path.join(os.homedir(), '.monority', 'memory.sqlite');
}

const CODEX_SECTION_HEADER = '[mcp_servers.monomory]';
const CODEX_ENV_HEADER = '[mcp_servers.monomory.env]';

/** Extract the `[mcp_servers.monomory]` table (including its `.env` sub-table) from a TOML file. */
function extractCodexSection(raw: string): string | null {
  const lines = raw.split(/\r?\n/);
  let start = -1;
  let end = lines.length;
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (start === -1) {
      if (trimmed === CODEX_SECTION_HEADER) start = i;
      continue;
    }
    if (trimmed.startsWith('[') && trimmed !== CODEX_ENV_HEADER) {
      end = i;
      break;
    }
  }
  if (start === -1) return null;
  return lines.slice(start, end).join('\n').replace(/\s+$/, '');
}

function buildCodexSection(dataFile: string): string {
  return [
    CODEX_SECTION_HEADER,
    'command = "npx"',
    'args = ["-y", "monomory", "mcp"]',
    '',
    CODEX_ENV_HEADER,
    `MONORITY_DATA_FILE = ${JSON.stringify(dataFile)}`,
  ].join('\n');
}

function isExpectedCodexSection(section: string, dataFile: string): boolean {
  const hasCommand = /^\s*command\s*=\s*"npx"\s*$/m.test(section);
  const argsLine = /^\s*args\s*=\s*\[(.*)\]\s*$/m.exec(section);
  const args = argsLine ? argsLine[1] : '';
  const hasArgs = args.includes('monomory') && args.includes('mcp');
  const envLine = /^\s*MONORITY_DATA_FILE\s*=\s*"((?:[^"\\]|\\.)*)"\s*$/m.exec(section);
  let sameStore = false;
  if (envLine) {
    try {
      sameStore = path.resolve(JSON.parse(`"${envLine[1]}"`) as string) === dataFile;
    } catch {
      sameStore = false;
    }
  }
  return hasCommand && hasArgs && sameStore;
}

const CLIENT_SPECS: readonly ClientSpec[] = [
  {
    id: 'claude-code',
    name: 'Claude Code',
    description: 'CLI officielle Anthropic (~/.claude.json)',
    schema: 'mcpServers',
    resolveConfigPath: (home) => path.join(home, '.claude.json'),
  },
  {
    id: 'claude-desktop',
    name: 'Claude Desktop',
    description: 'Application bureau Anthropic (Windows / macOS / Linux)',
    schema: 'mcpServers',
    resolveConfigPath: (home, platform) => {
      if (platform === 'win32') {
        const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
        return path.join(appData, 'Claude', 'claude_desktop_config.json');
      }
      if (platform === 'darwin') {
        return path.join(
          home,
          'Library',
          'Application Support',
          'Claude',
          'claude_desktop_config.json',
        );
      }
      const xdg = process.env.XDG_CONFIG_HOME || path.join(home, '.config');
      return path.join(xdg, 'Claude', 'claude_desktop_config.json');
    },
  },
  {
    id: 'cursor',
    name: 'Cursor',
    description: 'Éditeur IA Cursor (~/.cursor/mcp.json)',
    schema: 'mcpServers',
    resolveConfigPath: (home) => path.join(home, '.cursor', 'mcp.json'),
  },
  {
    id: 'windsurf',
    name: 'Windsurf',
    description: 'Éditeur IA Windsurf (~/.codeium/windsurf/mcp_config.json)',
    schema: 'mcpServers',
    resolveConfigPath: (home) =>
      path.join(home, '.codeium', 'windsurf', 'mcp_config.json'),
  },
  {
    id: 'opencode',
    name: 'OpenCode',
    description: 'CLI OpenCode (~/.config/opencode/opencode.json)',
    schema: 'opencode',
    resolveConfigPath: (home, platform) => {
      if (platform === 'win32') {
        const appData = process.env.XDG_CONFIG_HOME || path.join(home, '.config');
        return path.join(appData, 'opencode', 'opencode.json');
      }
      const xdg = process.env.XDG_CONFIG_HOME || path.join(home, '.config');
      return path.join(xdg, 'opencode', 'opencode.json');
    },
  },
  {
    id: 'codex',
    name: 'Codex CLI',
    description: 'CLI OpenAI Codex (~/.codex/config.toml)',
    schema: 'codex-toml',
    resolveConfigPath: (home) => path.join(home, '.codex', 'config.toml'),
  },
];

export function isValidAiClientId(value: unknown): value is AiClientId {
  return typeof value === 'string' && (AI_CLIENT_IDS as readonly string[]).includes(value);
}

function getSpec(id: AiClientId): ClientSpec {
  const found = CLIENT_SPECS.find((c) => c.id === id);
  if (!found) {
    throw new Error(`Client IA non pris en charge : ${String(id)}`);
  }
  return found;
}

function getBackupPath(configPath: string): string {
  return `${configPath}.monomory.bak`;
}

function maskHomePath(fullPath: string, homeDir: string): string {
  if (fullPath.startsWith(homeDir)) {
    return `~${fullPath.slice(homeDir.length)}`;
  }
  return fullPath;
}

function buildExpectedEntry(
  schema: Exclude<ClientSchema, 'codex-toml'>,
  dataFile: string,
): Record<string, unknown> {
  if (schema === 'opencode') {
    return {
      type: 'local',
      command: ['npx', '-y', 'monomory', 'mcp'],
      enabled: true,
      environment: { MONORITY_DATA_FILE: dataFile },
    };
  }
  return {
    command: 'npx',
    args: ['-y', 'monomory', 'mcp'],
    env: { MONORITY_DATA_FILE: dataFile },
  };
}

function isExpectedEntry(
  entry: unknown,
  schema: Exclude<ClientSchema, 'codex-toml'>,
  dataFile: string,
): boolean {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
  const obj = entry as Record<string, unknown>;
  const envKey = schema === 'opencode' ? 'environment' : 'env';
  const envObj = obj[envKey];
  const pinned =
    envObj && typeof envObj === 'object' && !Array.isArray(envObj)
      ? (envObj as Record<string, unknown>).MONORITY_DATA_FILE
      : undefined;
  const sameStore = typeof pinned === 'string' && path.resolve(pinned) === dataFile;
  if (schema === 'opencode') {
    return (
      obj.type === 'local' &&
      Array.isArray(obj.command) &&
      obj.command.includes('monomory') &&
      obj.command.includes('mcp') &&
      obj.enabled !== false &&
      sameStore
    );
  }
  return (
    typeof obj.command === 'string' &&
    Array.isArray(obj.args) &&
    obj.args.includes('monomory') &&
    obj.args.includes('mcp') &&
    sameStore
  );
}

function inspectSingleClient(
  spec: ClientSpec,
  homeDir: string,
  platform: NodeJS.Platform,
): AiClientDetection {
  const configPath = spec.resolveConfigPath(homeDir, platform);
  const parentDir = path.dirname(configPath);
  const backupPath = getBackupPath(configPath);

  const fileExists = fs.existsSync(configPath);
  // For ~/.claude.json, parentDir is homeDir itself, so check fileExists or ~/.claude dir
  const installed =
    spec.id === 'claude-code'
      ? fileExists || fs.existsSync(path.join(homeDir, '.claude'))
      : fileExists || fs.existsSync(parentDir);

  let status: AiClientStatus = installed ? 'detected' : 'not_installed';

  if (fileExists) {
    const dataFile = getExpectedDataFile();
    if (spec.schema === 'codex-toml') {
      try {
        const rawToml = fs.readFileSync(configPath, 'utf8');
        const section = extractCodexSection(rawToml);
        if (section !== null) {
          status = isExpectedCodexSection(section, dataFile) ? 'connected' : 'needs_update';
        }
      } catch {
        status = 'detected';
      }
    } else {
      try {
        const raw = fs.readFileSync(configPath, 'utf8').trim();
        const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
        const containerKey = spec.schema === 'opencode' ? 'mcp' : 'mcpServers';
        const servers = parsed[containerKey];
        if (servers && typeof servers === 'object' && !Array.isArray(servers)) {
          const current = (servers as Record<string, unknown>).monomory;
          if (current !== undefined) {
            status = isExpectedEntry(current, spec.schema, dataFile) ? 'connected' : 'needs_update';
          }
        }
      } catch {
        // Unparseable JSON — surface as detected so user gets a safe error if they try to patch
        status = 'detected';
      }
    }
  }

  let hasBackup = false;
  let backupUpdatedAt: string | null = null;
  if (fs.existsSync(backupPath)) {
    try {
      const stat = fs.statSync(backupPath);
      hasBackup = true;
      backupUpdatedAt = stat.mtime.toISOString();
    } catch {
      hasBackup = false;
    }
  }

  return {
    id: spec.id,
    name: spec.name,
    description: spec.description,
    configPathDisplay: maskHomePath(configPath, homeDir),
    status,
    installed,
    hasBackup,
    backupUpdatedAt,
  };
}

export function detectAiClients(options?: {
  homeDir?: string;
  platform?: NodeJS.Platform;
}): AiClientDetection[] {
  const homeDir = options?.homeDir || os.homedir();
  const platform = options?.platform || process.platform;
  return CLIENT_SPECS.map((spec) => inspectSingleClient(spec, homeDir, platform));
}

function writeFileAtomic(targetPath: string, content: string, mode?: number): void {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${targetPath}.monomory.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmpPath, content, { encoding: 'utf8', ...(mode ? { mode } : {}) });
  fs.renameSync(tmpPath, targetPath);
}

export function connectAiClient(
  clientId: AiClientId,
  options?: { homeDir?: string; platform?: NodeJS.Platform },
): AiClientActionResult {
  if (!isValidAiClientId(clientId)) {
    return { ok: false, message: 'Identifiant client IA invalide.' };
  }
  const homeDir = options?.homeDir || os.homedir();
  const platform = options?.platform || process.platform;
  const spec = getSpec(clientId);
  const configPath = spec.resolveConfigPath(homeDir, platform);
  const backupPath = getBackupPath(configPath);
  const dataFile = getExpectedDataFile();

  if (spec.schema === 'codex-toml') {
    // Codex CLI lit ~/.codex/config.toml (TOML), jamais un mcp.json JSON.
    let rawToml = '';
    let codexBackupCreated = false;
    if (fs.existsSync(configPath)) {
      try {
        rawToml = fs.readFileSync(configPath, 'utf8');
      } catch (err) {
        return {
          ok: false,
          message: `Impossible de lire ${maskHomePath(configPath, homeDir)} : ${err instanceof Error ? err.message : String(err)}`,
        };
      }
      fs.copyFileSync(configPath, backupPath);
      codexBackupCreated = true;
    }
    const section = buildCodexSection(dataFile);
    const previousSection = extractCodexSection(rawToml);
    let nextToml: string;
    if (previousSection !== null) {
      const at = rawToml.indexOf(previousSection);
      nextToml = `${rawToml.slice(0, at)}${section}${rawToml.slice(at + previousSection.length)}`;
    } else {
      const trimmed = rawToml.replace(/\s+$/, '');
      nextToml = trimmed ? `${trimmed}\n\n${section}\n` : `${section}\n`;
    }
    try {
      writeFileAtomic(configPath, nextToml);
    } catch (err) {
      return {
        ok: false,
        message: `Échec d'écriture de la configuration ${spec.name} : ${err instanceof Error ? err.message : String(err)}`,
      };
    }
    const updatedCodex = inspectSingleClient(spec, homeDir, platform);
    return {
      ok: true,
      client: updatedCodex,
      backupCreated: codexBackupCreated,
      message: codexBackupCreated
        ? `${spec.name} connecté avec succès (sauvegarde créée : ${maskHomePath(backupPath, homeDir)}).`
        : `${spec.name} configuré avec succès (${maskHomePath(configPath, homeDir)}).`,
    };
  }

  let existing: Record<string, unknown> = {};
  let backupCreated = false;

  if (fs.existsSync(configPath)) {
    const raw = fs.readFileSync(configPath, 'utf8').trim();
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return {
            ok: false,
            message: `Le fichier ${maskHomePath(configPath, homeDir)} ne contient pas un objet JSON valide. Aucune modification effectuée.`,
          };
        }
        existing = parsed as Record<string, unknown>;
      } catch {
        return {
          ok: false,
          message: `Impossible de lire ${maskHomePath(configPath, homeDir)} (JSON invalide). Corrigez le fichier avant la connexion auto.`,
        };
      }
    }
    fs.copyFileSync(configPath, backupPath);
    backupCreated = true;
  }

  const containerKey = spec.schema === 'opencode' ? 'mcp' : 'mcpServers';
  const currentServers =
    existing[containerKey] &&
    typeof existing[containerKey] === 'object' &&
    !Array.isArray(existing[containerKey])
      ? { ...(existing[containerKey] as Record<string, unknown>) }
      : {};

  currentServers.monomory = buildExpectedEntry(spec.schema, dataFile);

  const nextConfig: Record<string, unknown> = {
    ...existing,
    [containerKey]: currentServers,
  };

  try {
    writeFileAtomic(configPath, `${JSON.stringify(nextConfig, null, 2)}\n`);
  } catch (err) {
    return {
      ok: false,
      message: `Échec d'écriture de la configuration ${spec.name} : ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  const updated = inspectSingleClient(spec, homeDir, platform);
  return {
    ok: true,
    client: updated,
    backupCreated,
    message: backupCreated
      ? `${spec.name} connecté avec succès (sauvegarde créée : ${maskHomePath(backupPath, homeDir)}).`
      : `${spec.name} configuré avec succès (${maskHomePath(configPath, homeDir)}).`,
  };
}

export function restoreAiClientBackup(
  clientId: AiClientId,
  options?: { homeDir?: string; platform?: NodeJS.Platform },
): AiClientActionResult {
  if (!isValidAiClientId(clientId)) {
    return { ok: false, message: 'Identifiant client IA invalide.' };
  }
  const homeDir = options?.homeDir || os.homedir();
  const platform = options?.platform || process.platform;
  const spec = getSpec(clientId);
  const configPath = spec.resolveConfigPath(homeDir, platform);
  const backupPath = getBackupPath(configPath);

  if (!fs.existsSync(backupPath)) {
    return { ok: false, message: `Aucune sauvegarde disponible pour ${spec.name}.` };
  }

  try {
    const rawBackup = fs.readFileSync(backupPath, 'utf8');
    if (rawBackup.trim() && spec.schema !== 'codex-toml') {
      JSON.parse(rawBackup);
    }
    writeFileAtomic(configPath, rawBackup);
  } catch (err) {
    return {
      ok: false,
      message: `Impossible de restaurer la sauvegarde ${spec.name} : ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  const updated = inspectSingleClient(spec, homeDir, platform);
  return {
    ok: true,
    client: updated,
    message: `Sauvegarde précédente de ${spec.name} restaurée.`,
  };
}

export interface AutoConnectSummary {
  connected: { id: AiClientId; name: string; message: string }[];
  failed: { id: AiClientId; name: string; message: string }[];
  alreadyConnected: number;
}

/**
 * Zero-action MCP wiring: connects (or refreshes) every detected AI client that
 * is installed on this machine. Existing configs are backed up as `.monomory.bak`.
 * Idempotent: already-connected clients whose entry matches the current store
 * path are left untouched.
 */
export function autoConnectAiClients(options?: {
  homeDir?: string;
  platform?: NodeJS.Platform;
}): AutoConnectSummary {
  const clients = detectAiClients(options);
  const summary: AutoConnectSummary = { connected: [], failed: [], alreadyConnected: 0 };
  for (const client of clients) {
    if (!client.installed || client.status === 'not_installed') continue;
    if (client.status === 'connected') {
      summary.alreadyConnected += 1;
      continue;
    }
    const res = connectAiClient(client.id, options);
    if (res.ok) {
      summary.connected.push({ id: client.id, name: client.name, message: res.message });
    } else {
      summary.failed.push({ id: client.id, name: client.name, message: res.message });
    }
  }
  return summary;
}

export function initDockerKit(options: {
  targetDir: string;
  bridgeSourcePath: string;
  port?: number;
  force?: boolean;
  containerName?: string;
}): DockerKitResult {
  const targetDir = path.resolve(options.targetDir);
  const safePort =
    options.port && Number.isInteger(options.port) && options.port > 0 && options.port < 65536
      ? options.port
      : 3300;
  const containerName =
    options.containerName && /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,62}$/.test(options.containerName)
      ? options.containerName
      : 'monomory';
  const force = Boolean(options.force);

  fs.mkdirSync(targetDir, { recursive: true });
  const secretsDir = path.join(targetDir, 'secrets');
  fs.mkdirSync(secretsDir, { recursive: true });

  const createdFiles: string[] = [];
  const skippedFiles: string[] = [];

  // 1. Cryptographic secret file (0600 on POSIX)
  const tokenFilePath = path.join(secretsDir, 'monomory_mcp_token');
  let secretToken: string;
  if (fs.existsSync(tokenFilePath) && !force) {
    secretToken = fs.readFileSync(tokenFilePath, 'utf8').trim();
    if (!secretToken) {
      secretToken = crypto.randomBytes(32).toString('hex');
      writeFileAtomic(tokenFilePath, `${secretToken}\n`, 0o600);
      createdFiles.push('secrets/monomory_mcp_token');
    } else {
      skippedFiles.push('secrets/monomory_mcp_token');
    }
  } else {
    secretToken = crypto.randomBytes(32).toString('hex');
    writeFileAtomic(tokenFilePath, `${secretToken}\n`, 0o600);
    try {
      fs.chmodSync(tokenFilePath, 0o600);
    } catch {
      // Windows NTFS ignores POSIX chmod
    }
    createdFiles.push('secrets/monomory_mcp_token');
  }

  // 2. Zero-dependency bridge script
  const bridgeDest = path.join(targetDir, 'monomory-mcp-bridge.mjs');
  if (fs.existsSync(options.bridgeSourcePath) && (!fs.existsSync(bridgeDest) || force)) {
    fs.copyFileSync(options.bridgeSourcePath, bridgeDest);
    try {
      fs.chmodSync(bridgeDest, 0o755);
    } catch {
      // Ignore on Windows
    }
    createdFiles.push('monomory-mcp-bridge.mjs');
  } else if (fs.existsSync(bridgeDest)) {
    skippedFiles.push('monomory-mcp-bridge.mjs');
  }

  // 3. Universal Docker Compose (Windows / macOS / native Linux compatible)
  const composeFileName =
    fs.existsSync(path.join(targetDir, 'docker-compose.yml')) && !force
      ? 'docker-compose.monomory.yml'
      : 'docker-compose.yml';
  const composePath = path.join(targetDir, composeFileName);
  const composeContent = `# Généré par monomory docker-init (compatible Windows, macOS et Linux natif)
# Démarrage : docker compose -f ${composeFileName} up -d
services:
  monomory:
    image: monority/monomory:latest
    container_name: ${containerName}
    restart: unless-stopped
    ports:
      - "127.0.0.1:${safePort}:3300"
    environment:
      NODE_ENV: production
      MONOMORY_MODE: app
      MONOMORY_PORT: "3300"
      MONOMORY_BIND_HOST: 0.0.0.0
      MONORITY_DATA_FILE: /data/memory.sqlite
      MONORITY_MCP_TOKEN_FILE: /run/secrets/monomory_mcp_token
    secrets:
      - monomory_mcp_token
    volumes:
      - monomory_data:/data
    networks:
      - monomory_net

  # Exemple de conteneur agent IA (Claude Code / Codex / OpenCode / Pi) sur le même réseau :
  # ai-agent:
  #   image: node:22-slim
  #   extra_hosts:
  #     - "host.docker.internal:host-gateway"
  #   environment:
  #     MONOMORY_MCP_URL: http://monomory:3300/api/mcp
  #     MONOMORY_MCP_TOKEN_FILE: /run/secrets/monomory_mcp_token
  #   secrets:
  #     - monomory_mcp_token
  #   volumes:
  #     - ./monomory-mcp-bridge.mjs:/usr/local/bin/monomory-mcp-bridge.mjs:ro
  #   networks:
  #     - monomory_net

secrets:
  monomory_mcp_token:
    file: ./secrets/monomory_mcp_token

volumes:
  monomory_data:

networks:
  monomory_net:
    name: monomory_net
`;

  if (!fs.existsSync(composePath) || force) {
    writeFileAtomic(composePath, composeContent);
    createdFiles.push(composeFileName);
  } else {
    skippedFiles.push(composeFileName);
  }

  // 4. Ready-to-use MCP client snippet for Docker agent containers
  const mcpSnippetPath = path.join(targetDir, 'mcp-docker.json');
  const mcpSnippetContent = `${JSON.stringify(
    {
      mcpServers: {
        monomory: {
          command: 'node',
          args: ['/usr/local/bin/monomory-mcp-bridge.mjs'],
          env: {
            MONOMORY_MCP_URL: 'http://monomory:3300/api/mcp',
            MONOMORY_MCP_TOKEN_FILE: '/run/secrets/monomory_mcp_token',
          },
        },
      },
    },
    null,
    2,
  )}\n`;

  if (!fs.existsSync(mcpSnippetPath) || force) {
    writeFileAtomic(mcpSnippetPath, mcpSnippetContent);
    createdFiles.push('mcp-docker.json');
  } else {
    skippedFiles.push('mcp-docker.json');
  }

  return {
    ok: true,
    targetDir,
    createdFiles,
    skippedFiles,
    composeFileName,
    tokenFilePath,
  };
}

export function isPortAvailable(port: number, host = '127.0.0.1'): Promise<boolean> {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.unref();
    server.once('error', () => resolve(false));
    server.once('listening', () => {
      server.close(() => resolve(true));
    });
    server.listen(port, host);
  });
}

export async function findAvailablePort(
  preferredPort: number,
  host = '127.0.0.1',
  maxAttempts = 15,
): Promise<{ port: number; shifted: boolean }> {
  for (let offset = 0; offset < maxAttempts; offset++) {
    const candidate = preferredPort + offset;
    if (candidate >= 65535) break;
    if (await isPortAvailable(candidate, host)) {
      return { port: candidate, shifted: offset > 0 };
    }
  }
  return { port: preferredPort, shifted: false };
}

export function isHeadlessEnvironment(): boolean {
  if (process.env.CI === 'true' || process.env.CI === '1') return true;
  if (process.env.SSH_CONNECTION || process.env.SSH_TTY) return true;
  if (process.env.MONOMORY_NO_OPEN === '1') return true;
  if (process.platform === 'linux' && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) {
    return true;
  }
  try {
    if (fs.existsSync('/.dockerenv')) return true;
  } catch {
    // Ignore
  }
  return false;
}

export function openBrowserUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (
    parsed.protocol !== 'http:' ||
    (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost')
  ) {
    return false;
  }
  if (isHeadlessEnvironment()) return false;

  const safeUrl = parsed.toString();
  try {
    let child;
    if (process.platform === 'win32') {
      child = spawn('cmd', ['/c', 'start', '', safeUrl], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      });
    } else if (process.platform === 'darwin') {
      child = spawn('open', [safeUrl], {
        detached: true,
        stdio: 'ignore',
      });
    } else {
      child = spawn('xdg-open', [safeUrl], {
        detached: true,
        stdio: 'ignore',
      });
    }
    child.on('error', () => {
      // Ignore missing browser binary gracefully
    });
    child.unref();
    return true;
  } catch {
    return false;
  }
}

export async function runDoctor(options?: {
  port?: number;
  fix?: boolean;
  bridgePath?: string;
  homeDir?: string;
  platform?: NodeJS.Platform;
  skipPortCheck?: boolean;
}): Promise<DoctorReport> {
  const port = options?.port ?? 3300;
  const fix = Boolean(options?.fix);
  const platform = options?.platform || process.platform;
  const homeDir = options?.homeDir || os.homedir();
  const checks: DoctorCheck[] = [];

  // 1. Node.js version & SQLite WAL engine
  const majorNode = Number(process.versions.node.split('.')[0] || 0);
  const storageInfo = getLocalStorageInfo();
  if (majorNode >= 22 && storageInfo.engine === 'sqlite-wal') {
    checks.push({
      id: 'node-sqlite',
      label: 'Moteur Node.js & SQLite WAL',
      status: 'ok',
      detail: `Node v${process.versions.node} avec moteur SQLite WAL natif actif.`,
    });
  } else {
    checks.push({
      id: 'node-sqlite',
      label: 'Moteur Node.js & SQLite WAL',
      status: 'warn',
      detail: `Node v${process.versions.node} détecté (moteur actif : ${storageInfo.engine}).`,
      actionHint: 'Installez Node.js 22+ pour bénéficier de SQLite WAL natif.',
    });
  }

  // 2. Local storage directory permissions
  const dirExists = fs.existsSync(storageInfo.baseDir);
  if (!dirExists && fix) {
    try {
      fs.mkdirSync(storageInfo.baseDir, { recursive: true });
      checks.push({
        id: 'storage-dir',
        label: 'Dossier de stockage local',
        status: 'fixed',
        detail: `Dossier créé automatiquement : ${storageInfo.baseDir} (${storageInfo.fileName}).`,
      });
    } catch (err) {
      checks.push({
        id: 'storage-dir',
        label: 'Dossier de stockage local',
        status: 'error',
        detail: `Impossible de créer ${storageInfo.baseDir} : ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  } else if (dirExists) {
    try {
      fs.accessSync(storageInfo.baseDir, fs.constants.W_OK);
      checks.push({
        id: 'storage-dir',
        label: 'Dossier de stockage local',
        status: 'ok',
        detail: `Accessible en écriture : ${storageInfo.baseDir} (${storageInfo.fileName}).`,
      });
    } catch {
      checks.push({
        id: 'storage-dir',
        label: 'Dossier de stockage local',
        status: 'error',
        detail: `Dossier en lecture seule : ${storageInfo.baseDir}.`,
        actionHint: 'Vérifiez les permissions du dossier ou utilisez --data <chemin>.',
      });
    }
  } else {
    checks.push({
      id: 'storage-dir',
      label: 'Dossier de stockage local',
      status: 'ok',
      detail: `Sera créé automatiquement au premier lancement dans ${storageInfo.baseDir}.`,
    });
  }

  // 3. Port check (skip when called from inside the running server itself)
  if (!options?.skipPortCheck) {
    const free = await isPortAvailable(port, '127.0.0.1');
    if (free) {
      checks.push({
        id: 'port',
        label: `Port local ${port}`,
        status: 'ok',
        detail: `Port ${port} libre sur 127.0.0.1.`,
      });
    } else {
      // Check if monomory itself is already responding on this port
      let isMonomoryRunning = false;
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 1200);
        const res = await fetch(`http://127.0.0.1:${port}/api/health`, {
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (res.ok) {
          const data = (await res.json()) as { mcp_ready?: boolean };
          isMonomoryRunning = Boolean(data.mcp_ready);
        }
      } catch {
        isMonomoryRunning = false;
      }

      if (isMonomoryRunning) {
        checks.push({
          id: 'port',
          label: `Port local ${port}`,
          status: 'ok',
          detail: `monomory est déjà actif et joignable sur http://127.0.0.1:${port}.`,
        });
      } else {
        const alt = await findAvailablePort(port + 1, '127.0.0.1');
        checks.push({
          id: 'port',
          label: `Port local ${port}`,
          status: 'warn',
          detail: `Le port ${port} est occupé par un autre processus.`,
          actionHint:
            platform === 'win32'
              ? `Lancez "npx monomory" (bascule auto sur ${alt.port}) ou vérifiez vos tâches planifiées Windows.`
              : `Lancez "npx monomory" : le port ${alt.port} sera sélectionné automatiquement.`,
        });
      }
    }
  }

  // 4. Docker MCP Token & bridge script
  const tokenConfigured = Boolean(getConfiguredMcpToken());
  checks.push({
    id: 'docker-mcp',
    label: 'Pont Docker MCP sécurisé',
    status: tokenConfigured ? 'ok' : 'warn',
    detail: tokenConfigured
      ? 'Jeton Bearer configuré (env ou fichier secret) — pont Docker prêt sur /api/mcp.'
      : 'Aucun jeton Docker configuré (facultatif si vous n’utilisez pas de conteneur IA).',
    ...(tokenConfigured
      ? {}
      : { actionHint: 'Exécutez "npx monomory docker-init" pour générer automatiquement le kit Docker.' }),
  });

  if (options?.bridgePath) {
    const bridgeOk = fs.existsSync(options.bridgePath);
    checks.push({
      id: 'bridge-file',
      label: 'Script pont zéro-dépendance',
      status: bridgeOk ? 'ok' : 'error',
      detail: bridgeOk
        ? 'Script pont prêt à être exporté via "npx monomory print-bridge".'
        : 'Script pont introuvable dans cette installation.',
    });
  }
  // Autostart at login (silent background relaunch after a reboot)
  try {
    const autostart = getAutostartStatus();
    if (autostart.supported) {
      checks.push({
        id: 'autostart',
        label: 'Démarrage automatique au login',
        status: autostart.installed ? 'ok' : 'warn',
        detail: autostart.installed
          ? `Démarrage automatique actif (${autostart.path}).`
          : 'Non installé : monomory ne se relancera pas seul après un redémarrage.',
        ...(autostart.installed
          ? {}
          : {
              actionHint:
                'Lancez "npx monomory" une fois ou "npx monomory autostart --install".',
            }),
      });
    }
  } catch {
    // Never let autostart probing break diagnostics
  }

  // 5. AI Clients detection (and optional --fix for needs_update)
  let clients = detectAiClients({ homeDir, platform });
  let autoFixedCount = 0;
  if (fix) {
    for (const c of clients) {
      if (c.status === 'needs_update' || c.status === 'detected') {
        const res = connectAiClient(c.id, { homeDir, platform });
        if (res.ok) autoFixedCount++;
      }
    }
    if (autoFixedCount > 0) {
      clients = detectAiClients({ homeDir, platform });
    }
  }

  const connectedClients = clients.filter((c) => c.status === 'connected');
  const detectedClients = clients.filter((c) => c.status === 'detected');
  const outdatedClients = clients.filter((c) => c.status === 'needs_update');

  if (autoFixedCount > 0) {
    checks.push({
      id: 'ai-clients',
      label: 'Clients IA locaux (MCP)',
      status: 'fixed',
      detail: `${autoFixedCount} configuration(s) mise(s) à jour automatiquement avec sauvegarde .bak (${connectedClients.length} client(s) connecté(s)).`,
    });
  } else if (connectedClients.length > 0 && outdatedClients.length === 0) {
    checks.push({
      id: 'ai-clients',
      label: 'Clients IA locaux (MCP)',
      status: 'ok',
      detail: `${connectedClients.length} client(s) connecté(s) : ${connectedClients.map((c) => c.name).join(', ')}.`,
    });
  } else if (outdatedClients.length > 0) {
    checks.push({
      id: 'ai-clients',
      label: 'Clients IA locaux (MCP)',
      status: 'warn',
      detail: `${outdatedClients.length} client(s) à mettre à jour : ${outdatedClients.map((c) => c.name).join(', ')}.`,
      actionHint: 'Exécutez "npx monomory doctor --fix" ou connectez-les en 1 clic dans l’interface.',
    });
  } else if (detectedClients.length > 0) {
    checks.push({
      id: 'ai-clients',
      label: 'Clients IA locaux (MCP)',
      status: 'warn',
      detail: `${detectedClients.length} outil(s) détecté(s) non encore connecté(s) : ${detectedClients.map((c) => c.name).join(', ')}.`,
      actionHint: 'Exécutez "npx monomory setup" ou utilisez le bouton 1 clic dans l’application.',
    });
  } else {
    checks.push({
      id: 'ai-clients',
      label: 'Clients IA locaux (MCP)',
      status: 'ok',
      detail: 'Aucun client IA standard détecté pour le moment (configuration 1 clic disponible dans l’app).',
    });
  }

  const hasError = checks.some((c) => c.status === 'error');
  return {
    ok: !hasError,
    platform,
    nodeVersion: process.versions.node,
    checks,
  };
}
