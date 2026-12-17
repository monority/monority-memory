import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Plug,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Stethoscope,
  Terminal,
} from 'lucide-react';
import { Button } from '@monority/ui/button';
import { Callout } from '@monority/ui/callout';
import { Card } from '@monority/ui/card';
import { Code } from '@monority/ui/code';
import { Divider } from '@monority/ui/divider';
import { PreCode } from '@monority/ui/pre-code';
import { Text } from '@monority/ui/text';
import { Title } from '@monority/ui/title';

interface AiClientDetection {
  id: string;
  name: string;
  description: string;
  configPathDisplay: string;
  status: 'connected' | 'needs_update' | 'detected' | 'not_installed';
  installed: boolean;
  hasBackup: boolean;
  backupUpdatedAt: string | null;
}

interface DoctorCheck {
  id: string;
  label: string;
  status: 'ok' | 'warn' | 'error' | 'fixed';
  detail: string;
  actionHint?: string;
}

interface AiAutoConnectPanelProps {
  compact?: boolean;
  showDoctor?: boolean;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

const STATUS_LABELS: Record<AiClientDetection['status'], string> = {
  connected: 'Connecté',
  needs_update: 'Mise à jour recommandée',
  detected: 'Détecté sur ce poste',
  not_installed: 'Non détecté',
};

const QUICK_CLI_COMMANDS = `# 1. Connecter automatiquement vos outils IA locaux (sauvegarde .bak incluse)
npx monomory setup

# 2. Générer un kit Docker clé en main (jeton secret, pont, docker-compose)
npx monomory docker-init

# 3. Diagnostiquer et réparer l'environnement (Windows / macOS / Linux)
npx monomory doctor --fix`;

export const AiAutoConnectPanel = React.memo(function AiAutoConnectPanel({
  compact = false,
  showDoctor = true,
  onNotify,
}: AiAutoConnectPanelProps) {
  const [loading, setLoading] = useState(true);
  const [canAutoConfigure, setCanAutoConfigure] = useState(false);
  const [platform, setPlatform] = useState<string>('');
  const [clients, setClients] = useState<AiClientDetection[]>([]);
  const [doctorChecks, setDoctorChecks] = useState<DoctorCheck[]>([]);
  const [busyClientId, setBusyClientId] = useState<string | null>(null);
  const [copiedCli, setCopiedCli] = useState(false);

  const loadEnvironment = useCallback(async () => {
    setLoading(true);
    try {
      const [clientsRes, doctorRes] = await Promise.all([
        fetch('/api/local/ai-clients'),
        showDoctor ? fetch('/api/local/doctor') : Promise.resolve(null),
      ]);

      if (clientsRes.ok) {
        const data = (await clientsRes.json()) as {
          can_auto_configure?: boolean;
          platform?: string;
          clients?: AiClientDetection[];
        };
        setCanAutoConfigure(Boolean(data.can_auto_configure));
        setPlatform(data.platform || '');
        const list = Array.isArray(data.clients) ? data.clients : [];
        // Sort detected & connected clients first for quick scanning
        const rank: Record<AiClientDetection['status'], number> = {
          needs_update: 0,
          detected: 1,
          connected: 2,
          not_installed: 3,
        };
        setClients([...list].sort((a, b) => rank[a.status] - rank[b.status]));
      } else {
        setCanAutoConfigure(false);
        setClients([]);
      }

      if (doctorRes && doctorRes.ok) {
        const docData = (await doctorRes.json()) as { checks?: DoctorCheck[] };
        setDoctorChecks(Array.isArray(docData.checks) ? docData.checks : []);
      } else {
        setDoctorChecks([]);
      }
    } catch {
      setCanAutoConfigure(false);
      setClients([]);
      setDoctorChecks([]);
    } finally {
      setLoading(false);
    }
  }, [showDoctor]);

  useEffect(() => {
    void loadEnvironment();
  }, [loadEnvironment]);

  const handleConnect = async (clientId: string) => {
    setBusyClientId(clientId);
    try {
      const res = await fetch('/api/local/ai-clients/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ client_id: clientId }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        client?: AiClientDetection;
        message?: string;
        error?: { message?: string };
      };
      if (!res.ok || !data.ok) {
        onNotify(data.error?.message || data.message || 'Échec de la configuration.', 'error');
        return;
      }
      if (data.client) {
        setClients((prev) => prev.map((c) => (c.id === clientId ? data.client! : c)));
      }
      onNotify(data.message || 'Outil IA connecté avec succès.');
      if (showDoctor) {
        void loadEnvironment();
      }
    } catch {
      onNotify('Serveur local non joignable.', 'error');
    } finally {
      setBusyClientId(null);
    }
  };

  const handleRestore = async (clientId: string) => {
    setBusyClientId(clientId);
    try {
      const res = await fetch('/api/local/ai-clients/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ client_id: clientId }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        client?: AiClientDetection;
        message?: string;
        error?: { message?: string };
      };
      if (!res.ok || !data.ok) {
        onNotify(data.error?.message || data.message || 'Impossible de restaurer.', 'error');
        return;
      }
      if (data.client) {
        setClients((prev) => prev.map((c) => (c.id === clientId ? data.client! : c)));
      }
      onNotify(data.message || 'Sauvegarde restaurée.');
      if (showDoctor) {
        void loadEnvironment();
      }
    } catch {
      onNotify('Serveur local non joignable.', 'error');
    } finally {
      setBusyClientId(null);
    }
  };

  const handleCopyCli = async () => {
    try {
      await navigator.clipboard.writeText(QUICK_CLI_COMMANDS);
      setCopiedCli(true);
      window.setTimeout(() => setCopiedCli(false), 1800);
      onNotify('Commandes CLI copiées.');
    } catch {
      onNotify('Impossible de copier dans le presse-papiers.', 'error');
    }
  };

  const visibleClients = compact
    ? clients.filter((c) => c.installed || c.status === 'connected').length > 0
      ? clients.slice(0, 6)
      : clients.slice(0, 4)
    : clients;

  return (
    <div className="space-y-5">
      <Card padding="md" className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Plug className="h-4 w-4 text-[var(--mr-accent-text)]" />
              <Title as="h2" size="sm">
                Connexion 1 clic aux outils IA locaux
              </Title>
            </div>
            <Text as="p" size="xs" tone="muted" className="leading-relaxed">
              Détection automatique multi-OS (Windows, macOS, Linux) · sauvegarde{' '}
              <Code size="xs">.monomory.bak</Code> créée avant chaque écriture sans écraser vos
              autres serveurs MCP.
            </Text>
          </div>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => void loadEnvironment()}
            disabled={loading}
            iconLeading={<RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />}
          >
            Actualiser
          </Button>
        </div>

        {loading ? (
          <div className="space-y-2.5 py-2" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-12 rounded-md border border-[var(--mr-border-subtle)] bg-[var(--mr-bg-sunken)] opacity-60"
              />
            ))}
          </div>
        ) : !canAutoConfigure ? (
          <div className="space-y-3">
            <Callout
              tone="neutral"
              size="sm"
              variant="sunken"
              icon={<Terminal className="h-4 w-4" />}
              description={
                <>
                  <strong>Mode aperçu navigateur</strong> — lancez <Code size="xs">npx monomory</Code>{' '}
                  sur votre machine pour activer la détection et l’écriture 1 clic, ou exécutez
                  directement ces commandes dans votre terminal :
                </>
              }
              action={
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => void handleCopyCli()}
                  iconLeading={
                    copiedCli ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />
                  }
                >
                  Copier
                </Button>
              }
            />
            <PreCode size="sm" language="bash">
              {QUICK_CLI_COMMANDS}
            </PreCode>
          </div>
        ) : (
          <div className="divide-y divide-[var(--mr-border-subtle)] border-t border-[var(--mr-border-subtle)]">
            {visibleClients.map((client) => {
              const isBusy = busyClientId === client.id;
              return (
                <div
                  key={client.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <Text.Strong size="sm">{client.name}</Text.Strong>
                      <span className="text-[var(--mr-text-tertiary)]" aria-hidden="true">
                        ·
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-medium ${
                          client.status === 'connected'
                            ? 'text-[var(--mr-success-text)]'
                            : client.status === 'needs_update'
                              ? 'text-[var(--mr-warning-text)]'
                              : 'text-[var(--mr-text-secondary)]'
                        }`}
                      >
                        {client.status === 'connected' ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : client.status === 'needs_update' ? (
                          <AlertTriangle className="h-3.5 w-3.5" />
                        ) : null}
                        {STATUS_LABELS[client.status]}
                      </span>
                    </div>
                    <Text as="p" size="xs" tone="muted" className="truncate font-mono">
                      {client.configPathDisplay}
                    </Text>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {client.hasBackup && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={isBusy}
                        onClick={() => void handleRestore(client.id)}
                        iconLeading={<RotateCcw className="h-3.5 w-3.5" />}
                      >
                        Restaurer .bak
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant={
                        client.status === 'connected'
                          ? 'outline'
                          : client.installed
                            ? 'primary'
                            : 'outline'
                      }
                      disabled={isBusy}
                      onClick={() => void handleConnect(client.id)}
                      iconLeading={
                        client.status === 'connected' ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <ShieldCheck className="h-3.5 w-3.5" />
                        )
                      }
                    >
                      {isBusy
                        ? 'En cours…'
                        : client.status === 'connected'
                          ? 'Reconnecter'
                          : client.status === 'needs_update'
                            ? 'Mettre à jour'
                            : client.installed
                              ? 'Connecter'
                              : 'Créer la config'}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {canAutoConfigure && platform && (
          <Text as="p" size="xs" tone="muted">
            Environnement local détecté : <Code size="xs">{platform}</Code> · Redémarrez votre
            outil IA après connexion pour charger les 4 outils MCP.
          </Text>
        )}
      </Card>

      {showDoctor && doctorChecks.length > 0 && (
        <Card padding="md" className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Stethoscope className="h-4 w-4 text-[var(--mr-accent-text)]" />
              <Title as="h3" size="sm">
                Diagnostic de santé local
              </Title>
            </div>
            <Text size="xs" tone="muted" className="font-mono">
              npx monomory doctor --fix
            </Text>
          </div>
          <Divider />
          <div className="divide-y divide-[var(--mr-border-subtle)]">
            {doctorChecks.map((check) => (
              <div key={check.id} className="space-y-0.5 py-2.5 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span
                    className={`text-xs font-medium ${
                      check.status === 'ok' || check.status === 'fixed'
                        ? 'text-[var(--mr-success-text)]'
                        : check.status === 'warn'
                          ? 'text-[var(--mr-warning-text)]'
                          : 'text-[var(--mr-danger-text)]'
                    }`}
                  >
                    {check.status === 'ok'
                      ? 'OK'
                      : check.status === 'fixed'
                        ? 'Corrigé'
                        : check.status === 'warn'
                          ? 'Alerte'
                          : 'Erreur'}
                  </span>
                  <span className="text-[var(--mr-text-tertiary)]" aria-hidden="true">
                    ·
                  </span>
                  <Text.Strong size="sm">{check.label}</Text.Strong>
                </div>
                <Text as="p" size="xs" tone="muted">
                  {check.detail}
                </Text>
                {check.actionHint && (
                  <Text as="p" size="xs" tone="muted" className="font-mono">
                    {check.actionHint}
                  </Text>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
});
