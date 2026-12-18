import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface AutostartStatus {
  supported: boolean;
  installed: boolean;
  path: string | null;
  platform: NodeJS.Platform;
}

function homeDir(): string {
  return os.homedir();
}

/**
 * Absolute command line used by the login script to start monomory in the
 * background. Prefers the globally installed `npx` (next to the running node
 * binary or in the npm global prefix); falls back to `node <cli> --no-open`
 * so it also works from an `npx` cache directory.
 */
export function resolveAutostartCommand(): { file: string; args: string[] } {
  const platform = process.platform;
  const nodeDir = path.dirname(process.execPath);
  const cliCandidates: string[] = [];
  const argv1 = process.argv[1] ? path.resolve(process.argv[1]) : '';
  if (argv1) {
    const dir = path.dirname(argv1);
    cliCandidates.push(path.join(dir, 'monomory.mjs'));
    cliCandidates.push(path.resolve(dir, '..', 'monomory.mjs'));
  }
  const isEphemeralNpxPath = (candidate: string) =>
    /[\\/]_npx[\\/]/i.test(candidate) || /[\\/]npm-cache[\\/]/i.test(candidate);
  const cliPath = cliCandidates.find((p) => fs.existsSync(p) && !isEphemeralNpxPath(p)) || '';

  if (platform === 'win32') {
    const appData = process.env.APPDATA || path.join(homeDir(), 'AppData', 'Roaming');
    const npxCandidates = [
      path.join(nodeDir, 'npx.cmd'),
      path.join(appData, 'npm', 'npx.cmd'),
      'npx.cmd',
    ];
    const npx = npxCandidates.find((p) => p === 'npx.cmd' || fs.existsSync(p)) || 'npx.cmd';
    if (cliPath) {
      return { file: process.execPath, args: [cliPath, '--no-open'] };
    }
    return { file: 'cmd.exe', args: ['/c', npx, '-y', 'monomory', '--no-open'] };
  }

  const npxCandidates =
    platform === 'darwin'
      ? ['/opt/homebrew/bin/npx', '/usr/local/bin/npx', '/usr/bin/npx']
      : ['/usr/bin/npx', '/usr/local/bin/npx', path.join(nodeDir, 'npx')];
  const npx = npxCandidates.find((p) => fs.existsSync(p));
  if (cliPath) {
    return { file: process.execPath, args: [cliPath, '--no-open'] };
  }
  if (npx) {
    return { file: npx, args: ['-y', 'monomory', '--no-open'] };
  }
  return { file: 'npx', args: ['-y', 'monomory', '--no-open'] };
}

function quoteWindowsArg(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function buildAutostartFile(): { filePath: string; content: string } | null {
  const platform = process.platform;
  const cmd = resolveAutostartCommand();

  if (platform === 'win32') {
    const appData = process.env.APPDATA || path.join(homeDir(), 'AppData', 'Roaming');
    const startupDir = path.join(
      appData,
      'Microsoft',
      'Windows',
      'Start Menu',
      'Programs',
      'Startup',
    );
    const filePath = path.join(startupDir, 'monomory-autostart.vbs');
    // VBS WScript.Shell.Run with window style 0 (hidden) — no console popup at login.
    const argList = [cmd.file, ...cmd.args].map(quoteWindowsArg).join(' ');
    const escaped = argList.replace(/"/g, '""');
    const content = `' monomory — démarrage automatique silencieux au login (généré par monomory)\r\nSet sh = CreateObject("WScript.Shell")\r\nsh.Run "${escaped}", 0, False\r\n`;
    return { filePath, content };
  }

  if (platform === 'darwin') {
    const dir = path.join(homeDir(), 'Library', 'LaunchAgents');
    const filePath = path.join(dir, 'dev.monority.autostart.plist');
    const programArgs = [cmd.file, ...cmd.args]
      .map((a) => `    <string>${escapeXml(a)}</string>`)
      .join('\n');
    const content = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>dev.monority.autostart</string>
  <key>ProgramArguments</key>
  <array>
${programArgs}
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>StandardOutPath</key>
  <string>${escapeXml(path.join(homeDir(), '.monority', 'autostart.log'))}</string>
  <key>StandardErrorPath</key>
  <string>${escapeXml(path.join(homeDir(), '.monority', 'autostart.err.log'))}</string>
</dict>
</plist>
`;
    return { filePath, content };
  }

  const xdg = process.env.XDG_CONFIG_HOME || path.join(homeDir(), '.config');
  const filePath = path.join(xdg, 'autostart', 'monomory.desktop');
  const execLine = [cmd.file, ...cmd.args]
    .map((a) => (/\s/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a))
    .join(' ');
  const content = `[Desktop Entry]
Type=Application
Name=Monority Memory
Comment=Monority local project memory (MCP server)
Exec=${execLine}
Terminal=false
X-GNOME-Autostart-enabled=true
`;
  return { filePath, content };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function getAutostartStatus(): AutostartStatus {
  const plan = buildAutostartFile();
  if (!plan) {
    return { supported: false, installed: false, path: null, platform: process.platform };
  }
  return {
    supported: true,
    installed: fs.existsSync(plan.filePath),
    path: plan.filePath,
    platform: process.platform,
  };
}

export function installAutostart(): {
  ok: boolean;
  alreadyInstalled: boolean;
  path: string | null;
  message: string;
} {
  const plan = buildAutostartFile();
  if (!plan) {
    return {
      ok: false,
      alreadyInstalled: false,
      path: null,
      message: `Démarrage automatique non pris en charge sur ${process.platform}.`,
    };
  }
  try {
    const exists = fs.existsSync(plan.filePath);
    const same = exists && fs.readFileSync(plan.filePath, 'utf8') === plan.content;
    if (same) {
      return {
        ok: true,
        alreadyInstalled: true,
        path: plan.filePath,
        message: `Démarrage automatique déjà en place (${plan.filePath}).`,
      };
    }
    fs.mkdirSync(path.dirname(plan.filePath), { recursive: true });
    fs.writeFileSync(plan.filePath, plan.content, 'utf8');
    return {
      ok: true,
      alreadyInstalled: false,
      path: plan.filePath,
      message: `Démarrage automatique activé au login (${plan.filePath}).`,
    };
  } catch (err) {
    return {
      ok: false,
      alreadyInstalled: false,
      path: plan.filePath,
      message: `Impossible d'écrire le démarrage automatique : ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export function removeAutostart(): { ok: boolean; path: string | null; message: string } {
  const plan = buildAutostartFile();
  if (!plan) {
    return { ok: false, path: null, message: `Non pris en charge sur ${process.platform}.` };
  }
  try {
    if (!fs.existsSync(plan.filePath)) {
      return { ok: true, path: plan.filePath, message: 'Aucun démarrage automatique à supprimer.' };
    }
    fs.rmSync(plan.filePath, { force: true });
    return { ok: true, path: plan.filePath, message: `Démarrage automatique désactivé (${plan.filePath}).` };
  } catch (err) {
    return {
      ok: false,
      path: plan.filePath,
      message: `Impossible de supprimer le démarrage automatique : ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
