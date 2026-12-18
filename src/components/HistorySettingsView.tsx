import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileDown,
  History,
  Moon,
  RotateCcw,
  Sparkles,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { Button } from '@monority/ui/button';
import { Callout } from '@monority/ui/callout';
import { Card } from '@monority/ui/card';
import { EmptyState } from '@monority/ui/empty-state';
import { SegmentedControl } from '@monority/ui/segmented-control';
import { Text } from '@monority/ui/text';
import { Title } from '@monority/ui/title';
import {
  exportProjectMarkdown,
  exportWorkspaceJson,
  importWorkspaceJson,
} from '../domain/store';
import type { MemoryDatabase, Project } from '../domain/types';
import type { CloudSession } from '../services/syncClient';
import { CloudSyncPanel } from './CloudSyncPanel';
import { PWAInstallButton } from './PWAInstallButton';
import { formatEventSummary } from './ResumeView';
import { formatDateTime } from './StatusText';
import { Input } from '@monority/ui/input';

// ---------------------------------------------------------------------------
// Project History View (Append-Only Event Timeline)
// ---------------------------------------------------------------------------
export function HistoryView({
  db,
  project,
}: {
  db: MemoryDatabase;
  project: Project;
}) {
  const projectEvents = db.events.filter((e) => e.project_id === project.id);

  return (
    <div className="space-y-4">
      <Text size="xs" tone="muted">
        Journal chronologique immuable · {projectEvents.length} événement
        {projectEvents.length > 1 ? 's' : ''} enregistré{projectEvents.length > 1 ? 's' : ''}
      </Text>

      {projectEvents.length === 0 ? (
        <EmptyState
          variant="card"
          title="Aucun événement enregistré pour ce projet"
          description="Toutes les créations, validations, révisions et publications apparaîtront ici dans l’ordre chronologique."
        />
      ) : (
        <Card padding="none">
          <ol className="divide-y divide-[var(--mr-border-subtle)]">
            {projectEvents.map((ev) => (
              <li key={ev.id} className="flex flex-wrap items-baseline justify-between gap-4 px-5 py-3.5">
                <div className="flex items-center gap-2.5">
                  <History className="h-3.5 w-3.5 shrink-0 text-[var(--mr-text-tertiary)]" />
                  <Text size="sm">
                    {formatEventSummary(ev.type, ev.payload_json)}
                  </Text>
                </div>
                <span className="font-mono text-xs tabular-nums text-[var(--mr-text-secondary)]">
                  {formatDateTime(ev.occurred_at)}
                </span>
              </li>
            ))}
          </ol>
        </Card>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Workspace Settings, Export / Re-import, Theme & Reset
// ---------------------------------------------------------------------------
export function SettingsView({
  db,
  theme,
  aiEnabled,
  isOnline,
  hasPendingCloudSync,
  onSyncSettled,
  cloudSession,
  onCloudSessionChange,
  onToggleTheme,
  onToggleAiEnabled,
  onReplaceDatabase,
  onResetDemo,
  onStartEmpty,
  onReopenOnboarding,
  onNotify,
}: {
  db: MemoryDatabase;
  theme: 'light' | 'oled';
  aiEnabled: boolean;
  isOnline: boolean;
  hasPendingCloudSync: boolean;
  onSyncSettled: () => void;
  cloudSession: CloudSession | null;
  onCloudSessionChange: (next: CloudSession | null) => void;
  onToggleTheme: (next: 'light' | 'oled') => void;
  onToggleAiEnabled: (enabled: boolean) => void;
  onReplaceDatabase: (next: MemoryDatabase) => void;
  onResetDemo: () => void;
  onStartEmpty: () => void;
  onReopenOnboarding?: () => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}) {
  const [confirmAction, setConfirmAction] = useState<'reset' | 'empty' | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const downloadFile = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportJson = () => {
    const payload = exportWorkspaceJson(db);
    const stamp = new Date().toISOString().slice(0, 10);
    downloadFile(
      `monomory-export-${stamp}.json`,
      JSON.stringify(payload, null, 2),
      'application/json',
    );
    onNotify('Export JSON complet (v1) téléchargé.');
  };

  const handleExportProjectMd = (project: Project) => {
    const md = exportProjectMarkdown(db, project.id);
    const slug = project.name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    downloadFile(`${slug || 'projet'}.md`, md, 'text/markdown;charset=utf-8');
    onNotify(`Export Markdown de « ${project.name} » téléchargé.`);
  };

  const handleImportJsonFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const res = importWorkspaceJson(text);
      if (!res.ok) {
        onNotify(res.error.message, 'error');
        return;
      }
      onReplaceDatabase(res.data);
      onNotify(`Sauvegarde restaurée : ${res.data.projects.length} projet(s) chargé(s).`);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-8">
      <div>
        <Title as="h1" size="lg">
          Paramètres & portabilité
        </Title>
        <Text as="p" size="sm" tone="muted" className="mt-1">
          Toutes vos données restent stockées localement sur cet appareil, sans compte obligatoire ni envoi réseau.
        </Text>
      </div>

      {/* Appearance (Strict Light & Dark Only) */}
      <Card padding="md" className="space-y-4">
        <div>
          <Title as="h2" size="sm">
            Apparence
          </Title>
          <Text as="p" size="xs" tone="muted" className="mt-1">
            Choisissez le thème d’affichage de votre espace local (clair ou noir uniquement).
          </Text>
        </div>
        <SegmentedControl
          size="sm"
          value={theme}
          onChange={(v) => onToggleTheme(v as 'light' | 'oled')}
          options={[
            {
              value: 'light',
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <Sun className="h-3.5 w-3.5" />
                  Clair
                </span>
              ),
            },
            {
              value: 'oled',
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <Moon className="h-3.5 w-3.5" />
                  Noir
                </span>
              ),
            },
          ]}
        />
      </Card>

      {/* AI Assistance Mode */}
      <Card padding="md" className="space-y-4">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[var(--mr-accent-text)]" />
            <Title as="h2" size="sm">
              Intelligence & capture assistée
            </Title>
          </div>
          <Text as="p" size="xs" tone="muted" className="mt-1 leading-relaxed">
            Lorsque l’assistance est activée, vous pouvez analyser une source ou demander une synthèse de reprise. Aucun contenu n’est envoyé sans action explicite de votre part, les appels s’exécutent sans rétention côté serveur et toute proposition requiert votre validation humaine.
          </Text>
        </div>
        <SegmentedControl
          size="sm"
          value={aiEnabled ? 'enabled' : 'disabled'}
          onChange={(v) => onToggleAiEnabled(v === 'enabled')}
          options={[
            { value: 'enabled', label: 'Activée (à la demande)' },
            { value: 'disabled', label: 'Désactivée (100 % hors ligne)' },
          ]}
        />
      </Card>

      {/* Guided Onboarding Re-launch */}
      {onReopenOnboarding && (
        <Card padding="md" className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <Title as="h2" size="sm">
              Parcours guidé de démarrage
            </Title>
            <Text as="p" size="xs" tone="muted">
              Relancez l’assistant en 3 étapes (projet, scan Markdown 0 token, connexion 1 clic aux
              outils IA).
            </Text>
          </div>
          <Button type="button" size="sm" variant="outline" onClick={onReopenOnboarding}>
            Relancer le guide
          </Button>
        </Card>
      )}

      {/* Installable PWA & Offline Support */}
      <PWAInstallButton
        variant="settings"
        onInstalled={() => onNotify('monomory est installée sur cet appareil.')}
      />

      {/* Cloud Sync (Neon PostgreSQL) */}
      <CloudSyncPanel
        db={db}
        session={cloudSession}
        isOnline={isOnline}
        hasPendingCloudSync={hasPendingCloudSync}
        onSyncSettled={onSyncSettled}
        onSessionChange={onCloudSessionChange}
        onReplaceDatabase={onReplaceDatabase}
        onNotify={onNotify}
      />

      {/* Export & Re-import */}
      <Card padding="md" className="space-y-5">
        <div>
          <Title as="h2" size="sm">
            Export & restauration (format ouvert v1)
          </Title>
          <Text as="p" size="xs" tone="muted" className="mt-1">
            Exportez l’intégralité de votre mémoire (projets, décisions, révisions, sources, documents, instantanés) en JSON ré-importable sans perte, ou exportez un projet lisible en Markdown.
          </Text>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            size="sm"
            variant="primary"
            onClick={handleExportJson}
            iconLeading={<Download className="h-3.5 w-3.5" />}
          >
            Exporter tout l’espace (JSON v1)
          </Button>

          <Input
            ref={restoreInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportJsonFile}
            className="hidden"
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => restoreInputRef.current?.click()}
            iconLeading={<Upload className="h-3.5 w-3.5" />}
          >
            Restaurer depuis un export JSON
          </Button>
        </div>

        {db.projects.filter((p) => !p.deleted_at).length > 0 && (
          <div className="pt-4 border-t border-[var(--mr-border-subtle)]">
            <Text size="xs" tone="muted" className="font-medium">
              Export Markdown par projet
            </Text>
            <Card padding="none" variant="sunken" className="mt-2.5">
              <ul className="divide-y divide-[var(--mr-border-subtle)]">
                {db.projects
                  .filter((p) => !p.deleted_at)
                  .map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                      <Text size="sm">{p.name}</Text>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => handleExportProjectMd(p)}
                        iconLeading={<FileDown className="h-3.5 w-3.5" />}
                      >
                        Télécharger .md
                      </Button>
                    </li>
                  ))}
              </ul>
            </Card>
          </div>
        )}
      </Card>

      {/* Local Data Maintenance */}
      <Card padding="md" className="space-y-4">
        <div>
          <Title as="h2" size="sm">
            Gestion de la base locale
          </Title>
          <Text as="p" size="xs" tone="muted" className="mt-1">
            Actuellement stockés : {db.projects.length} projet(s), {db.decisions.length} décision(s),{' '}
            {db.knowledge_items.length} connaissance(s), {db.sources.length} source(s).
          </Text>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setConfirmAction('reset')}
            iconLeading={<RotateCcw className="h-3.5 w-3.5" />}
          >
            Réinitialiser les projets d’exemple
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            tone="danger"
            onClick={() => setConfirmAction('empty')}
            iconLeading={<Trash2 className="h-3.5 w-3.5" />}
          >
            Démarrer un espace vierge
          </Button>
        </div>

        {confirmAction && (
          <Callout
            tone="warning"
            size="sm"
            icon={<AlertTriangle className="h-4 w-4" />}
            description={
              confirmAction === 'reset'
                ? 'Remplacer vos données locales par les deux projets d’exemple ?'
                : 'Effacer toutes les données locales pour démarrer un espace entièrement vide ?'
            }
            action={
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setConfirmAction(null)}
                >
                  Annuler
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="danger"
                  onClick={() => {
                    if (confirmAction === 'reset') onResetDemo();
                    else onStartEmpty();
                    setConfirmAction(null);
                  }}
                >
                  Confirmer
                </Button>
              </div>
            }
          />
        )}
      </Card>
    </div>
  );
}
