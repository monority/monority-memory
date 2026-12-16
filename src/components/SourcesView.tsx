import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Eye,
  FolderGit2,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  cmdImportSource,
  cmdPurgeSource,
  cmdToggleSourceProjectLink,
} from '../domain/store';
import type { MemoryDatabase, Project, Source, SourceKind } from '../domain/types';
import { SOURCE_KIND_LABELS } from '../domain/types';
import type { SourceInspectionTarget } from './StatusText';
import { formatBytes, formatDateTime } from './StatusText';

export function SourcesView({
  db,
  project,
  aiEnabled,
  analyzingSourceId,
  onAnalyzeSource,
  onDbChange,
  onInspectSource,
  onNotify,
}: {
  db: MemoryDatabase;
  project: Project;
  aiEnabled: boolean;
  analyzingSourceId: string | null;
  onAnalyzeSource: (source: Source, targetProjectId: string | null) => Promise<void>;
  onDbChange: (db: MemoryDatabase) => void;
  onInspectSource: (target: SourceInspectionTarget) => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}) {
  const [showImport, setShowImport] = useState(false);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<SourceKind>('text');
  const [content, setContent] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);

  const [purgeTarget, setPurgeTarget] = useState<Source | null>(null);
  const [purgeReason, setPurgeReason] = useState<'user_request' | 'secret_cleanup' | 'gdpr'>('user_request');

  const isArchived = project.status === 'Archived';
  const activeProjects = db.projects.filter((p) => !p.deleted_at);

  const linkedSources = db.project_sources
    .filter((ps) => ps.project_id === project.id && !ps.deleted_at)
    .map((ps) => db.sources.find((s) => s.id === ps.source_id && !s.deleted_at))
    .filter((s): s is Source => Boolean(s));

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setContent(text);
      setFileName(file.name);
      if (!title.trim()) setTitle(file.name.replace(/\.(md|txt|json)$/i, ''));
      setKind('file');
    };
    reader.readAsText(file);
  };

  const handleImport = (e: React.FormEvent) => {
    e.preventDefault();
    const res = cmdImportSource(db, {
      title: title.trim() || fileName || 'Source importée',
      kind,
      content,
      file_name: fileName,
      project_ids: [project.id],
    });
    if (!res.ok) {
      onNotify(res.error.message, 'error');
      return;
    }
    onDbChange(res.data.db);
    setTitle('');
    setContent('');
    setFileName(null);
    setShowImport(false);
    if (res.data.duplicateOf) {
      onNotify(
        `Source importée (doublon détecté avec « ${res.data.duplicateOf.title} »).`,
      );
    } else {
      onNotify(
        `Source importée et découpée en ${res.data.importJob.result_json?.chunk_count ?? 1} bloc(s).`,
      );
    }
  };

  const handleToggleProject = (sourceId: string, projectId: string, currentlyLinked: boolean) => {
    const res = cmdToggleSourceProjectLink(db, {
      source_id: sourceId,
      project_id: projectId,
      linked: !currentlyLinked,
    });
    if (!res.ok) {
      onNotify(res.error.message, 'error');
      return;
    }
    onDbChange(res.data);
  };

  const handleConfirmPurge = () => {
    if (!purgeTarget) return;
    const res = cmdPurgeSource(db, { source_id: purgeTarget.id, reason: purgeReason });
    if (!res.ok) {
      onNotify(res.error.message, 'error');
      return;
    }
    onDbChange(res.data);
    setPurgeTarget(null);
    onNotify('Source purgée définitivement. Les décisions validées restent intactes.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="text-xs text-zinc-500 dark:text-zinc-400">
          {linkedSources.length} source{linkedSources.length > 1 ? 's' : ''} rattachée
          {linkedSources.length > 1 ? 's' : ''} à ce projet · contenu original conservé sans modification
        </div>
        {!isArchived && (
          <button
            type="button"
            onClick={() => setShowImport((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700"
          >
            <Plus className="h-3.5 w-3.5" />
            Importer une source
          </button>
        )}
      </div>

      {showImport && !isArchived && (
        <form
          onSubmit={handleImport}
          className="space-y-4 rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              Importer un texte ou un fichier dans « {project.name} »
            </h2>
            <div className="flex items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                <Upload className="h-3.5 w-3.5" />
                Choisir un fichier (.md, .txt, .json)
                <input
                  type="file"
                  accept=".md,.txt,.json,text/plain,text/markdown,application/json"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
              <button type="button" onClick={() => setShowImport(false)} className="text-zinc-400">
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Titre de la source"
              className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm sm:col-span-2 dark:border-zinc-700 dark:bg-zinc-950"
            />
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as SourceKind)}
              className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
            >
              {Object.entries(SOURCE_KIND_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <textarea
            rows={5}
            required
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Collez le contenu brut (max 5 Mo, UTF-8)…"
            className="w-full rounded-md border border-zinc-300 bg-white px-3 py-2 font-mono text-xs leading-6 dark:border-zinc-700 dark:bg-zinc-950"
          />

          <div className="flex items-center justify-between">
            <span className="text-xs text-zinc-500">
              {fileName ? `Fichier prêt : ${fileName}` : 'Validation UTF-8 & anti-binaire appliquée à l’import.'}
            </span>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
            >
              <Check className="h-3.5 w-3.5" />
              Importer et indexer
            </button>
          </div>
        </form>
      )}

      {linkedSources.length === 0 ? (
        <div className="rounded-lg border border-zinc-200 bg-white px-6 py-10 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900">
          Aucune source rattachée à ce projet. Importez un fichier ou rattachez une source depuis l’Inbox.
        </div>
      ) : (
        <div className="space-y-3">
          {linkedSources.map((src) => {
            const chunksCount = db.source_chunks.filter((c) => c.source_id === src.id).length;
            const provCount = db.provenances.filter(
              (p) => !p.deleted_at && p.source_id === src.id,
            ).length;
            const linkedIds = new Set(
              db.project_sources
                .filter((ps) => ps.source_id === src.id && !ps.deleted_at)
                .map((ps) => ps.project_id),
            );

            return (
              <article
                key={src.id}
                className="rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                      <span>{SOURCE_KIND_LABELS[src.kind]}</span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">{formatBytes(src.byte_size)}</span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">{chunksCount} bloc(s)</span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">{provCount} citation(s)</span>
                      <span>·</span>
                      <span>{formatDateTime(src.captured_at)}</span>
                    </div>
                    <h3 className="mt-1 font-display text-base font-semibold text-zinc-950 dark:text-zinc-50">
                      {src.title}
                    </h3>
                    <p className="mt-1.5 line-clamp-2 whitespace-pre-line text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                      {src.original_content}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onInspectSource({ sourceId: src.id })}
                      className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Consulter
                    </button>
                    {!isArchived && aiEnabled && (
                      <button
                        type="button"
                        disabled={analyzingSourceId !== null}
                        onClick={() => void onAnalyzeSource(src, project.id)}
                        className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {analyzingSourceId === src.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5" />
                        )}
                        {analyzingSourceId === src.id ? 'Analyse…' : 'Analyser avec l’IA'}
                      </button>
                    )}
                    {!isArchived && (
                      <button
                        type="button"
                        onClick={() => setPurgeTarget(src)}
                        className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-400 dark:hover:bg-rose-950/30"
                        title="Purger définitivement cette source"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Purger
                      </button>
                    )}
                  </div>
                </div>

                {/* Multi-project assignment bar */}
                {activeProjects.length > 1 && !isArchived && (
                  <div className="mt-3.5 flex flex-wrap items-center gap-3 border-t border-zinc-100 pt-3 text-xs dark:border-zinc-800">
                    <span className="inline-flex items-center gap-1 text-zinc-500 dark:text-zinc-400">
                      <FolderGit2 className="h-3.5 w-3.5" />
                      Projets liés :
                    </span>
                    {activeProjects.map((p) => {
                      const checked = linkedIds.has(p.id);
                      return (
                        <label
                          key={p.id}
                          className="inline-flex cursor-pointer items-center gap-1.5 text-zinc-700 dark:text-zinc-300"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleToggleProject(src.id, p.id, checked)}
                            className="h-3.5 w-3.5 rounded border-zinc-300 text-indigo-600 focus:ring-indigo-500"
                          />
                          <span>{p.name}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Physical Purge Confirmation Dialog (Zero window.confirm) */}
      {purgeTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/45 p-4 backdrop-blur-[1px]"
          onClick={() => setPurgeTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-lg border border-rose-200 bg-white p-6 shadow-xl dark:border-rose-900/60 dark:bg-zinc-900"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
              <div>
                <h3 className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50">
                  Purger définitivement cette source ?
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                  Le texte complet de <strong>« {purgeTarget.title} »</strong> et ses extraits cités seront effacés définitivement de l’espace local (action irréversible). Vos décisions validées resteront conservées avec la mention « Source purgée ».
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Motif de purge
              </label>
              <select
                value={purgeReason}
                onChange={(e) =>
                  setPurgeReason(e.target.value as 'user_request' | 'secret_cleanup' | 'gdpr')
                }
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              >
                <option value="user_request">Demande utilisateur</option>
                <option value="secret_cleanup">Nettoyage d’un secret / mot de passe</option>
                <option value="gdpr">Confidentialité / RGPD</option>
              </select>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPurgeTarget(null)}
                className="rounded-md px-3 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleConfirmPurge}
                className="rounded-md bg-rose-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-rose-700"
              >
                Purger définitivement
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
