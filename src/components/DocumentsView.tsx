import React, { useMemo, useState } from 'react';
import { Check, Edit3, Eye, FileText, Lock, Plus, Send } from 'lucide-react';
import {
  cmdCreateDocumentDraft,
  cmdPublishDocumentVersion,
  cmdUpdateDocumentDraft,
} from '../domain/store';
import type { MemoryDatabase, Project } from '../domain/types';
import { formatDateTime, StatusText } from './StatusText';

export function DocumentsView({
  db,
  project,
  focusDocumentId,
  onDbChange,
  onNotify,
}: {
  db: MemoryDatabase;
  project: Project;
  focusDocumentId?: string | null;
  onDbChange: (db: MemoryDatabase) => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}) {
  const projectDocs = useMemo(
    () => db.documents.filter((d) => d.project_id === project.id && !d.deleted_at),
    [db.documents, project.id],
  );

  const [selectedDocId, setSelectedDocId] = useState<string | null>(
    focusDocumentId ?? projectDocs[0]?.id ?? null,
  );
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  const [showNewDoc, setShowNewDoc] = useState(false);
  const [newDocTitle, setNewDocTitle] = useState('');
  const [newDocContent, setNewDocContent] = useState('# Titre du document\n\nRédigez ici votre document de référence…');
  const [previewMode, setPreviewMode] = useState(false);

  const isArchived = project.status === 'Archived';

  const activeDoc =
    projectDocs.find((d) => d.id === selectedDocId) ?? projectDocs[0] ?? null;

  const versions = useMemo(() => {
    if (!activeDoc) return [];
    return db.document_versions
      .filter((v) => v.document_id === activeDoc.id && !v.deleted_at)
      .sort((a, b) => b.version_number - a.version_number);
  }, [db.document_versions, activeDoc]);

  const currentVersion =
    versions.find((v) => v.id === selectedVersionId) ??
    versions.find((v) => v.status === 'Draft') ??
    versions.find((v) => v.status === 'Active') ??
    versions[0] ??
    null;

  const [draftBuffer, setDraftBuffer] = useState<string>('');
  const [bufferVersionId, setBufferVersionId] = useState<string | null>(null);

  if (currentVersion && bufferVersionId !== currentVersion.id) {
    setBufferVersionId(currentVersion.id);
    setDraftBuffer(currentVersion.content);
  }

  const handleCreateDoc = (e: React.FormEvent) => {
    e.preventDefault();
    const res = cmdCreateDocumentDraft(db, {
      project_id: project.id,
      title: newDocTitle,
      content: newDocContent,
    });
    if (!res.ok) {
      onNotify(res.error.message, 'error');
      return;
    }
    onDbChange(res.data.db);
    setSelectedDocId(res.data.document.id);
    setSelectedVersionId(res.data.version.id);
    setNewDocTitle('');
    setShowNewDoc(false);
    setPreviewMode(false);
    onNotify('Nouveau brouillon créé (v1).');
  };

  const handleStartNewDraft = () => {
    if (!activeDoc) return;
    const baseContent =
      versions.find((v) => v.status === 'Active')?.content ?? currentVersion?.content ?? '';
    const res = cmdCreateDocumentDraft(db, {
      project_id: project.id,
      document_id: activeDoc.id,
      content: baseContent,
    });
    if (!res.ok) {
      onNotify(res.error.message, 'error');
      return;
    }
    onDbChange(res.data.db);
    setSelectedVersionId(res.data.version.id);
    setPreviewMode(false);
    onNotify(`Nouveau brouillon v${res.data.version.version_number} créé.`);
  };

  const handleSaveDraft = () => {
    if (!currentVersion || currentVersion.status !== 'Draft') return;
    const res = cmdUpdateDocumentDraft(db, {
      version_id: currentVersion.id,
      content: draftBuffer,
    });
    if (!res.ok) {
      onNotify(res.error.message, 'error');
      return;
    }
    onDbChange(res.data);
    onNotify('Brouillon enregistré.');
  };

  const handlePublish = () => {
    if (!currentVersion || currentVersion.status !== 'Draft') return;
    let workingDb = db;
    if (draftBuffer !== currentVersion.content) {
      const saveRes = cmdUpdateDocumentDraft(workingDb, {
        version_id: currentVersion.id,
        content: draftBuffer,
      });
      if (!saveRes.ok) {
        onNotify(saveRes.error.message, 'error');
        return;
      }
      workingDb = saveRes.data;
    }
    const pubRes = cmdPublishDocumentVersion(workingDb, { version_id: currentVersion.id });
    if (!pubRes.ok) {
      onNotify(pubRes.error.message, 'error');
      return;
    }
    onDbChange(pubRes.data);
    onNotify(`Version v${currentVersion.version_number} publiée comme version active.`);
  };

  const hasExistingDraft = versions.some((v) => v.status === 'Draft');

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Document List */}
        <div className="space-y-3 lg:col-span-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              Documents ({projectDocs.length})
            </h2>
            {!isArchived && (
              <button
                type="button"
                onClick={() => setShowNewDoc((v) => !v)}
                className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Nouveau
              </button>
            )}
          </div>

          {showNewDoc && (
            <form
              onSubmit={handleCreateDoc}
              className="space-y-3 rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900"
            >
              <input
                type="text"
                required
                value={newDocTitle}
                onChange={(e) => setNewDocTitle(e.target.value)}
                placeholder="Titre du document (ex. Cahier des charges)"
                className="w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewDoc(false)}
                  className="rounded-md px-2.5 py-1 text-xs text-zinc-600 dark:text-zinc-400"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-700"
                >
                  Créer le brouillon
                </button>
              </div>
            </form>
          )}

          {projectDocs.length === 0 ? (
            <div className="rounded-lg border border-zinc-200 bg-white p-5 text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900">
              Aucun document dans ce projet.
            </div>
          ) : (
            <ul className="divide-y divide-zinc-200 rounded-lg border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
              {projectDocs.map((doc) => {
                const docVersions = db.document_versions.filter(
                  (v) => v.document_id === doc.id && !v.deleted_at,
                );
                const activeVer = docVersions.find((v) => v.status === 'Active');
                const draftVer = docVersions.find((v) => v.status === 'Draft');
                const selected = activeDoc?.id === doc.id;
                return (
                  <li key={doc.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDocId(doc.id);
                        setSelectedVersionId(null);
                      }}
                      className={`flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors ${
                        selected
                          ? 'bg-indigo-50/60 dark:bg-indigo-950/30'
                          : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
                      }`}
                    >
                      <FileText className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-zinc-950 dark:text-zinc-50">
                          {doc.title}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                          {activeVer ? (
                            <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                              v{activeVer.version_number} active
                            </span>
                          ) : (
                            <span>Non publié</span>
                          )}
                          {draftVer && (
                            <>
                              <span>·</span>
                              <span className="font-mono tabular-nums text-amber-700 dark:text-amber-400">
                                brouillon v{draftVer.version_number}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Document Editor / Immutable Version Viewer */}
        <div className="lg:col-span-8">
          {!activeDoc || !currentVersion ? (
            <div className="rounded-lg border border-zinc-200 bg-white px-6 py-16 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900">
              Sélectionnez ou créez un document pour consulter ou rédiger ses versions.
            </div>
          ) : (
            <div className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
              {/* Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 px-5 py-3.5 dark:border-zinc-800">
                <div>
                  <h3 className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50">
                    {activeDoc.title}
                  </h3>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                    <StatusText status={currentVersion.status} />
                    <span>·</span>
                    <span className="font-mono tabular-nums">v{currentVersion.version_number}</span>
                    <span>·</span>
                    <span>{formatDateTime(currentVersion.updated_at)}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Version Selector */}
                  <select
                    value={currentVersion.id}
                    onChange={(e) => setSelectedVersionId(e.target.value)}
                    className="rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 font-mono text-xs text-zinc-800 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                  >
                    {versions.map((v) => (
                      <option key={v.id} value={v.id}>
                        v{v.version_number} ({v.status === 'Active' ? 'Actif' : v.status === 'Draft' ? 'Brouillon' : 'Remplacée'})
                      </option>
                    ))}
                  </select>

                  {currentVersion.status === 'Draft' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setPreviewMode((p) => !p)}
                        className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200"
                      >
                        {previewMode ? <Edit3 className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        {previewMode ? 'Éditer' : 'Aperçu'}
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveDraft}
                        className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Sauvegarder
                      </button>
                      <button
                        type="button"
                        onClick={handlePublish}
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                      >
                        <Send className="h-3.5 w-3.5" />
                        Publier
                      </button>
                    </>
                  ) : (
                    !isArchived &&
                    !hasExistingDraft && (
                      <button
                        type="button"
                        onClick={handleStartNewDraft}
                        className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Nouveau brouillon (v{versions[0].version_number + 1})
                      </button>
                    )
                  )}
                </div>
              </div>

              {/* Immutability Notice for Published/Superseded versions */}
              {currentVersion.status !== 'Draft' && (
                <div className="flex items-center gap-2 border-b border-zinc-100 bg-zinc-50/80 px-5 py-2 text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950/60 dark:text-zinc-400">
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Cette version publiée est immuable. Créez un nouveau brouillon pour publier une version ultérieure.
                  </span>
                </div>
              )}

              {/* Body */}
              <div className="p-5">
                {currentVersion.status === 'Draft' && !previewMode ? (
                  <textarea
                    rows={16}
                    value={draftBuffer}
                    onChange={(e) => setDraftBuffer(e.target.value)}
                    className="w-full rounded-md border border-zinc-200 bg-zinc-50/50 p-4 font-mono text-xs leading-6 text-zinc-900 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                ) : (
                  <SimpleMarkdownPreview
                    content={currentVersion.status === 'Draft' ? draftBuffer : currentVersion.content}
                  />
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Safe, dependency-free React Markdown renderer (zero dangerouslySetInnerHTML) */
function SimpleMarkdownPreview({ content }: { content: string }) {
  const lines = content.split('\n');
  return (
    <div className="space-y-2.5 text-sm leading-relaxed text-zinc-800 dark:text-zinc-200">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;
        if (trimmed.startsWith('### ')) {
          return (
            <h4 key={i} className="pt-2 font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              {trimmed.slice(4)}
            </h4>
          );
        }
        if (trimmed.startsWith('## ')) {
          return (
            <h3 key={i} className="border-b border-zinc-100 pt-3 pb-1 font-display text-base font-semibold text-zinc-950 dark:border-zinc-800 dark:text-zinc-50">
              {trimmed.slice(3)}
            </h3>
          );
        }
        if (trimmed.startsWith('# ')) {
          return (
            <h2 key={i} className="font-display text-xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
              {trimmed.slice(2)}
            </h2>
          );
        }
        if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
          return (
            <div key={i} className="flex items-start gap-2 pl-2">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-400" />
              <span>{trimmed.slice(2)}</span>
            </div>
          );
        }
        return <p key={i}>{line}</p>;
      })}
    </div>
  );
}
