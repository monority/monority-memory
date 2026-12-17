#!/usr/bin/env node
/**
 * monomory CLI — Single-command local launcher & MCP stdio bridge.
 *
 * Automatically executes compiled dist/cli/{server,mcp}.mjs bundles directly
 * with Node.js (zero TypeScript sources or tsx needed in npm/Docker builds),
 * and falls back to tsx in local source development.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Works from both /bin/monomory.mjs (dev) and /dist/cli/monomory.mjs (published build)
const pkgRoot = fs.existsSync(path.resolve(__dirname, '..', 'package.json'))
  ? path.resolve(__dirname, '..')
  : path.resolve(__dirname, '..', '..');

const pkgJson = JSON.parse(fs.readFileSync(path.join(pkgRoot, 'package.json'), 'utf8'));

const args = process.argv.slice(2);
const command = args[0] && !args[0].startsWith('-') ? args[0] : 'app';
const restArgs = args[0] && !args[0].startsWith('-') ? args.slice(1) : args;

if (args.includes('--help') || args.includes('-h') || command === 'help') {
  console.log(`monomory v${pkgJson.version} — Mémoire projet locale & pont MCP

Usage:
  monomory [app] [--port <port>] [--host <host>] [--data <path>]
  monomory mcp [--data <path>]
  monomory site [--port <port>]
  monomory --version | --help

Examples:
  npx monomory                     Lance l'app locale sur http://127.0.0.1:3300
  npx monomory mcp                 Démarre le serveur MCP stdio pour Claude / Cursor
  npx monomory --port 3400         Lance l'app locale sur le port 3400
`);
  process.exit(0);
}

if (args.includes('--version') || args.includes('-v')) {
  console.log(pkgJson.version);
  process.exit(0);
}

function getFlagValue(flag) {
  const idx = restArgs.indexOf(flag);
  if (idx !== -1 && restArgs[idx + 1] && !restArgs[idx + 1].startsWith('-')) {
    return restArgs[idx + 1];
  }
  return undefined;
}

function resolveTsxBin() {
  const ext = process.platform === 'win32' ? '.cmd' : '';
  const localBin = path.join(pkgRoot, 'node_modules', '.bin', `tsx${ext}`);
  if (fs.existsSync(localBin)) return localBin;
  return `tsx${ext}`;
}

const dataPath = getFlagValue('--data');
const host = getFlagValue('--host');
const port = getFlagValue('--port');

const env = {
  ...process.env,
};

if (dataPath) {
  env.MONORITY_DATA_FILE = path.resolve(process.cwd(), dataPath);
} else if (!env.MONORITY_DATA_FILE) {
  env.MONORITY_DATA_FILE = path.resolve(process.cwd(), '.monority', 'memory.sqlite');
}

if (host) {
  env.MONOMORY_BIND_HOST = host;
}

const compiledServer = path.join(pkgRoot, 'dist', 'cli', 'server.mjs');
const compiledMcp = path.join(pkgRoot, 'dist', 'cli', 'mcp.mjs');
const useCompiled = fs.existsSync(compiledServer) && fs.existsSync(compiledMcp);

let runtimeBin;
let spawnArgs;

if (command === 'mcp') {
  if (useCompiled) {
    runtimeBin = process.execPath;
    spawnArgs = [compiledMcp];
  } else {
    runtimeBin = resolveTsxBin();
    spawnArgs = [path.join(pkgRoot, 'scripts', 'monority-mcp.ts')];
  }
} else if (command === 'site' || command === 'app') {
  const modeArgs = ['--mode', command];
  if (port) modeArgs.push('--port', port);
  if (host) modeArgs.push('--host', host);

  if (useCompiled) {
    runtimeBin = process.execPath;
    spawnArgs = [compiledServer, ...modeArgs];
    env.NODE_ENV = 'production';
  } else {
    runtimeBin = resolveTsxBin();
    spawnArgs = [path.join(pkgRoot, 'server.ts'), ...modeArgs];
    if (fs.existsSync(path.join(pkgRoot, 'dist', 'app.html')) && !env.NODE_ENV) {
      env.NODE_ENV = 'production';
    }
  }
} else {
  console.error(`Commande inconnue : "${command}". Utilisez "monomory --help".`);
  process.exit(1);
}

const child = spawn(runtimeBin, spawnArgs, {
  cwd: pkgRoot,
  env,
  stdio: 'inherit',
  shell: process.platform === 'win32' && runtimeBin !== process.execPath,
});

child.on('error', (err) => {
  console.error(`Impossible de démarrer monomory : ${err.message}`);
  process.exit(1);
});

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
  } else {
    process.exit(code ?? 0);
  }
});
