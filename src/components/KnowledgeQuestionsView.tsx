import React, { useState } from 'react';
import {
  Archive,
  Check,
  Clock,
  History,
  Link2,
  Plus,
  RotateCcw,
  X,
  XCircle,
} from 'lucide-react';
import { Button } from '@monority/ui/button';
import { Card } from '@monority/ui/card';
import { EmptyState } from '@monority/ui/empty-state';
import { IconButton } from '@monority/ui/icon-button';
import { Input } from '@monority/ui/input';
import { Modal } from '@monority/ui/modal';
import { Select } from '@monority/ui/select';
import { Text } from '@monority/ui/text';
import { Textarea } from '@monority/ui/textarea';
import { Title } from '@monority/ui/title';
import {
  cmdCreateKnowledgeItem,
  cmdCreateOpenQuestion,
  cmdTransitionKnowledgeStatus,
  cmdTransitionOpenQuestion,
} from '../domain/store';
import type {
  KnowledgeCategory,
  KnowledgeStatus,
  MemoryDatabase,
  OpenQuestion,
  Project,
} from '../domain/types';
import { KNOWLEDGE_CATEGORY_LABELS } from '../domain/types';
import type { ProjectTab } from './ResumeView';
import type { SourceInspectionTarget } from './StatusText';
import { formatShortDate, ProvenanceList, StatusText } from './StatusText';

// ---------------------------------------------------------------------------
// Knowledge View
// ---------------------------------------------------------------------------
export function KnowledgeView({
  db,
  project,
  onDbChange,
  onInspectSource,
  onNotify,
}: {
  db: MemoryDatabase;
  project: Project;
  onDbChange: (db: MemoryDatabase) => void;
  onInspectSource: (target: SourceInspectionTarget) => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}) {
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [showCreate, setShowCreate] = useState(false);

  const [category, setCategory] = useState<KnowledgeCategory>('constraint');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [status, setStatus] = useState<'Confirmed' | 'Proposed'>('Confirmed');
  const [sourceId, setSourceId] = useState('');
  const [quote, setQuote] = useState('');

  const isArchived = project.status === 'Archived';
  const items = db.knowledge_items.filter(
    (k) =>
      k.project_id === project.id &&
      !k.deleted_at &&
      (categoryFilter === 'all' || k.category === categoryFilter),
  );
  const projectSources = db.project_sources
    .filter((ps) => ps.project_id === project.id && !ps.deleted_at)
    .map((ps) => db.sources.find((s) => s.id === ps.source_id && !s.deleted_at))
    .filter((s): s is NonNullable<typeof s> => Boolean(s));

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const res = cmdCreateKnowledgeItem(db, {
      project_id: project.id,
      category,
      title,
      body,
      status,
      source_id: sourceId || null,
      quote,
    });
    if (!res.ok) {
      onNotify(res.error.message, 'error');
      return;
    }
    onDbChange(res.data.db);
    setTitle('');
    setBody('');
    setSourceId('');
    setQuote('');
    setShowCreate(false);
    onNotify('Connaissance ajoutée.');
  };

  const handleTransition = (itemId: string, nextStatus: KnowledgeStatus) => {
    const res = cmdTransitionKnowledgeStatus(db, { item_id: itemId, status: nextStatus });
    if (!res.ok) {
      onNotify(res.error.message, 'error');
      return;
    }
    onDbChange(res.data);
    onNotify('Statut mis à jour.');
  };

  const categoryOptions = Object.entries(KNOWLEDGE_CATEGORY_LABELS).map(([k, label]) => ({
    value: k,
    label,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="w-56">
          <Select
            aria-label="Filtrer par catégorie"
            size="sm"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            options={[{ value: 'all', label: 'Toutes les catégories' }, ...categoryOptions]}
          />
        </div>

        {!isArchived && (
          <Button
            type="button"
            size="sm"
            variant="primary"
            onClick={() => setShowCreate((v) => !v)}
            iconLeading={<Plus className="h-3.5 w-3.5" />}
          >
            Ajouter une connaissance
          </Button>
        )}
      </div>

      {showCreate && !isArchived && (
        <Card padding="md">
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="flex items-center justify-between">
              <Title as="h2" size="sm">
                Nouvelle connaissance structurée
              </Title>
              <IconButton label="Fermer le formulaire" size="sm" onClick={() => setShowCreate(false)}>
                <X className="h-4 w-4" />
              </IconButton>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <Select
                label="Catégorie"
                size="sm"
                value={category}
                onChange={(e) => setCategory(e.target.value as KnowledgeCategory)}
                options={categoryOptions}
              />
              <Select
                label="Statut"
                size="sm"
                value={status}
                onChange={(e) => setStatus(e.target.value as 'Confirmed' | 'Proposed')}
                options={[
                  { value: 'Confirmed', label: 'Confirmée (fait établi)' },
                  { value: 'Proposed', label: 'Proposée (à vérifier)' },
                ]}
              />
              <Select
                label="Source (optionnel)"
                size="sm"
                value={sourceId}
                onChange={(e) => setSourceId(e.target.value)}
                options={[
                  { value: '', label: 'Aucune' },
                  ...projectSources.map((s) => ({ value: s.id, label: s.title })),
                ]}
              />
            </div>

            <Input
              label="Titre *"
              size="sm"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex. Plafond budgétaire travaux, Règle de chiffrement…"
            />

            <Textarea
              label="Contenu *"
              size="sm"
              rows={3}
              required
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />

            {sourceId && (
              <Input
                label="Extrait exact de la source (optionnel)"
                size="sm"
                value={quote}
                onChange={(e) => setQuote(e.target.value)}
                inputClassName="font-mono text-xs"
              />
            )}

            <div className="flex justify-end gap-2">
              <Button type="button" size="sm" variant="ghost" onClick={() => setShowCreate(false)}>
                Annuler
              </Button>
              <Button type="submit" size="sm" variant="primary">
                Enregistrer
              </Button>
            </div>
          </form>
        </Card>
      )}

      {items.length === 0 ? (
        <EmptyState
          variant="card"
          title="Aucune connaissance dans cette catégorie"
          description="Ajoutez un fait, une contrainte, une règle ou un risque pour enrichir la mémoire du projet."
        />
      ) : (
        <div className="space-y-3">
          {items.map((k) => {
            const isProposed = k.status === 'Proposed';
            return (
              <Card
                key={k.id}
                padding="md"
                className={
                  isProposed
                    ? 'border-dashed border-[var(--mr-warning-border)] bg-[var(--mr-warning-subtle)]'
                    : undefined
                }
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--mr-text-secondary)]">
                      <StatusText status={k.status} />
                      <span>·</span>
                      <Text.Strong>{KNOWLEDGE_CATEGORY_LABELS[k.category]}</Text.Strong>
                      <span>·</span>
                      <span>{formatShortDate(k.updated_at)}</span>
                    </div>
                    <Title as="h3" size="sm" className="mt-1.5 text-base font-semibold text-[var(--mr-text-primary)]">
                      {k.title}
                    </Title>
                    <Text as="p" size="sm" tone="muted" className="mt-1.5 leading-relaxed">
                      {k.body}
                    </Text>
                  </div>

                  {!isArchived && (
                    <div className="flex shrink-0 items-center gap-1.5">
                      {k.status === 'Proposed' && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="primary"
                            tone="success"
                            onClick={() => handleTransition(k.id, 'Confirmed')}
                            iconLeading={<Check className="h-3.5 w-3.5" />}
                          >
                            Confirmer
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleTransition(k.id, 'Rejected')}
                          >
                            Rejeter
                          </Button>
                        </>
                      )}
                      {k.status === 'Confirmed' && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleTransition(k.id, 'Historical')}
                            iconLeading={<History className="h-3.5 w-3.5" />}
                          >
                            Historique
                          </Button>
                          <IconButton
                            label="Archiver la connaissance"
                            size="sm"
                            onClick={() => handleTransition(k.id, 'Archived')}
                          >
                            <Archive className="h-3.5 w-3.5" />
                          </IconButton>
                        </>
                      )}
                    </div>
                  )}
                </div>

                <ProvenanceList
                  db={db}
                  targetType="knowledge_item"
                  targetId={k.id}
                  onInspectSource={onInspectSource}
                />
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Open Questions View
// ---------------------------------------------------------------------------
export function QuestionsView({
  db,
  project,
  onDbChange,
  onNavigateTab,
  onInspectSource,
  onNotify,
}: {
  db: MemoryDatabase;
  project: Project;
  onDbChange: (db: MemoryDatabase) => void;
  onNavigateTab: (tab: ProjectTab, focusEntityId?: string) => void;
  onInspectSource: (target: SourceInspectionTarget) => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}) {
  const [showCreate, setShowCreate] = useState(false);
  const [question, setQuestion] = useState('');
  const [context, setContext] = useState('');
  const [resolvingQ, setResolvingQ] = useState<OpenQuestion | null>(null);
  const [resolveType, setResolveType] = useState<'none' | 'decision' | 'knowledge_item' | 'document'>('decision');
  const [resolveTargetId, setResolveTargetId] = useState('');

  const isArchived = project.status === 'Archived';
  const questions = db.open_questions.filter((q) => q.project_id === project.id && !q.deleted_at);
  const projectDecisions = db.decisions.filter((d) => d.project_id === project.id && !d.deleted_at);
  const projectKnowledge = db.knowledge_items.filter((k) => k.project_id === project.id && !k.deleted_at);
  const projectDocs = db.documents.filter((d) => d.project_id === project.id && !d.deleted_at);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const res = cmdCreateOpenQuestion(db, { project_id: project.id, question, context });
    if (!res.ok) {
      onNotify(res.error.message, 'error');
      return;
    }
    onDbChange(res.data.db);
    setQuestion('');
    setContext('');
    setShowCreate(false);
    onNotify('Question ouverte enregistrée.');
  };

  const openResolveModal = (q: OpenQuestion) => {
    setResolvingQ(q);
    if (projectDecisions.length > 0) {
      setResolveType('decision');
      setResolveTargetId(projectDecisions[0].id);
    } else if (projectKnowledge.length > 0) {
      setResolveType('knowledge_item');
      setResolveTargetId(projectKnowledge[0].id);
    } else {
      setResolveType('none');
      setResolveTargetId('');
    }
  };

  const handleResolveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolvingQ) return;
    const res = cmdTransitionOpenQuestion(db, {
      question_id: resolvingQ.id,
      status: 'Answered',
      resolved_by_entity_type: resolveType === 'none' ? null : resolveType,
      resolved_by_entity_id: resolveType === 'none' ? null : resolveTargetId || null,
    });
    if (!res.ok) {
      onNotify(res.error.message, 'error');
      return;
    }
    onDbChange(res.data);
    setResolvingQ(null);
    onNotify('Question marquée comme résolue.');
  };

  const handleQuickStatus = (qId: string, nextStatus: 'Open' | 'Deferred' | 'Dismissed') => {
    const res = cmdTransitionOpenQuestion(db, { question_id: qId, status: nextStatus });
    if (!res.ok) {
      onNotify(res.error.message, 'error');
      return;
    }
    onDbChange(res.data);
    onNotify('Statut de la question mis à jour.');
  };

  const getResolvedLabel = (q: OpenQuestion): { label: string; tab: ProjectTab } | null => {
    if (!q.resolved_by_entity_type || !q.resolved_by_entity_id) return null;
    if (q.resolved_by_entity_type === 'decision') {
      const d = db.decisions.find((x) => x.id === q.resolved_by_entity_id);
      return d ? { label: `Décision : ${d.choice}`, tab: 'decisions' } : null;
    }
    if (q.resolved_by_entity_type === 'knowledge_item') {
      const k = db.knowledge_items.find((x) => x.id === q.resolved_by_entity_id);
      return k ? { label: `Connaissance : ${k.title}`, tab: 'knowledge' } : null;
    }
    const doc = db.documents.find((x) => x.id === q.resolved_by_entity_id);
    return doc ? { label: `Document : ${doc.title}`, tab: 'documents' } : null;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Text size="xs" tone="muted">
          {questions.filter((q) => q.status === 'Open').length} ouverte(s) ·{' '}
          {questions.filter((q) => q.status === 'Answered').length} résolue(s)
        </Text>
        {!isArchived && (
          <Button
            type="button"
            size="sm"
            variant="primary"
            onClick={() => setShowCreate((v) => !v)}
            iconLeading={<Plus className="h-3.5 w-3.5" />}
          >
            Nouvelle question ouverte
          </Button>
        )}
      </div>

      {showCreate && !isArchived && (
        <Card padding="md">
          <form onSubmit={handleCreate} className="space-y-3">
            <Input
              label="Question *"
              size="sm"
              required
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Quel point reste à arbitrer ou clarifier ?"
            />
            <Textarea
              label="Contexte (optionnel)"
              size="sm"
              rows={2}
              value={context}
              onChange={(e) => setContext(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" size="sm" variant="ghost" onClick={() => setShowCreate(false)}>
                Annuler
              </Button>
              <Button type="submit" size="sm" variant="primary">
                Ajouter
              </Button>
            </div>
          </form>
        </Card>
      )}

      {questions.length === 0 ? (
        <EmptyState
          variant="card"
          title="Aucune question enregistrée pour ce projet"
          description="Consignez les points à arbitrer ou à clarifier pour garder une trace claire des zones d’incertitude."
        />
      ) : (
        <div className="space-y-3">
          {questions.map((q) => {
            const resolved = getResolvedLabel(q);
            return (
              <Card key={q.id} padding="md">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs text-[var(--mr-text-secondary)]">
                      <StatusText status={q.status} />
                      <span>·</span>
                      <span>{formatShortDate(q.updated_at)}</span>
                    </div>
                    <Title as="h3" size="sm" className="mt-1.5 text-base font-semibold text-[var(--mr-text-primary)]">
                      {q.question}
                    </Title>
                    {q.context && (
                      <Text as="p" size="sm" tone="muted" className="mt-1">
                        {q.context}
                      </Text>
                    )}
                    {resolved && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => onNavigateTab(resolved.tab, q.resolved_by_entity_id ?? undefined)}
                        iconLeading={<Link2 className="h-3.5 w-3.5 text-[var(--mr-success-text)]" />}
                        className="mt-2 h-auto px-1.5 py-0.5 text-xs text-[var(--mr-success-text)]"
                      >
                        Résolue par · {resolved.label}
                      </Button>
                    )}
                  </div>

                  {!isArchived && (
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      {q.status === 'Open' && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="primary"
                            tone="success"
                            onClick={() => openResolveModal(q)}
                            iconLeading={<Check className="h-3.5 w-3.5" />}
                          >
                            Résoudre
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleQuickStatus(q.id, 'Deferred')}
                            iconLeading={<Clock className="h-3.5 w-3.5" />}
                          >
                            Différer
                          </Button>
                          <IconButton
                            label="Écarter la question"
                            size="sm"
                            onClick={() => handleQuickStatus(q.id, 'Dismissed')}
                          >
                            <XCircle className="h-3.5 w-3.5" />
                          </IconButton>
                        </>
                      )}
                      {q.status !== 'Open' && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleQuickStatus(q.id, 'Open')}
                          iconLeading={<RotateCcw className="h-3.5 w-3.5" />}
                        >
                          Rouvrir
                        </Button>
                      )}
                    </div>
                  )}
                </div>

                <ProvenanceList
                  db={db}
                  targetType="open_question"
                  targetId={q.id}
                  onInspectSource={onInspectSource}
                />
              </Card>
            );
          })}
        </div>
      )}

      {/* Resolve Modal */}
      <Modal
        open={Boolean(resolvingQ)}
        onOpenChange={(open) => {
          if (!open) setResolvingQ(null);
        }}
        title="Résoudre la question"
        description={resolvingQ?.question}
        footer={
          <>
            <Button type="button" size="sm" variant="ghost" onClick={() => setResolvingQ(null)}>
              Annuler
            </Button>
            <Button
              type="submit"
              form="question-resolve-form"
              size="sm"
              variant="primary"
              tone="success"
            >
              Marquer résolue
            </Button>
          </>
        }
      >
        <form id="question-resolve-form" onSubmit={handleResolveSubmit} className="space-y-4">
          <Select
            label="Relier la réponse à un élément du projet (recommandé)"
            size="sm"
            value={resolveType}
            onChange={(e) => {
              const val = e.target.value as 'none' | 'decision' | 'knowledge_item' | 'document';
              setResolveType(val);
              if (val === 'decision') setResolveTargetId(projectDecisions[0]?.id ?? '');
              else if (val === 'knowledge_item') setResolveTargetId(projectKnowledge[0]?.id ?? '');
              else if (val === 'document') setResolveTargetId(projectDocs[0]?.id ?? '');
              else setResolveTargetId('');
            }}
            options={[
              { value: 'decision', label: `Une décision (${projectDecisions.length})` },
              { value: 'knowledge_item', label: `Une connaissance (${projectKnowledge.length})` },
              { value: 'document', label: `Un document (${projectDocs.length})` },
              { value: 'none', label: 'Marquer résolue sans lien spécifique' },
            ]}
          />
          {resolveType !== 'none' && (
            <Select
              label="Élément cible"
              size="sm"
              value={resolveTargetId}
              onChange={(e) => setResolveTargetId(e.target.value)}
              options={
                resolveType === 'decision'
                  ? projectDecisions.map((d) => ({
                      value: d.id,
                      label: `${d.question} → ${d.choice}`,
                    }))
                  : resolveType === 'knowledge_item'
                    ? projectKnowledge.map((k) => ({ value: k.id, label: k.title }))
                    : projectDocs.map((doc) => ({ value: doc.id, label: doc.title }))
              }
            />
          )}
        </form>
      </Modal>
    </div>
  );
}
