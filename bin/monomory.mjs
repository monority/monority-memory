#!/usr/bin/env node
/**
 * monomory CLI — Zero-friction local launcher, 1-click AI auto-setup,
 * turnkey Docker kit generator, diagnostics (doctor), and MCP stdio bridge.
 *
 * Automatically executes compiled dist/cli/{server,mcp}.mjs bundles directly
 * with Node.js (zero TypeScript sources or tsx needed in npm/Docker builds),
 * and falls back to tsx in local source development.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AI_CLIENT_IDS,
  connectAiClient,
  detectAiClients,
  findAvailablePort,
  initDockerKit,
  isHeadlessEnvironment,
  isValidAiClientId,
  openBrowserUrl,
  runDoctor,
} from '../server/autoSetup';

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
  console.log(`monomory v${pkgJson.version} — Mémoire projet locale & pont MCP zéro-friction

Usage:
  monomory [app] [--port <port>] [--host <host>] [--data <path>] [--no-open]
  monomory init | setup [--client <id>] [--all]
  monomory docker-init [--dir <dossier>] [--port <port>] [--force]
  monomory doctor [--fix] [--port <port>]
  monomory mcp [--data <path>]
  monomory bridge [--check]
  monomory print-bridge
  monomory site [--port <port>] [--no-open]
  monomory --version | --help

Examples:
  npx monomory                                   Démarre l'app locale et ouvre le navigateur
  npx monomory setup                             Connecte automatiquement Claude, Cursor, Windsurf (.bak)
  npx monomory docker-init                       Génère le kit Docker clé en main (secret, pont, compose)
  npx monomory doctor --fix                      Diagnostique l'environnement et répare automatiquement
  npx monomory mcp                               Démarre le serveur MCP stdio pour vos outils IA
  npx monomory print-bridge > monomory-bridge.mjs Exporte le script pont zéro-dépendance pour Docker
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

const compiledBridge = path.join(pkgRoot, 'dist', 'cli', 'monomory-docker-mcp-bridge.mjs');
const devBridge = path.join(pkgRoot, 'scripts', 'monomory-docker-mcp-bridge.mjs');
const bridgePath = fs.existsSync(compiledBridge) ? compiledBridge : devBridge;

if (command === 'print-bridge' || args.includes('--print-bridge')) {
  if (!fs.existsSync(bridgePath)) {
    console.error('Script pont Docker introuvable dans cette installation monomory.');
    process.exit(1);
  }
  process.stdout.write(fs.readFileSync(bridgePath, 'utf8'));
  process.exit(0);
}

if (command === 'docker-init') {
  const targetDir = getFlagValue('--dir') || process.cwd();
  const portVal = Number(getFlagValue('--port') || 3300);
  const force = restArgs.includes('--force');

  const result = initDockerKit({
    targetDir,
    bridgeSourcePath: bridgePath,
    port: Number.isInteger(portVal) ? portVal : 3300,
    force,
  });

  console.log(`\nKit Docker monomory prêt dans : ${result.targetDir}\n`);
  if (result.createdFiles.length > 0) {
    console.log('Fichiers générés :');
    for (const file of result.createdFiles) {
      console.log(`  + ${file}`);
    }
  }
  if (result.skippedFiles.length > 0) {
    console.log('Déjà présents (conservés, utilisez --force pour régénérer) :');
    for (const file of result.skippedFiles) {
      console.log(`  · ${file}`);
    }
  }
  console.log(`\nProchaine étape :`);
  console.log(`  docker compose -f ${result.composeFileName} up -d`);
  console.log(`  Puis ouvrez http://127.0.0.1:${Number.isInteger(portVal) ? portVal : 3300} dans votre navigateur.\n`);
  process.exit(0);
}

if (command === 'setup' || command === 'init') {
  const requestedClient = getFlagValue('--client');
  const connectAll = restArgs.includes('--all');
  const clients = detectAiClients();

  let targets = [];
  if (requestedClient) {
    if (!isValidAiClientId(requestedClient)) {
      console.error(
        `Client inconnu : "${requestedClient}". Valeurs acceptées : ${AI_CLIENT_IDS.join(', ')}`,
      );
      process.exit(1);
    }
    targets = clients.filter((c) => c.id === requestedClient);
  } else if (connectAll) {
    targets = clients;
  } else {
    targets = clients.filter((c) => c.installed);
  }

  console.log(`\nmonomory setup (OS : ${process.platform})\n`);
  if (targets.length === 0) {
    console.log('Aucun outil IA standard détecté automatiquement sur cette machine.');
    console.log(
      `Vous pouvez cibler un outil précis avec : npx monomory setup --client <${AI_CLIENT_IDS.join('|')}>`,
    );
    console.log('Ou lancer l’interface locale pour configurer en 1 clic : npx monomory\n');
    process.exit(0);
  }

  let hasErrors = false;
  for (const target of targets) {
    if (target.status === 'connected' && !requestedClient) {
      console.log(`  [OK]       ${target.name} — déjà connecté (${target.configPathDisplay})`);
      continue;
    }
    const res = connectAiClient(target.id);
    if (res.ok) {
      console.log(`  [CONNECTÉ] ${target.name} — ${res.message}`);
    } else {
      hasErrors = true;
      console.error(`  [ERREUR]   ${target.name} — ${res.message}`);
    }
  }
  console.log('\nRedémarrez vos outils IA pour activer les 4 outils MCP monomory.\n');
  process.exit(hasErrors ? 1 : 0);
}

if (command === 'doctor') {
  const fix = restArgs.includes('--fix');
  const portVal = Number(getFlagValue('--port') || process.env.MONOMORY_PORT || 3300);
  const report = await runDoctor({
    port: Number.isInteger(portVal) && portVal > 0 ? portVal : 3300,
    fix,
    bridgePath,
  });

  console.log(
    `\nmonomory doctor v${pkgJson.version} — ${report.platform} · Node v${report.nodeVersion}\n`,
  );
  const badge = {
    ok: '[OK]     ',
    fixed: '[CORRIGÉ]',
    warn: '[ALERTE] ',
    error: '[ERREUR] ',
  };
  for (const check of report.checks) {
    console.log(`  ${badge[check.status]} ${check.label} : ${check.detail}`);
    if (check.actionHint) {
      console.log(`            -> ${check.actionHint}`);
    }
  }
  console.log('');
  process.exit(report.ok ? 0 : 1);
}

function resolveTsxBin() {
  const ext = process.platform === 'win32' ? '.cmd' : '';
  const localBin = path.join(pkgRoot, 'node_modules', '.bin', `tsx${ext}`);
  if (fs.existsSync(localBin)) return localBin;
  return `tsx${ext}`;
}

const dataPath = getFlagValue('--data');
const host = getFlagValue('--host');
const portArg = getFlagValue('--port');
const noOpen = restArgs.includes('--no-open');

const env = {
  ...process.env,
};

if (dataPath) {
  env.MONORITY_DATA_FILE = path.resolve(process.cwd(), dataPath);
} else if (!env.MONORITY_DATA_FILE && !env.MONOMORY_DATA_FILE) {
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
let resolvedPort = null;

if (command === 'bridge') {
  if (!fs.existsSync(bridgePath)) {
    console.error('Script pont Docker introuvable dans cette installation monomory.');
    process.exit(1);
  }
  runtimeBin = process.execPath;
  spawnArgs = [bridgePath, ...restArgs];
} else if (command === 'mcp') {
  if (useCompiled) {
    runtimeBin = process.execPath;
    spawnArgs = [compiledMcp];
  } else {
    runtimeBin = resolveTsxBin();
    spawnArgs = [path.join(pkgRoot, 'scripts', 'monority-mcp.ts')];
  }
} else if (command === 'site' || command === 'app') {
  const defaultPort = command === 'site' ? 3301 : 3300;
  const preferredPort = Number(portArg || env.MONOMORY_PORT || defaultPort);
  const validPreferred =
    Number.isInteger(preferredPort) && preferredPort > 0 && preferredPort < 65536
      ? preferredPort
      : defaultPort;

  const bindHost = host || env.MONOMORY_BIND_HOST || '127.0.0.1';
  const shouldAutoShiftPort = !portArg && (bindHost === '127.0.0.1' || bindHost === 'localhost');

  if (shouldAutoShiftPort) {
    const found = await findAvailablePort(validPreferred, bindHost);
    resolvedPort = found.port;
    if (found.shifted) {
      console.log(
        `Port ${validPreferred} déjà occupé — bascule automatique sur http://127.0.0.1:${resolvedPort}`,
      );
    }
  } else {
    resolvedPort = validPreferred;
  }

  const modeArgs = ['--mode', command, '--port', String(resolvedPort)];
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

// Auto-open local browser once the server passes /api/health (skipped in Docker/CI/SSH/--no-open)
if ((command === 'app' || command === 'site') && resolvedPort && !noOpen && !isHeadlessEnvironment()) {
  const targetUrl = `http://127.0.0.1:${resolvedPort}`;
  void (async () => {
    for (let attempt = 0; attempt < 30; attempt++) {
      await new Promise((r) => setTimeout(r, 200));
      if (child.exitCode !== null) return;
      try {
        const res = await fetch(`${targetUrl}/api/health`);
        if (res.ok) {
          openBrowserUrl(targetUrl);
          return;
        }
      } catch {
        // Server still booting
      }
    }
  })();
}

const forwardSignal = (sig) => {
  if (!child.killed && child.exitCode === null) {
    try {
      child.kill(sig);
    } catch {
      // Ignore if child already exited
    }
  }
};
process.on('SIGINT', () => forwardSignal('SIGINT'));
process.on('SIGTERM', () => forwardSignal('SIGTERM'));

child.on('error', (err) => {
  console.error(`Impossible de démarrer monomory : ${err.message}`);
  process.exit(1);
});

child.on('exit', (code, signal) => {
  if (signal) {
    process.exit(0);
  } else {
    process.exit(code ?? 0);
  }
});
