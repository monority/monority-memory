import React, { useRef, useState } from 'react';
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
import { Button } from '@monority/ui/button';
import { Card } from '@monority/ui/card';
import { EmptyState } from '@monority/ui/empty-state';
import { Input } from '@monority/ui/input';
import { Modal } from '@monority/ui/modal';
import { Select } from '@monority/ui/select';
import { Text } from '@monority/ui/text';
import { Textarea } from '@monority/ui/textarea';
import { Title } from '@monority/ui/title';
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
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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
      title: title.trim() || fileName || 'Note rapide',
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
      onNotify(`Source ajoutée à la boîte de réception (contenu identique à « ${res.data.duplicateOf.title} »).`);
    } else {
      onNotify('Source capturée dans la boîte de réception.');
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
        <Title as="h1" size="lg">
          Boîte de réception
        </Title>
        <Text as="p" size="sm" tone="muted" className="mt-1">
          Déposez des notes, échanges ou fichiers sans devoir choisir de projet immédiatement. Rattachez-les ensuite à un ou plusieurs projets.
        </Text>
      </div>

      {/* Quick Capture Form */}
      <Card padding="md">
        <form onSubmit={handleCapture} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <FilePlus2 className="h-4 w-4 text-[var(--mr-accent-text)]" />
              <Title as="h2" size="sm">
                Capture rapide
              </Title>
            </div>
            <div>
              <Input
                ref={fileInputRef}
                type="file"
                accept=".md,.txt,.json,text/plain,text/markdown,application/json"
                onChange={handleFileChange}
                className="hidden"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => fileInputRef.current?.click()}
                iconLeading={<Upload className="h-3.5 w-3.5" />}
              >
                Charger un fichier (.md, .txt, .json)
              </Button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Input
                size="sm"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Titre de la source (ex. Appel architecte, Compte-rendu…)"
              />
            </div>
            <Select
              size="sm"
              value={kind}
              onChange={(e) => setKind(e.target.value as SourceKind)}
              options={Object.entries(SOURCE_KIND_LABELS).map(([k, label]) => ({
                value: k,
                label,
              }))}
            />
          </div>

          <Textarea
            size="sm"
            rows={4}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Collez ici une conversation, des notes de réunion, un devis ou un extrait technique…"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <Text size="xs" tone="muted">
              {fileName ? `Fichier chargé : ${fileName}` : 'Le contenu original est conservé tel quel sans altération.'}
            </Text>
            <Button
              type="submit"
              size="sm"
              variant="primary"
              disabled={!content.trim()}
              iconLeading={<Check className="h-3.5 w-3.5" />}
            >
              Ajouter à la boîte de réception
            </Button>
          </div>
        </form>
      </Card>

      {/* Unassigned Sources Queue */}
      <section className="space-y-3">
        <Title as="h2" size="sm">
          Sources à trier ({unassignedSources.length})
        </Title>

        {unassignedSources.length === 0 ? (
          <EmptyState
            variant="card"
            icon={<Inbox className="h-6 w-6" />}
            title="Votre boîte de réception est vide"
            description="Toutes vos sources sont déjà rattachées à au moins un projet."
          />
        ) : (
          <div className="space-y-3">
            {unassignedSources.map((src) => (
              <Card key={src.id} padding="md">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--mr-text-secondary)]">
                      <span>{SOURCE_KIND_LABELS[src.kind]}</span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">{formatBytes(src.byte_size)}</span>
                      <span>·</span>
                      <span>{formatDateTime(src.captured_at)}</span>
                    </div>
                    <Title as="h3" size="sm" className="mt-1 text-base font-semibold text-[var(--mr-text-primary)]">
                      {src.title}
                    </Title>
                    <Text
                      as="p"
                      size="sm"
                      tone="muted"
                      className="mt-2 line-clamp-3 whitespace-pre-line leading-relaxed"
                    >
                      {src.original_content}
                    </Text>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => onInspectSource({ sourceId: src.id })}
                      iconLeading={<Eye className="h-3.5 w-3.5" />}
                    >
                      Lire
                    </Button>
                    {aiEnabled && (
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        disabled={analyzingSourceId !== null}
                        onClick={() => void onAnalyzeSource(src, null)}
                        iconLeading={
                          analyzingSourceId === src.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="h-3.5 w-3.5" />
                          )
                        }
                      >
                        {analyzingSourceId === src.id ? 'Analyse…' : 'Analyser avec l’IA'}
                      </Button>
                    )}
                    {activeProjects.length > 0 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="subtle"
                        onClick={() => openExtract(src)}
                      >
                        Extraire manuellement
                      </Button>
                    )}
                  </div>
                </div>

                {/* Quick Assign to Project(s) */}
                <div className="mt-4 flex flex-wrap items-center gap-2 pt-3.5 border-t border-[var(--mr-border-subtle)]">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--mr-text-secondary)]">
                    <FolderPlus className="h-3.5 w-3.5" />
                    Rattacher à :
                  </span>
                  {activeProjects.length === 0 ? (
                    <Text size="xs" tone="muted">
                      Créez un projet dans la barre latérale pour classer cette source.
                    </Text>
                  ) : (
                    activeProjects.map((proj) => (
                      <Button
                        key={proj.id}
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleLinkToProject(src.id, proj.id)}
                      >
                        + {proj.name}
                      </Button>
                    ))
                  )}
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Manual Extraction Modal */}
      <Modal
        open={Boolean(extractSource)}
        onOpenChange={(open) => {
          if (!open) setExtractSource(null);
        }}
        title="Transformer en élément de mémoire"
        description={
          extractSource ? `Extraction tracée depuis « ${extractSource.title} »` : undefined
        }
        footer={
          <>
            <Button type="button" size="sm" variant="ghost" onClick={() => setExtractSource(null)}>
              Annuler
            </Button>
            <Button type="submit" form="inbox-extract-form" size="sm" variant="primary">
              Créer et rattacher
            </Button>
          </>
        }
      >
        <form id="inbox-extract-form" onSubmit={handleExtractSubmit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label="Type d’élément"
              size="sm"
              value={extractMode}
              onChange={(e) => setExtractMode(e.target.value as 'decision' | 'knowledge' | 'question')}
              options={[
                { value: 'decision', label: 'Décision (Proposée)' },
                { value: 'knowledge', label: 'Connaissance (Confirmée)' },
                { value: 'question', label: 'Question ouverte' },
              ]}
            />
            <Select
              label="Projet cible"
              size="sm"
              value={extractProjectId}
              onChange={(e) => setExtractProjectId(e.target.value)}
              options={activeProjects.map((p) => ({ value: p.id, label: p.name }))}
            />
          </div>

          {extractMode === 'knowledge' && (
            <Select
              label="Catégorie"
              size="sm"
              value={extractCategory}
              onChange={(e) => setExtractCategory(e.target.value as KnowledgeCategory)}
              options={Object.entries(KNOWLEDGE_CATEGORY_LABELS).map(([k, label]) => ({
                value: k,
                label,
              }))}
            />
          )}

          <Input
            label={
              extractMode === 'decision'
                ? 'Question tranchée'
                : extractMode === 'knowledge'
                  ? 'Titre de la connaissance'
                  : 'Question ouverte'
            }
            size="sm"
            required
            value={extractTitle}
            onChange={(e) => setExtractTitle(e.target.value)}
          />

          <Textarea
            label={
              extractMode === 'decision'
                ? 'Choix retenu'
                : extractMode === 'knowledge'
                  ? 'Description'
                  : 'Contexte (optionnel)'
            }
            size="sm"
            rows={3}
            required={extractMode !== 'question'}
            value={extractChoiceOrBody}
            onChange={(e) => setExtractChoiceOrBody(e.target.value)}
          />

          <Input
            label="Extrait exact cité depuis la source (vérifié automatiquement)"
            size="sm"
            value={extractQuote}
            onChange={(e) => setExtractQuote(e.target.value)}
            placeholder="Copiez une phrase exacte de la source (optionnel)"
            inputClassName="font-mono text-xs"
          />
        </form>
      </Modal>
    </div>
  );
}
