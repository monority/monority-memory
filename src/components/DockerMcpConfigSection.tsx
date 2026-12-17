import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Container,
  Copy,
  Globe,
  RefreshCw,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { buildDockerMcpSnippets } from '../domain/lowTokenPipeline';
import type { Project } from '../domain/types';

type DockerClientMode = 'stdio' | 'http';

interface DockerMcpConfigSectionProps {
  project: Project | null;
  copiedKey: string | null;
  onCopy: (key: string, text: string) => void;
}

export const DockerMcpConfigSection = React.memo(function DockerMcpConfigSection({
  project,
  copiedKey,
  onCopy,
}: DockerMcpConfigSectionProps) {
  const [clientMode, setClientMode] = useState<DockerClientMode>('stdio');
  const [portInput, setPortInput] = useState<string>('3300');
  const [bridgeStatus, setBridgeStatus] = useState<'loading' | 'ready' | 'needs-token' | 'offline'>(
    'loading',
  );

  const checkHealth = useCallback(async () => {
    setBridgeStatus('loading');
    try {
      const res = await fetch('/api/health');
      if (!res.ok) {
        setBridgeStatus('offline');
        return;
      }
      const data = (await res.json()) as { docker_mcp_ready?: boolean };
      setBridgeStatus(data.docker_mcp_ready ? 'ready' : 'needs-token');
    } catch {
      setBridgeStatus('offline');
    }
  }, []);

  useEffect(() => {
    void checkHealth();
  }, [checkHealth]);

  const parsedPort = useMemo(() => {
    const n = Number(portInput);
    return Number.isInteger(n) && n > 0 && n < 65536 ? n : 3300;
  }, [portInput]);

  const dockerSnippets = useMemo(
    () => buildDockerMcpSnippets(project, parsedPort),
    [project, parsedPort],
  );

  return (
    <div className="space-y-5">
      {/* Status & Client Mode Selector */}
      <section className="rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Container className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                Pont Docker sécurisé (hôte Windows → conteneurs IA / CLI)
              </h2>
            </div>
            <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
              Un seul propriétaire SQLite WAL sur votre PC (<code className="font-mono">127.0.0.1</code>) : vos conteneurs appellent{' '}
              <code className="font-mono text-zinc-900 dark:text-zinc-100">{dockerSnippets.mcpUrl}</code> avec jeton Bearer, sans jamais partager le fichier SQLite par volume.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <label className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400" htmlFor="docker-port-input">
              Port hôte
            </label>
            <input
              id="docker-port-input"
              type="number"
              min={1}
              max={65535}
              value={portInput}
              onChange={(e) => setPortInput(e.target.value)}
              className="w-22 rounded-md border border-zinc-300 bg-zinc-50 px-2.5 py-1 font-mono text-xs tabular-nums text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </div>
        </div>

        {/* Real Server Bridge Status (from /api/health, boolean only — never exposes secret) */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs dark:border-zinc-800 dark:bg-zinc-950">
          <div className="flex items-center gap-2">
            {bridgeStatus === 'ready' && (
              <>
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span className="text-zinc-800 dark:text-zinc-200">
                  <strong>Pont Docker actif</strong> — <code className="font-mono">MONORITY_MCP_TOKEN</code> configuré côté serveur, <code className="font-mono">host.docker.internal</code> autorisé sur <code className="font-mono">/api/mcp</code>.
                </span>
              </>
            )}
            {bridgeStatus === 'needs-token' && (
              <>
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span className="text-zinc-800 dark:text-zinc-200">
                  <strong>Jeton requis sur l’hôte</strong> — définissez <code className="font-mono">MONORITY_MCP_TOKEN</code> dans <code className="font-mono">.env</code> puis relancez <code className="font-mono">npm run app</code> pour débloquer <code className="font-mono">host.docker.internal</code>.
                </span>
              </>
            )}
            {bridgeStatus === 'loading' && (
              <span className="text-zinc-500">Vérification de l’état du pont serveur…</span>
            )}
            {bridgeStatus === 'offline' && (
              <span className="text-zinc-500">
                Serveur local non joignable (mode hors ligne ou aperçu statique).
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => void checkHealth()}
            className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${bridgeStatus === 'loading' ? 'animate-spin' : ''}`} />
            Vérifier
          </button>
        </div>

        {/* Transport Mode Switcher */}
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setClientMode('stdio')}
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
              clientMode === 'stdio'
                ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/50 dark:text-indigo-300'
                : 'border-zinc-200 bg-white text-zinc-600 hover:text-zinc-950 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            <Terminal className="h-3.5 w-3.5" />
            CLI stdio via proxy Node 18+ (Claude Code / Codex / OpenCode)
          </button>
          <button
            type="button"
            onClick={() => setClientMode('http')}
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
              clientMode === 'http'
                ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/50 dark:text-indigo-300'
                : 'border-zinc-200 bg-white text-zinc-600 hover:text-zinc-950 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            Client HTTP direct (curl / agent SDK)
          </button>
        </div>
      </section>

      {/* Step 1: Host .env */}
      <section className="rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <h3 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              1. Activer le jeton sur votre PC hôte (Windows)
            </h3>
          </div>
          <button
            type="button"
            onClick={() => onCopy('dockerHostEnv', dockerSnippets.hostEnv)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
          >
            {copiedKey === 'dockerHostEnv' ? (
              <Check className="h-3.5 w-3.5" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            Copier
          </button>
        </div>
        <pre className="mt-3 overflow-x-auto rounded-md border border-zinc-200 bg-zinc-50 p-3.5 font-mono text-xs text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
          {dockerSnippets.hostEnv}
        </pre>
      </section>

      {/* Step 2: Docker Compose / Container Setup */}
      <section className="rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Container className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <h3 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              2. Monter le proxy autonome (0 dépendance) & variables dans Docker
            </h3>
          </div>
          <button
            type="button"
            onClick={() => onCopy('dockerCompose', dockerSnippets.dockerCompose)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
          >
            {copiedKey === 'dockerCompose' ? (
              <Check className="h-3.5 w-3.5" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            Copier
          </button>
        </div>
        <pre className="mt-3 overflow-x-auto rounded-md border border-zinc-200 bg-zinc-50 p-3.5 font-mono text-xs text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
          {dockerSnippets.dockerCompose}
        </pre>
      </section>

      {/* Step 3: CLI Config or HTTP Direct */}
      {clientMode === 'stdio' ? (
        <section className="space-y-4 rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <h3 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                3. Config MCP dans le conteneur (Claude Code / Codex / OpenCode)
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onCopy('dockerStdioCli', dockerSnippets.stdioCliConfig)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
            >
              {copiedKey === 'dockerStdioCli' ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              Copier
            </button>
          </div>
          <pre className="overflow-x-auto rounded-md border border-zinc-200 bg-zinc-50 p-3.5 font-mono text-xs text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
            {dockerSnippets.stdioCliConfig}
          </pre>

          <div className="flex items-center justify-between gap-3 border-t border-zinc-200 pt-3 dark:border-zinc-800">
            <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Vérifier la connexion depuis le conteneur :
            </span>
            <button
              type="button"
              onClick={() => onCopy('dockerCheck', dockerSnippets.checkCommand)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
            >
              {copiedKey === 'dockerCheck' ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              Copier
            </button>
          </div>
          <pre className="overflow-x-auto rounded-md border border-zinc-200 bg-zinc-50 p-3 font-mono text-xs text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
            {dockerSnippets.checkCommand}
          </pre>
        </section>
      ) : (
        <section className="rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Globe className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <h3 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                3. Appel HTTP JSON-RPC direct depuis le conteneur
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onCopy('dockerHttpCurl', dockerSnippets.httpDirectCurl)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
            >
              {copiedKey === 'dockerHttpCurl' ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              Copier
            </button>
          </div>
          <pre className="mt-3 overflow-x-auto rounded-md border border-zinc-200 bg-zinc-50 p-3.5 font-mono text-xs text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
            {dockerSnippets.httpDirectCurl}
          </pre>
        </section>
      )}
    </div>
  );
});
