import React, { useState } from 'react';
import {
  Check,
  Eye,
  FilePlus2,
  FolderPlus,
  Inbox,
  Loader2,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  cmdCreateDecision,
  cmdCreateKnowledgeItem,
  cmdCreateOpenQuestion,
  cmdImportSource,
  cmdToggleSourceProjectLink,
} from '../domain/store';
import type { KnowledgeCategory, MemoryDatabase, Source, SourceKind } from '../domain/types';
import { KNOWLEDGE_CATEGORY_LABELS, SOURCE_KIND_LABELS } from '../domain/types';
import type { SourceInspectionTarget } from './StatusText';
import { formatBytes, formatDateTime } from './StatusText';

export function InboxView({
  db,
  aiEnabled,
  analyzingSourceId,
  onAnalyzeSource,
  onDbChange,
  onInspectSource,
  onNotify,
}: {
  db: MemoryDatabase;
  aiEnabled: boolean;
  analyzingSourceId: string | null;
  onAnalyzeSource: (source: Source, targetProjectId: string | null) => Promise<void>;
  onDbChange: (db: MemoryDatabase) => void;
  onInspectSource: (target: SourceInspectionTarget) => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}) {
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<SourceKind>('text');
  const [content, setContent] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);

  // Quick extraction state
  const [extractSource, setExtractSource] = useState<Source | null>(null);
  const [extractMode, setExtractMode] = useState<'decision' | 'knowledge' | 'question'>('decision');
  const [extractProjectId, setExtractProjectId] = useState<string>('');
  const [extractTitle, setExtractTitle] = useState('');
  const [extractChoiceOrBody, setExtractChoiceOrBody] = useState('');
  const [extractCategory, setExtractCategory] = useState<KnowledgeCategory>('constraint');
  const [extractQuote, setExtractQuote] = useState('');

  const activeProjects = db.projects.filter((p) => !p.deleted_at && p.status !== 'Archived');

  // Unassigned sources = 0 active project_sources links
  const unassignedSources = db.sources.filter((src) => {
    if (src.deleted_at) return false;
    const activeLinks = db.project_sources.filter(
      (ps) => ps.source_id === src.id && !ps.deleted_at,
    );
    return activeLinks.length === 0;
  });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setContent(text);
      setFileName(file.name);
      if (!title.trim()) {
        setTitle(file.name.replace(/\.(md|txt|json)$/i, ''));
      }
      setKind('file');
    };
    reader.readAsText(file);
  };

  const handleCapture = (e: React.FormEvent) => {
    e.preventDefault();
    const res = cmdImportSource(db, {
      title: title.trim() || fileName || 'Note rapide Inbox',
      kind,
      content,
      file_name: fileName,
      project_ids: [],
    });
    if (!res.ok) {
      onNotify(res.error.message, 'error');
      return;
    }
    onDbChange(res.data.db);
    setTitle('');
    setContent('');
    setFileName(null);
    if (res.data.duplicateOf) {
      onNotify(`Source ajoutée à l’Inbox (contenu identique à « ${res.data.duplicateOf.title} »).`);
    } else {
      onNotify('Source capturée dans l’Inbox.');
    }
  };

  const handleLinkToProject = (sourceId: string, projectId: string) => {
    const res = cmdToggleSourceProjectLink(db, {
      source_id: sourceId,
      project_id: projectId,
      linked: true,
    });
    if (!res.ok) {
      onNotify(res.error.message, 'error');
      return;
    }
    onDbChange(res.data);
    const project = db.projects.find((p) => p.id === projectId);
    onNotify(`Source rattachée au projet « ${project?.name ?? ''} ».`);
  };

  const openExtract = (src: Source) => {
    setExtractSource(src);
    setExtractProjectId(activeProjects[0]?.id ?? '');
    setExtractTitle('');
    setExtractChoiceOrBody('');
    setExtractQuote(src.original_content.split('\n').find((l) => l.trim().length > 15)?.trim() ?? '');
  };

  const handleExtractSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!extractSource || !extractProjectId) {
      onNotify('Sélectionnez un projet cible.', 'error');
      return;
    }
    // Ensure source is linked to the target project first
    let workingDb = db;
    const linkRes = cmdToggleSourceProjectLink(workingDb, {
      source_id: extractSource.id,
      project_id: extractProjectId,
      linked: true,
    });
    if (linkRes.ok) workingDb = linkRes.data;

    if (extractMode === 'decision') {
      const res = cmdCreateDecision(workingDb, {
        project_id: extractProjectId,
        question: extractTitle,
        choice: extractChoiceOrBody,
        status: 'Proposed',
        source_id: extractSource.id,
        quote: extractQuote,
      });
      if (!res.ok) {
        onNotify(res.error.message, 'error');
        return;
      }
      onDbChange(res.data.db);
      onNotify('Décision proposée créée et liée à la source.');
    } else if (extractMode === 'knowledge') {
      const res = cmdCreateKnowledgeItem(workingDb, {
        project_id: extractProjectId,
        category: extractCategory,
        title: extractTitle,
        body: extractChoiceOrBody,
        status: 'Confirmed',
        source_id: extractSource.id,
        quote: extractQuote,
      });
      if (!res.ok) {
        onNotify(res.error.message, 'error');
        return;
      }
      onDbChange(res.data.db);
      onNotify('Connaissance créée et liée à la source.');
    } else {
      const res = cmdCreateOpenQuestion(workingDb, {
        project_id: extractProjectId,
        question: extractTitle,
        context: extractChoiceOrBody,
        source_id: extractSource.id,
        quote: extractQuote,
      });
      if (!res.ok) {
        onNotify(res.error.message, 'error');
        return;
      }
      onDbChange(res.data.db);
      onNotify('Question ouverte ajoutée et liée à la source.');
    }
    setExtractSource(null);
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
          Inbox de capture
        </h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Déposez des notes, échanges ou fichiers sans devoir choisir de projet immédiatement. Rattachez-les ensuite à un ou plusieurs projets.
        </p>
      </div>

      {/* Quick Capture Form */}
      <form
        onSubmit={handleCapture}
        className="rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FilePlus2 className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              Capture rapide dans l’Inbox
            </h2>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700">
            <Upload className="h-3.5 w-3.5" />
            Charger un fichier (.md, .txt, .json)
            <input
              type="file"
              accept=".md,.txt,.json,text/plain,text/markdown,application/json"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Titre de la source (ex. Appel architecte, Compte-rendu…)"
            className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-950 focus:border-indigo-500 focus:outline-none sm:col-span-2 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50"
          />
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as SourceKind)}
            className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-950 focus:border-indigo-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50"
          >
            {Object.entries(SOURCE_KIND_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <textarea
          rows={4}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="Collez ici une conversation, des notes de réunion, un devis ou un extrait technique…"
          className="mt-3 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-950 focus:border-indigo-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50"
        />

        <div className="mt-3 flex items-center justify-between gap-3">
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            {fileName ? `Fichier chargé : ${fileName}` : 'Le contenu original est conservé tel quel sans altération.'}
          </span>
          <button
            type="submit"
            disabled={!content.trim()}
            className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Check className="h-3.5 w-3.5" />
            Ajouter à l’Inbox
          </button>
        </div>
      </form>

      {/* Unassigned Sources Queue */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
            Sources à trier ({unassignedSources.length})
          </h2>
        </div>

        {unassignedSources.length === 0 ? (
          <div className="rounded-lg border border-dashed border-zinc-300 bg-white px-6 py-12 text-center dark:border-zinc-700 dark:bg-zinc-900">
            <Inbox className="mx-auto h-7 w-7 text-zinc-400" />
            <p className="mt-2.5 text-sm font-medium text-zinc-900 dark:text-zinc-100">
              Votre Inbox est vide
            </p>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              Toutes vos sources sont déjà rattachées à au moins un projet.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {unassignedSources.map((src) => (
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
                      <span>{formatDateTime(src.captured_at)}</span>
                    </div>
                    <h3 className="mt-1 font-display text-base font-semibold text-zinc-950 dark:text-zinc-50">
                      {src.title}
                    </h3>
                    <p className="mt-2 line-clamp-3 whitespace-pre-line text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
                      {src.original_content}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onInspectSource({ sourceId: src.id })}
                      className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Lire
                    </button>
                    {aiEnabled && (
                      <button
                        type="button"
                        disabled={analyzingSourceId !== null}
                        onClick={() => void onAnalyzeSource(src, null)}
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
                    {activeProjects.length > 0 && (
                      <button
                        type="button"
                        onClick={() => openExtract(src)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
                      >
                        Extraire manuellement
                      </button>
                    )}
                  </div>
                </div>

                {/* Quick Assign to Project(s) */}
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-zinc-100 pt-3.5 dark:border-zinc-800">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    <FolderPlus className="h-3.5 w-3.5" />
                    Rattacher à :
                  </span>
                  {activeProjects.length === 0 ? (
                    <span className="text-xs text-zinc-500">Créez un projet dans la barre latérale pour classer cette source.</span>
                  ) : (
                    activeProjects.map((proj) => (
                      <button
                        key={proj.id}
                        type="button"
                        onClick={() => handleLinkToProject(src.id, proj.id)}
                        className="rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs font-medium text-zinc-700 transition-colors hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:border-indigo-700 dark:hover:text-indigo-300"
                      >
                        + {proj.name}
                      </button>
                    ))
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Manual Extraction Modal */}
      {extractSource && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 p-4 backdrop-blur-[1px]"
          onClick={() => setExtractSource(null)}
        >
          <form
            onSubmit={handleExtractSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl space-y-4 rounded-lg border border-zinc-200 bg-white p-6 shadow-xl dark:border-zinc-800 dark:bg-zinc-900"
          >
            <div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                Extraction tracée depuis « {extractSource.title} »
              </div>
              <h3 className="mt-1 font-display text-lg font-semibold text-zinc-950 dark:text-zinc-50">
                Transformer en élément de mémoire
              </h3>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Type d’élément
                </label>
                <select
                  value={extractMode}
                  onChange={(e) => setExtractMode(e.target.value as 'decision' | 'knowledge' | 'question')}
                  className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                >
                  <option value="decision">Décision (Proposée)</option>
                  <option value="knowledge">Connaissance (Confirmée)</option>
                  <option value="question">Question ouverte</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Projet cible
                </label>
                <select
                  value={extractProjectId}
                  onChange={(e) => setExtractProjectId(e.target.value)}
                  className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                >
                  {activeProjects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {extractMode === 'knowledge' && (
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Catégorie
                </label>
                <select
                  value={extractCategory}
                  onChange={(e) => setExtractCategory(e.target.value as KnowledgeCategory)}
                  className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                >
                  {Object.entries(KNOWLEDGE_CATEGORY_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                {extractMode === 'decision'
                  ? 'Question tranchée'
                  : extractMode === 'knowledge'
                    ? 'Titre de la connaissance'
                    : 'Question ouverte'}
              </label>
              <input
                type="text"
                required
                value={extractTitle}
                onChange={(e) => setExtractTitle(e.target.value)}
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                {extractMode === 'decision'
                  ? 'Choix retenu'
                  : extractMode === 'knowledge'
                    ? 'Description'
                    : 'Contexte (optionnel)'}
              </label>
              <textarea
                rows={3}
                required={extractMode !== 'question'}
                value={extractChoiceOrBody}
                onChange={(e) => setExtractChoiceOrBody(e.target.value)}
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Extrait exact cité depuis la source (vérifié automatiquement)
              </label>
              <input
                type="text"
                value={extractQuote}
                onChange={(e) => setExtractQuote(e.target.value)}
                placeholder="Copiez une phrase exacte de la source (optionnel)"
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-xs font-mono dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setExtractSource(null)}
                className="rounded-md px-3 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="rounded-md bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
              >
                Créer et rattacher
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
