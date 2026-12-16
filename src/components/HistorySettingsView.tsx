import React, { useState } from 'react';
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
      <div className="text-xs text-zinc-500 dark:text-zinc-400">
        Journal chronologique immuable · {projectEvents.length} événement
        {projectEvents.length > 1 ? 's' : ''} enregistré{projectEvents.length > 1 ? 's' : ''}
      </div>

      {projectEvents.length === 0 ? (
        <div className="rounded-lg border border-zinc-200 bg-white px-6 py-10 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900">
          Aucun événement enregistré pour ce projet.
        </div>
      ) : (
        <ol className="divide-y divide-zinc-200 rounded-lg border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
          {projectEvents.map((ev) => (
            <li key={ev.id} className="flex flex-wrap items-baseline justify-between gap-4 px-5 py-3.5">
              <div className="flex items-center gap-2.5">
                <History className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                <span className="text-sm text-zinc-900 dark:text-zinc-100">
                  {formatEventSummary(ev.type, ev.payload_json)}
                </span>
              </div>
              <span className="font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                {formatDateTime(ev.occurred_at)}
              </span>
            </li>
          ))}
        </ol>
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
  onNotify,
}: {
  db: MemoryDatabase;
  theme: 'light' | 'dark';
  aiEnabled: boolean;
  isOnline: boolean;
  hasPendingCloudSync: boolean;
  onSyncSettled: () => void;
  cloudSession: CloudSession | null;
  onCloudSessionChange: (next: CloudSession | null) => void;
  onToggleTheme: (next: 'light' | 'dark') => void;
  onToggleAiEnabled: (enabled: boolean) => void;
  onReplaceDatabase: (next: MemoryDatabase) => void;
  onResetDemo: () => void;
  onStartEmpty: () => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}) {
  const [confirmAction, setConfirmAction] = useState<'reset' | 'empty' | null>(null);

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
      `monority-memory-export-${stamp}.json`,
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
        <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
          Paramètres & portabilité
        </h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Toutes vos données restent stockées localement sur cet appareil, sans compte obligatoire ni envoi réseau.
        </p>
      </div>

      {/* Appearance */}
      <section className="rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
          Apparence
        </h2>
        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
          Choisissez le thème d’affichage de votre espace local.
        </p>
        <div className="mt-4 inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-zinc-50 p-1 dark:border-zinc-800 dark:bg-zinc-950">
          <button
            type="button"
            onClick={() => onToggleTheme('light')}
            className={`inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-medium transition-colors ${
              theme === 'light'
                ? 'bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400'
            }`}
          >
            <Sun className="h-3.5 w-3.5" />
            Clair
          </button>
          <button
            type="button"
            onClick={() => onToggleTheme('dark')}
            className={`inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-medium transition-colors ${
              theme === 'dark'
                ? 'bg-zinc-900 text-zinc-50 shadow-xs dark:bg-zinc-800'
                : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400'
            }`}
          >
            <Moon className="h-3.5 w-3.5" />
            Sombre
          </button>
        </div>
      </section>

      {/* AI Assistance Mode (Strict Opt-In / Full Offline Fallback) */}
      <section className="rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
            Intelligence & capture assistée
          </h2>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
          Lorsque l’assistance est activée, vous pouvez analyser une source ou demander une synthèse de reprise. Aucun contenu n’est envoyé sans action explicite de votre part, les appels s’exécutent sans rétention côté serveur et toute proposition requiert votre validation humaine.
        </p>
        <div className="mt-4 inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-zinc-50 p-1 dark:border-zinc-800 dark:bg-zinc-950">
          <button
            type="button"
            onClick={() => onToggleAiEnabled(true)}
            className={`rounded-sm px-3 py-1.5 text-xs font-medium transition-colors ${
              aiEnabled
                ? 'bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400'
            }`}
          >
            Activée (à la demande)
          </button>
          <button
            type="button"
            onClick={() => onToggleAiEnabled(false)}
            className={`rounded-sm px-3 py-1.5 text-xs font-medium transition-colors ${
              !aiEnabled
                ? 'bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400'
            }`}
          >
            Désactivée (100 % hors ligne)
          </button>
        </div>
      </section>

      {/* Installable PWA & Offline Support */}
      <PWAInstallButton
        variant="settings"
        onInstalled={() => onNotify('Monority Project Memory est installée sur cet appareil.')}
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
      <section className="space-y-5 rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
        <div>
          <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
            Export & restauration (format ouvert v1)
          </h2>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Exportez l’intégralité de votre mémoire (projets, décisions, révisions, sources, documents, snapshots) en JSON ré-importable sans perte, ou exportez un projet lisible en Markdown.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-2 rounded-md bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700"
          >
            <Download className="h-3.5 w-3.5" />
            Exporter tout l’espace (JSON v1)
          </button>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700">
            <Upload className="h-3.5 w-3.5" />
            Restaurer depuis un export JSON
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleImportJsonFile}
              className="hidden"
            />
          </label>
        </div>

        {db.projects.filter((p) => !p.deleted_at).length > 0 && (
          <div className="border-t border-zinc-100 pt-4 dark:border-zinc-800">
            <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Export Markdown par projet
            </div>
            <ul className="mt-2.5 divide-y divide-zinc-100 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
              {db.projects
                .filter((p) => !p.deleted_at)
                .map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                    <span className="text-sm text-zinc-800 dark:text-zinc-200">{p.name}</span>
                    <button
                      type="button"
                      onClick={() => handleExportProjectMd(p)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
                    >
                      <FileDown className="h-3.5 w-3.5" />
                      Télécharger .md
                    </button>
                  </li>
                ))}
            </ul>
          </div>
        )}
      </section>

      {/* Local Data Maintenance */}
      <section className="rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
          Gestion de la base locale
        </h2>
        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
          Actuellement stockés : {db.projects.length} projet(s), {db.decisions.length} décision(s),{' '}
          {db.knowledge_items.length} connaissance(s), {db.sources.length} source(s).
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setConfirmAction('reset')}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Réinitialiser les projets d’exemple
          </button>
          <button
            type="button"
            onClick={() => setConfirmAction('empty')}
            className="inline-flex items-center gap-1.5 rounded-md border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-400 dark:hover:bg-rose-950/30"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Démarrer un espace vierge
          </button>
        </div>

        {confirmAction && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-300 bg-amber-50/50 px-4 py-3 dark:border-amber-800 dark:bg-amber-950/20">
            <div className="flex items-center gap-2 text-xs text-zinc-800 dark:text-zinc-200">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                {confirmAction === 'reset'
                  ? 'Remplacer vos données locales par les deux projets d’exemple ?'
                  : 'Effacer toutes les données locales pour démarrer un espace entièrement vide ?'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="rounded-md px-2.5 py-1 text-xs text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => {
                  if (confirmAction === 'reset') onResetDemo();
                  else onStartEmpty();
                  setConfirmAction(null);
                }}
                className="rounded-md bg-rose-600 px-3 py-1 text-xs font-medium text-white hover:bg-rose-700"
              >
                Confirmer
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
