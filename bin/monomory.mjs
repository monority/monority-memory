#!/usr/bin/env node
/**
 * monomory CLI — Zero-friction local launcher, 1-click AI auto-setup,
 * turnkey Docker kit generator, diagnostics (doctor), and MCP stdio bridge.
 *
 * Automatically executes compiled dist/cli/{server,mcp}.mjs bundles directly
 * with Node.js (zero TypeScript sources or tsx needed in npm/Docker builds),
 * and falls back to tsx in local source development.
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AI_CLIENT_IDS,
  autoConnectAiClients,
  connectAiClient,
  detectAiClients,
  findAvailablePort,
  initDockerKit,
  isHeadlessEnvironment,
  isValidAiClientId,
  openBrowserUrl,
  resolveDefaultDataFile,
  runDoctor,
} from '../server/autoSetup';
import {
  getAutostartStatus,
  installAutostart,
  removeAutostart,
} from '../server/autostart';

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
  monomory docker-init [--dir <dossier>] [--port <port>] [--force] [--up] [--name <conteneur>]
  monomory autostart [--install|--remove|--status]
  monomory doctor [--fix] [--port <port>]
  monomory mcp [--data <path>]
  monomory bridge [--check]
  monomory print-bridge
  monomory --version | --help

Examples:
  npx monomory                                   Démarre l'app locale et ouvre le navigateur
  npx monomory setup                             Connecte automatiquement Claude, Cursor, Windsurf (.bak)
  npx monomory docker-init --up                  Kit Docker + démarrage immédiat du conteneur
  npx monomory autostart --remove                Désactive le démarrage auto au login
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

async function probeExistingMonomory(port, host) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 900);
    const res = await fetch(`http://${host}:${port}/api/health`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    return data && data.mcp_ready === true ? data : null;
  } catch {
    return null;
  }
}

if (command === 'autostart') {
  const action = restArgs.includes('--remove')
    ? 'remove'
    : restArgs.includes('--status')
      ? 'status'
      : 'install';
  if (action === 'status') {
    const st = getAutostartStatus();
    console.log(`Démarrage automatique : ${st.installed ? 'actif' : 'inactif'} (${st.path || 'non pris en charge'})`);
    process.exit(st.installed ? 0 : 1);
  }
  const res = action === 'remove' ? removeAutostart() : installAutostart();
  console.log(res.message);
  process.exit(res.ok ? 0 : 1);
}

if (command === 'docker-init') {
  const targetDir = getFlagValue('--dir') || process.cwd();
  const portVal = Number(getFlagValue('--port') || 3300);
  const safePort = Number.isInteger(portVal) && portVal > 0 && portVal < 65536 ? portVal : 3300;
  const force = restArgs.includes('--force');
  const startNow = restArgs.includes('--up');
  const containerName = getFlagValue('--name');

  const result = initDockerKit({
    targetDir,
    bridgeSourcePath: bridgePath,
    port: safePort,
    force,
    ...(containerName ? { containerName } : {}),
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
  const composePath = path.join(result.targetDir, result.composeFileName);
  const localUrl = `http://127.0.0.1:${safePort}`;
  if (!startNow) {
    console.log(`\nProchaine étape :`);
    console.log(`  docker compose -f ${result.composeFileName} up -d`);
    console.log(`  Puis ouvrez ${localUrl} dans votre navigateur.\n`);
    process.exit(0);
  }

  console.log('\nDémarrage du conteneur (docker compose up -d) :\n');
  const up = spawnSync('docker', ['compose', '-f', composePath, 'up', '-d'], {
    cwd: result.targetDir,
    stdio: 'inherit',
  });
  if (up.error || up.status !== 0) {
    console.error(`\nÉchec du démarrage Docker : ${up.error ? up.error.message : 'code ' + up.status}`);
    console.error('Vérifiez que Docker Desktop est lancé, puis relancez :');
    console.error(`  docker compose -f ${composePath} up -d`);
    process.exit(1);
  }

  let ready = false;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    await new Promise((r) => setTimeout(r, 500));
    try {
      const res = await fetch(`${localUrl}/api/health`);
      if (res.ok) {
        ready = true;
        break;
      }
    } catch {
      // Container still starting
    }
  }
  if (ready) {
    console.log(`\nmonomory est prêt → ${localUrl}\n`);
    if (!isHeadlessEnvironment() && !restArgs.includes('--no-open')) {
      openBrowserUrl(localUrl);
    }
    process.exit(0);
  }
  console.log(`\nConteneur démarré, mais /api/health ne répond pas encore sur ${localUrl}.`);
  console.log('Consultez les journaux : docker compose -f ' + composePath + ' logs\n');
  process.exit(1);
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
  env.MONORITY_DATA_FILE = resolveDefaultDataFile();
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
} else if (command === 'site') {
  console.error('La commande "site" a ete retiree : le site vitrine est deploye separement. Utilisez "monomory" pour l application locale.');
  process.exit(1);
} else if (command === 'app') {
  const defaultPort = 3300;
  const preferredPort = Number(portArg || env.MONOMORY_PORT || defaultPort);
  const validPreferred =
    Number.isInteger(preferredPort) && preferredPort > 0 && preferredPort < 65536
      ? preferredPort
      : defaultPort;

  const bindHost = host || env.MONOMORY_BIND_HOST || '127.0.0.1';
  const shouldAutoShiftPort = !portArg && (bindHost === '127.0.0.1' || bindHost === 'localhost');
  if (bindHost === '127.0.0.1' || bindHost === 'localhost') {
    const existing = await probeExistingMonomory(validPreferred, bindHost);
    if (existing) {
      const existingUrl = `http://${bindHost}:${validPreferred}`;
      console.log(`monomory déjà actif sur ${existingUrl} — ouverture de l'instance existante`);
      try {
        const dir = typeof existing.storage_dir === 'string' ? existing.storage_dir : '';
        const file = typeof existing.storage_file === 'string' ? existing.storage_file : 'memory.sqlite';
        const localFile = dir ? path.join(dir, file) : '';
        // Only wire local clients when the store lives on this machine (skip Docker /data)
        if (localFile && fs.existsSync(localFile)) {
          process.env.MONORITY_DATA_FILE = localFile;
          const summary = autoConnectAiClients();
          for (const item of summary.connected) {
            console.log(`monomory [auto-setup] ${item.name} — ${item.message}`);
          }
        }
      } catch {
        // Never block opening the existing instance
      }
      if (!noOpen && !isHeadlessEnvironment()) {
        openBrowserUrl(existingUrl);
      }
      process.exit(0);
    }
  }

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

// Keep MCP stdio streams clean: node:sqlite may emit an ExperimentalWarning on Node 22.
if (
  runtimeBin === process.execPath &&
  !spawnArgs.includes('--disable-warning=ExperimentalWarning')
) {
  spawnArgs.unshift('--disable-warning=ExperimentalWarning');
}

const child = spawn(runtimeBin, spawnArgs, {
  cwd: pkgRoot,
  env,
  stdio: 'inherit',
  shell: process.platform === 'win32' && runtimeBin !== process.execPath,
});

// Auto-open local browser once the server passes /api/health (skipped in Docker/CI/SSH/--no-open)
if (command === 'app' && resolvedPort && !noOpen && !isHeadlessEnvironment()) {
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
