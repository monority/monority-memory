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
import { Button } from '@monority/ui/button';
import { Callout } from '@monority/ui/callout';
import { Card } from '@monority/ui/card';
import { Code } from '@monority/ui/code';
import { Divider } from '@monority/ui/divider';
import { Input } from '@monority/ui/input';
import { PreCode } from '@monority/ui/pre-code';
import { SegmentedControl } from '@monority/ui/segmented-control';
import { Text } from '@monority/ui/text';
import { Title } from '@monority/ui/title';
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
      <Card padding="md" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Container className="h-4 w-4 text-[var(--mr-accent-text)]" />
              <Title as="h2" size="sm">
                Pont Docker sécurisé (hôte Windows → conteneurs IA / CLI)
              </Title>
            </div>
            <Text as="p" size="xs" tone="muted" className="leading-relaxed">
              Un seul propriétaire SQLite WAL sur votre PC (<Code>127.0.0.1</Code>) : vos conteneurs appellent{' '}
              <Code>{dockerSnippets.mcpUrl}</Code> avec jeton Bearer, sans jamais partager le fichier SQLite par volume.
            </Text>
          </div>

          <div className="w-28">
            <Input
              id="docker-port-input"
              label="Port hôte"
              size="sm"
              type="number"
              min={1}
              max={65535}
              value={portInput}
              onChange={(e) => setPortInput(e.target.value)}
              inputClassName="font-mono tabular-nums"
            />
          </div>
        </div>

        {/* Real Server Bridge Status */}
        <Callout
          tone={
            bridgeStatus === 'ready'
              ? 'success'
              : bridgeStatus === 'needs-token'
                ? 'warning'
                : 'neutral'
          }
          size="sm"
          variant="sunken"
          icon={
            bridgeStatus === 'ready' ? (
              <CheckCircle2 className="h-4 w-4" />
            ) : bridgeStatus === 'needs-token' ? (
              <AlertTriangle className="h-4 w-4" />
            ) : undefined
          }
          description={
            bridgeStatus === 'ready' ? (
              <>
                <strong>Pont Docker actif</strong> — <Code>MONORITY_MCP_TOKEN</Code> configuré côté serveur, <Code>host.docker.internal</Code> autorisé sur <Code>/api/mcp</Code>.
              </>
            ) : bridgeStatus === 'needs-token' ? (
              <>
                <strong>Jeton requis sur l’hôte</strong> — définissez <Code>MONORITY_MCP_TOKEN</Code> dans <Code>.env</Code> puis relancez <Code>npm run app</Code> pour débloquer <Code>host.docker.internal</Code>.
              </>
            ) : bridgeStatus === 'loading' ? (
              'Vérification de l’état du pont serveur…'
            ) : (
              'Serveur local non joignable (mode hors ligne ou aperçu statique).'
            )
          }
          action={
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => void checkHealth()}
              iconLeading={
                <RefreshCw className={`h-3.5 w-3.5 ${bridgeStatus === 'loading' ? 'animate-spin' : ''}`} />
              }
            >
              Vérifier
            </Button>
          }
        />

        {/* Transport Mode Switcher */}
        <SegmentedControl
          size="sm"
          value={clientMode}
          onChange={(v) => setClientMode(v as DockerClientMode)}
          options={[
            {
              value: 'stdio',
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <Terminal className="h-3.5 w-3.5" />
                  CLI stdio via proxy Node 18+ (Claude Code / Codex / OpenCode)
                </span>
              ),
            },
            {
              value: 'http',
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <Globe className="h-3.5 w-3.5" />
                  Client HTTP direct (curl / agent SDK)
                </span>
              ),
            },
          ]}
        />
      </Card>

      {/* Express 1-Command Docker Kit Generator */}
      <Card padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <Title as="h3" size="sm">
              Option rapide : tout générer en 1 commande (Windows / macOS / Linux)
            </Title>
            <Text as="p" size="xs" tone="muted">
              Crée automatiquement un jeton secret cryptographique (<Code size="xs">0600</Code>), le
              pont autonome, <Code size="xs">docker-compose.yml</Code> et le réseau{' '}
              <Code size="xs">monomory_net</Code>.
            </Text>
          </div>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => onCopy('dockerInit', 'npx monomory docker-init && docker compose up -d')}
            iconLeading={
              copiedKey === 'dockerInit' ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )
            }
          >
            Copier
          </Button>
        </div>
        <PreCode size="sm" language="bash">
          {'npx monomory docker-init && docker compose up -d'}
        </PreCode>
      </Card>

      {/* Step 1: Host .env */}
      <Card padding="md" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[var(--mr-accent-text)]" />
            <Title as="h3" size="sm">
              1. Activer le jeton sur votre PC hôte (Windows)
            </Title>
          </div>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => onCopy('dockerHostEnv', dockerSnippets.hostEnv)}
            iconLeading={
              copiedKey === 'dockerHostEnv' ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )
            }
          >
            Copier
          </Button>
        </div>
        <PreCode size="sm" language="env">
          {dockerSnippets.hostEnv}
        </PreCode>
      </Card>

      {/* Step 2: Docker Compose / Container Setup */}
      <Card padding="md" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Container className="h-4 w-4 text-[var(--mr-accent-text)]" />
            <Title as="h3" size="sm">
              2. Monter le proxy autonome (0 dépendance) & variables dans Docker
            </Title>
          </div>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => onCopy('dockerCompose', dockerSnippets.dockerCompose)}
            iconLeading={
              copiedKey === 'dockerCompose' ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )
            }
          >
            Copier
          </Button>
        </div>
        <PreCode size="sm" language="yaml">
          {dockerSnippets.dockerCompose}
        </PreCode>
      </Card>

      {/* Step 3: CLI Config or HTTP Direct */}
      {clientMode === 'stdio' ? (
        <Card padding="md" className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-[var(--mr-accent-text)]" />
              <Title as="h3" size="sm">
                3. Configuration MCP dans le conteneur (Claude Code / Codex / OpenCode)
              </Title>
            </div>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => onCopy('dockerStdioCli', dockerSnippets.stdioCliConfig)}
              iconLeading={
                copiedKey === 'dockerStdioCli' ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )
              }
            >
              Copier
            </Button>
          </div>
          <PreCode size="sm" language="json">
            {dockerSnippets.stdioCliConfig}
          </PreCode>

          <Divider />

          <div className="flex items-center justify-between gap-3">
            <Text size="xs" tone="muted" className="font-medium">
              Vérifier la connexion depuis le conteneur :
            </Text>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => onCopy('dockerCheck', dockerSnippets.checkCommand)}
              iconLeading={
                copiedKey === 'dockerCheck' ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )
              }
            >
              Copier
            </Button>
          </div>
          <PreCode size="sm" language="bash">
            {dockerSnippets.checkCommand}
          </PreCode>
        </Card>
      ) : (
        <Card padding="md" className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Globe className="h-4 w-4 text-[var(--mr-accent-text)]" />
              <Title as="h3" size="sm">
                3. Appel HTTP JSON-RPC direct depuis le conteneur
              </Title>
            </div>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => onCopy('dockerHttpCurl', dockerSnippets.httpDirectCurl)}
              iconLeading={
                copiedKey === 'dockerHttpCurl' ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )
              }
            >
              Copier
            </Button>
          </div>
          <PreCode size="sm" language="bash">
            {dockerSnippets.httpDirectCurl}
          </PreCode>
        </Card>
      )}
    </div>
  );
});
