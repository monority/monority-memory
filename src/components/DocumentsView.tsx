import React, { useMemo, useState } from 'react';
import { Check, Edit3, Eye, FileText, Lock, Plus, Send } from 'lucide-react';
import { Button } from '@monority/ui/button';
import { Callout } from '@monority/ui/callout';
import { Card } from '@monority/ui/card';
import { EmptyState } from '@monority/ui/empty-state';
import { Input } from '@monority/ui/input';
import { Select } from '@monority/ui/select';
import { Text } from '@monority/ui/text';
import { Textarea } from '@monority/ui/textarea';
import { Title } from '@monority/ui/title';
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
    setNewDocContent('# Titre du document\n\nRédigez ici votre document de référence…');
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
            <Title as="h2" size="sm">
              Documents ({projectDocs.length})
            </Title>
            {!isArchived && (
              <Button
                type="button"
                size="sm"
                variant="primary"
                onClick={() => setShowNewDoc((v) => !v)}
                iconLeading={<Plus className="h-3.5 w-3.5" />}
              >
                Nouveau
              </Button>
            )}
          </div>

          {showNewDoc && (
            <Card padding="sm">
              <form onSubmit={handleCreateDoc} className="space-y-3">
                <Input
                  size="sm"
                  required
                  value={newDocTitle}
                  onChange={(e) => setNewDocTitle(e.target.value)}
                  placeholder="Titre du document (ex. Cahier des charges)"
                />
                <div className="flex justify-end gap-2">
                  <Button type="button" size="sm" variant="ghost" onClick={() => setShowNewDoc(false)}>
                    Annuler
                  </Button>
                  <Button type="submit" size="sm" variant="primary">
                    Créer le brouillon
                  </Button>
                </div>
              </form>
            </Card>
          )}

          {projectDocs.length === 0 ? (
            <Card padding="md">
              <Text size="xs" tone="muted">
                Aucun document dans ce projet.
              </Text>
            </Card>
          ) : (
            <Card padding="none">
              <ul className="divide-y divide-[var(--mr-border-subtle)]">
                {projectDocs.map((doc) => {
                  const docVersions = db.document_versions.filter(
                    (v) => v.document_id === doc.id && !v.deleted_at,
                  );
                  const activeVer = docVersions.find((v) => v.status === 'Active');
                  const draftVer = docVersions.find((v) => v.status === 'Draft');
                  const selected = activeDoc?.id === doc.id;
                  return (
                    <li key={doc.id}>
                      <Button variant="ghost"
                        type="button"
                        onClick={() => {
                          setSelectedDocId(doc.id);
                          setSelectedVersionId(null);
                        }}
                        className={`flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors ${
                          selected
                            ? 'bg-[var(--mr-bg-sunken)]'
                            : 'hover:bg-[var(--mr-bg-sunken)]'
                        }`}
                      >
                        <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[var(--mr-text-tertiary)]" />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium text-[var(--mr-text-primary)]">
                            {doc.title}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[var(--mr-text-secondary)]">
                            {activeVer ? (
                              <span className="font-mono tabular-nums text-[var(--mr-success-text)]">
                                v{activeVer.version_number} active
                              </span>
                            ) : (
                              <span>Non publié</span>
                            )}
                            {draftVer && (
                              <>
                                <span>·</span>
                                <span className="font-mono tabular-nums text-[var(--mr-warning-text)]">
                                  brouillon v{draftVer.version_number}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}
        </div>

        {/* Document Editor / Immutable Version Viewer */}
        <div className="lg:col-span-8">
          {!activeDoc || !currentVersion ? (
            <EmptyState
              variant="card"
              title="Aucun document sélectionné"
              description="Sélectionnez ou créez un document pour consulter ou rédiger ses versions."
            />
          ) : (
            <Card padding="none">
              {/* Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-[var(--mr-border-subtle)]">
                <div>
                  <Title as="h3" size="sm">
                    {activeDoc.title}
                  </Title>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--mr-text-secondary)]">
                    <StatusText status={currentVersion.status} />
                    <span>·</span>
                    <span className="font-mono tabular-nums">v{currentVersion.version_number}</span>
                    <span>·</span>
                    <span>{formatDateTime(currentVersion.updated_at)}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="w-44">
                    <Select
                      aria-label="Version du document"
                      size="sm"
                      value={currentVersion.id}
                      onChange={(e) => setSelectedVersionId(e.target.value)}
                      options={versions.map((v) => ({
                        value: v.id,
                        label: `v${v.version_number} (${v.status === 'Active' ? 'Actif' : v.status === 'Draft' ? 'Brouillon' : 'Remplacée'})`,
                      }))}
                    />
                  </div>

                  {currentVersion.status === 'Draft' ? (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setPreviewMode((p) => !p)}
                        iconLeading={
                          previewMode ? <Edit3 className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />
                        }
                      >
                        {previewMode ? 'Éditer' : 'Aperçu'}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={handleSaveDraft}
                        iconLeading={<Check className="h-3.5 w-3.5" />}
                      >
                        Sauvegarder
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        tone="success"
                        onClick={handlePublish}
                        iconLeading={<Send className="h-3.5 w-3.5" />}
                      >
                        Publier
                      </Button>
                    </>
                  ) : (
                    !isArchived &&
                    !hasExistingDraft && (
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        onClick={handleStartNewDraft}
                        iconLeading={<Edit3 className="h-3.5 w-3.5" />}
                      >
                        Nouveau brouillon (v{versions[0].version_number + 1})
                      </Button>
                    )
                  )}
                </div>
              </div>

              {/* Immutability Notice */}
              {currentVersion.status !== 'Draft' && (
                <div className="px-5 pt-4">
                  <Callout
                    tone="neutral"
                    size="sm"
                    variant="sunken"
                    icon={<Lock className="h-3.5 w-3.5" />}
                    description="Cette version publiée est immuable. Créez un nouveau brouillon pour publier une version ultérieure."
                  />
                </div>
              )}

              {/* Body */}
              <div className="p-5">
                {currentVersion.status === 'Draft' && !previewMode ? (
                  <Textarea
                    size="sm"
                    rows={16}
                    value={draftBuffer}
                    onChange={(e) => setDraftBuffer(e.target.value)}
                    className="font-mono text-xs"
                  />
                ) : (
                  <SimpleMarkdownPreview
                    content={currentVersion.status === 'Draft' ? draftBuffer : currentVersion.content}
                  />
                )}
              </div>
            </Card>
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
    <div className="space-y-2.5 text-sm leading-relaxed text-[var(--mr-text-primary)]">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;
        if (trimmed.startsWith('### ')) {
          return (
            <Title as="h4" size="sm" key={i} className="pt-2 text-sm font-semibold text-[var(--mr-text-primary)]">
              {trimmed.slice(4)}
            </Title>
          );
        }
        if (trimmed.startsWith('## ')) {
          return (
            <Title as="h3" size="sm" key={i} className="pt-3 pb-1 text-base font-semibold text-[var(--mr-text-primary)] border-b border-[var(--mr-border-subtle)]">
              {trimmed.slice(3)}
            </Title>
          );
        }
        if (trimmed.startsWith('# ')) {
          return (
            <Title as="h2" size="sm" key={i} className="text-xl font-semibold tracking-tight text-[var(--mr-text-primary)]">
              {trimmed.slice(2)}
            </Title>
          );
        }
        if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
          return (
            <div key={i} className="flex items-start gap-2 pl-2">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--mr-text-tertiary)]" />
              <span>{trimmed.slice(2)}</span>
            </div>
          );
        }
        return <p key={i}>{line}</p>;
      })}
    </div>
  );
}
