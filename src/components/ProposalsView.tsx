import { useState } from 'react';
import {
  Check,
  Clock,
  Edit3,
  FolderGit2,
  Link2,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { Button } from '@monority/ui/button';
import { Card } from '@monority/ui/card';
import { EmptyState } from '@monority/ui/empty-state';
import { IconButton } from '@monority/ui/icon-button';
import { Input } from '@monority/ui/input';
import { SegmentedControl } from '@monority/ui/segmented-control';
import { Select } from '@monority/ui/select';
import { Text } from '@monority/ui/text';
import { Textarea } from '@monority/ui/textarea';
import { Title } from '@monority/ui/title';
import { cmdAcceptAIProposal, cmdReviewAIProposalStatus } from '../domain/store';
import type {
  AIProposal,
  KnowledgeCategory,
  MemoryDatabase,
} from '../domain/types';
import { KNOWLEDGE_CATEGORY_LABELS } from '../domain/types';
import type { SourceInspectionTarget } from './StatusText';
import { formatDateTime, StatusText } from './StatusText';

type ProposalFilter = 'pending' | 'deferred' | 'history';

const TASK_LABELS: Record<AIProposal['task_type'], string> = {
  extract_decision: 'Décision proposée',
  extract_knowledge: 'Connaissance proposée',
  extract_open_question: 'Question ouverte proposée',
  classify_source: 'Classement projet proposé',
};

export function ProposalsView({
  db,
  scopeProjectId,
  onDbChange,
  onInspectSource,
  onNotify,
}: {
  db: MemoryDatabase;
  scopeProjectId?: string | null;
  onDbChange: (db: MemoryDatabase) => void;
  onInspectSource: (target: SourceInspectionTarget) => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}) {
  const [filter, setFilter] = useState<ProposalFilter>('pending');
  const [projectOverrides, setProjectOverrides] = useState<Record<string, string>>({});
  const [editingId, setEditingId] = useState<string | null>(null);

  // Edit-before-accept fields
  const [editQuestion, setEditQuestion] = useState('');
  const [editChoice, setEditChoice] = useState('');
  const [editContext, setEditContext] = useState('');
  const [editReasoning, setEditReasoning] = useState('');
  const [editCategory, setEditCategory] = useState<KnowledgeCategory>('constraint');
  const [editTitle, setEditTitle] = useState('');
  const [editBody, setEditBody] = useState('');

  const activeProjects = db.projects.filter((p) => !p.deleted_at && p.status !== 'Archived');

  const scopedProposals = db.ai_proposals.filter((p) => {
    if (p.deleted_at) return false;
    if (scopeProjectId && p.project_id !== scopeProjectId) return false;
    return true;
  });

  const filtered = scopedProposals.filter((p) => {
    if (filter === 'pending') return p.status === 'Proposed';
    if (filter === 'deferred') return p.status === 'Deferred';
    return p.status === 'Accepted' || p.status === 'Rejected';
  });

  const pendingCount = scopedProposals.filter((p) => p.status === 'Proposed').length;
  const deferredCount = scopedProposals.filter((p) => p.status === 'Deferred').length;

  const getTargetProjectId = (p: AIProposal): string => {
    if (projectOverrides[p.id]) return projectOverrides[p.id];
    if (p.project_id) return p.project_id;
    return activeProjects[0]?.id ?? '';
  };

  const startEditing = (p: AIProposal) => {
    setEditingId(p.id);
    const c = p.content_json;
    if (c.kind === 'decision') {
      setEditQuestion(c.question);
      setEditChoice(c.choice);
      setEditContext(c.context ?? '');
      setEditReasoning(c.reasoning ?? '');
    } else if (c.kind === 'knowledge_item') {
      setEditCategory(c.category);
      setEditTitle(c.title);
      setEditBody(c.body);
    } else if (c.kind === 'open_question') {
      setEditQuestion(c.question);
      setEditContext(c.context ?? '');
    }
  };

  const handleAccept = (p: AIProposal, withEdits = false) => {
    const targetPid = p.content_json.kind === 'classification' ? null : getTargetProjectId(p);
    const overrides = withEdits
      ? p.content_json.kind === 'decision'
        ? {
            question: editQuestion,
            choice: editChoice,
            context: editContext || null,
            reasoning: editReasoning || null,
          }
        : p.content_json.kind === 'knowledge_item'
          ? {
              category: editCategory,
              title: editTitle,
              body: editBody,
            }
          : p.content_json.kind === 'open_question'
            ? {
                question: editQuestion,
                context: editContext || null,
              }
            : undefined
      : undefined;

    const res = cmdAcceptAIProposal(db, {
      proposal_id: p.id,
      target_project_id: targetPid || null,
      overrides,
    });
    if (!res.ok) {
      onNotify(res.error.message, 'error');
      return;
    }
    onDbChange(res.data.db);
    setEditingId(null);
    onNotify('Proposition validée et ajoutée à la mémoire avec sa source vérifiée.');
  };

  const handleReviewStatus = (
    pId: string,
    status: 'Rejected' | 'Deferred' | 'Proposed',
  ) => {
    const res = cmdReviewAIProposalStatus(db, { proposal_id: pId, status });
    if (!res.ok) {
      onNotify(res.error.message, 'error');
      return;
    }
    onDbChange(res.data);
    setEditingId(null);
    onNotify(
      status === 'Rejected'
        ? 'Proposition rejetée.'
        : status === 'Deferred'
          ? 'Proposition différée.'
          : 'Proposition remise en attente de validation.',
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Title as="h1" size="lg">
            Propositions IA à valider
          </Title>
          <Text as="p" size="sm" tone="muted" className="mt-1">
            Rien n’entre dans votre mémoire validée sans votre accord explicite. Chaque proposition pointe vers son extrait exact dans la source.
          </Text>
        </div>

        <SegmentedControl
          size="sm"
          value={filter}
          onChange={(v) => setFilter(v as ProposalFilter)}
          options={[
            { value: 'pending', label: `À valider (${pendingCount})` },
            { value: 'deferred', label: `Différées (${deferredCount})` },
            { value: 'history', label: 'Historique' },
          ]}
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          variant="card"
          icon={<Sparkles className="h-6 w-6" />}
          title={
            filter === 'pending'
              ? 'Aucune proposition IA en attente'
              : filter === 'deferred'
                ? 'Aucune proposition différée'
                : 'Aucune proposition traitée pour le moment'
          }
          description="Lancez « Analyser avec l’IA » depuis la boîte de réception ou depuis l’onglet Sources d’un projet pour extraire des candidats sourcés."
        />
      ) : (
        <div className="space-y-4">
          {filtered.map((p) => {
            const refs = db.ai_proposal_source_refs.filter((r) => r.proposal_id === p.id);
            const src = p.source_id ? db.sources.find((s) => s.id === p.source_id) : undefined;
            const isPending = p.status === 'Proposed';
            const isReviewable = p.status === 'Proposed' || p.status === 'Deferred';
            const isEditing = editingId === p.id;
            const content = p.content_json;

            return (
              <Card
                key={p.id}
                padding="md"
                className={
                  isPending
                    ? 'border-dashed border-[var(--mr-warning-border)] bg-[var(--mr-warning-subtle)]'
                    : undefined
                }
              >
                {/* Metadata Header */}
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--mr-text-secondary)]">
                    <StatusText status={p.status} />
                    <span>·</span>
                    <Text.Strong>{TASK_LABELS[p.task_type]}</Text.Strong>
                    <span>·</span>
                    <span className="font-mono text-[11px]">{p.model}</span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">{formatDateTime(p.generated_at)}</span>
                  </div>

                  {isReviewable && !isEditing && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        tone="success"
                        onClick={() => handleAccept(p, false)}
                        iconLeading={<Check className="h-3.5 w-3.5" />}
                      >
                        Accepter & valider
                      </Button>
                      {content.kind !== 'classification' && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => startEditing(p)}
                          iconLeading={<Edit3 className="h-3.5 w-3.5" />}
                        >
                          Modifier
                        </Button>
                      )}
                      {p.status === 'Proposed' ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleReviewStatus(p.id, 'Deferred')}
                          iconLeading={<Clock className="h-3.5 w-3.5" />}
                        >
                          Différer
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleReviewStatus(p.id, 'Proposed')}
                          iconLeading={<RotateCcw className="h-3.5 w-3.5" />}
                        >
                          Remettre en attente
                        </Button>
                      )}
                      <IconButton
                        label="Rejeter la proposition"
                        size="sm"
                        tone="danger"
                        onClick={() => handleReviewStatus(p.id, 'Rejected')}
                      >
                        <XCircle className="h-3.5 w-3.5" />
                      </IconButton>
                    </div>
                  )}
                </div>

                {/* Proposal Content OR Inline Edit Form */}
                {isEditing ? (
                  <Card padding="sm" variant="sunken" className="mt-4 space-y-3">
                    {content.kind === 'decision' && (
                      <>
                        <Input
                          label="Question tranchée"
                          size="sm"
                          value={editQuestion}
                          onChange={(e) => setEditQuestion(e.target.value)}
                        />
                        <Input
                          label="Choix retenu"
                          size="sm"
                          value={editChoice}
                          onChange={(e) => setEditChoice(e.target.value)}
                        />
                        <Textarea
                          label="Raisonnement"
                          size="sm"
                          rows={2}
                          value={editReasoning}
                          onChange={(e) => setEditReasoning(e.target.value)}
                        />
                      </>
                    )}

                    {content.kind === 'knowledge_item' && (
                      <>
                        <Select
                          label="Catégorie"
                          size="sm"
                          value={editCategory}
                          onChange={(e) => setEditCategory(e.target.value as KnowledgeCategory)}
                          options={Object.entries(KNOWLEDGE_CATEGORY_LABELS).map(([k, lbl]) => ({
                            value: k,
                            label: lbl,
                          }))}
                        />
                        <Input
                          label="Titre"
                          size="sm"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                        />
                        <Textarea
                          label="Contenu"
                          size="sm"
                          rows={2}
                          value={editBody}
                          onChange={(e) => setEditBody(e.target.value)}
                        />
                      </>
                    )}

                    {content.kind === 'open_question' && (
                      <>
                        <Input
                          label="Question"
                          size="sm"
                          value={editQuestion}
                          onChange={(e) => setEditQuestion(e.target.value)}
                        />
                        <Textarea
                          label="Contexte"
                          size="sm"
                          rows={2}
                          value={editContext}
                          onChange={(e) => setEditContext(e.target.value)}
                        />
                      </>
                    )}

                    <div className="flex justify-end gap-2 pt-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setEditingId(null)}
                        iconLeading={<X className="h-3.5 w-3.5" />}
                      >
                        Annuler
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        tone="success"
                        onClick={() => handleAccept(p, true)}
                        iconLeading={<Check className="h-3.5 w-3.5" />}
                      >
                        Valider avec ces modifications
                      </Button>
                    </div>
                  </Card>
                ) : (
                  <div className="mt-3">
                    {content.kind === 'decision' && (
                      <>
                        <Title as="h3" size="sm" className="text-base font-semibold text-[var(--mr-text-primary)]">
                          {content.question}
                        </Title>
                        <Text as="p" size="sm" className="mt-1">
                          <Text.Strong>Choix proposé : </Text.Strong>
                          {content.choice}
                        </Text>
                        {content.reasoning && (
                          <Text as="p" size="xs" tone="muted" className="mt-1 leading-relaxed">
                            {content.reasoning}
                          </Text>
                        )}
                      </>
                    )}

                    {content.kind === 'knowledge_item' && (
                      <>
                        <Text as="div" size="xs" tone="muted" className="font-medium">
                          Catégorie : {KNOWLEDGE_CATEGORY_LABELS[content.category]}
                        </Text>
                        <Title as="h3" size="sm" className="mt-0.5 text-base font-semibold text-[var(--mr-text-primary)]">
                          {content.title}
                        </Title>
                        <Text as="p" size="sm" tone="muted" className="mt-1 leading-relaxed">
                          {content.body}
                        </Text>
                      </>
                    )}

                    {content.kind === 'open_question' && (
                      <>
                        <Title as="h3" size="sm" className="text-base font-semibold text-[var(--mr-text-primary)]">
                          {content.question}
                        </Title>
                        {content.context && (
                          <Text as="p" size="xs" tone="muted" className="mt-1 leading-relaxed">
                            {content.context}
                          </Text>
                        )}
                      </>
                    )}

                    {content.kind === 'classification' && (
                      <div className="space-y-1.5">
                        <div className="text-sm font-semibold text-[var(--mr-text-primary)]">
                          Rattacher « {src?.title ?? 'Source'} » aux projets suivants :
                        </div>
                        <ul className="space-y-1 text-xs text-[var(--mr-text-secondary)]">
                          {content.suggested_projects.map((sp) => (
                            <li key={sp.project_id} className="flex flex-wrap items-baseline gap-2">
                              <Text.Strong>{sp.project_name}</Text.Strong>
                              <span className="font-mono tabular-nums">
                                ({Math.round(sp.confidence * 100)} %)
                              </span>
                              <span>— {sp.rationale}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {/* Target Project Selector */}
                {isReviewable && content.kind !== 'classification' && activeProjects.length > 0 && (
                  <div className="mt-3.5 flex flex-wrap items-center gap-2 text-xs text-[var(--mr-text-secondary)]">
                    <FolderGit2 className="h-3.5 w-3.5 text-[var(--mr-text-tertiary)]" />
                    <span>Projet de destination :</span>
                    <div className="w-56">
                      <Select
                        aria-label="Projet de destination"
                        size="sm"
                        value={getTargetProjectId(p)}
                        onChange={(e) =>
                          setProjectOverrides((prev) => ({ ...prev, [p.id]: e.target.value }))
                        }
                        options={activeProjects.map((proj) => ({ value: proj.id, label: proj.name }))}
                      />
                    </div>
                  </div>
                )}

                {/* Deterministically Anchored Citations */}
                {refs.length > 0 && (
                  <div className="mt-3.5 flex flex-col gap-1.5 border-t border-[var(--mr-warning-border)] pt-3">
                    {refs.map((ref) => {
                      if (ref.source_purged || !ref.source_id) {
                        return (
                          <div
                            key={ref.id}
                            className="flex items-center gap-1.5 text-xs text-[var(--mr-text-secondary)]"
                          >
                            <ShieldAlert className="h-3.5 w-3.5 text-[var(--mr-warning-text)]" />
                            <span>Extrait purgé avec sa source d’origine</span>
                          </div>
                        );
                      }
                      const refSrc = db.sources.find((s) => s.id === ref.source_id);
                      return (
                        <Button variant="ghost"
                          key={ref.id}
                          type="button"
                          onClick={() =>
                            onInspectSource({
                              sourceId: ref.source_id,
                              sourceChunkId: ref.source_chunk_id,
                              quote: ref.quote,
                              charStart: ref.char_start,
                              charEnd: ref.char_end,
                            })
                          }
                          className="group flex items-start gap-2 text-left text-xs text-[var(--mr-text-secondary)] transition-colors hover:text-[var(--mr-accent-text)]"
                        >
                          <Link2 className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-70 group-hover:text-[var(--mr-accent-text)]" />
                          <span className="leading-relaxed">
                            <span className="font-medium text-[var(--mr-text-primary)] group-hover:text-[var(--mr-accent-text)]">
                              {refSrc?.title ?? 'Source'}
                            </span>
                            {ref.quote && (
                              <span className="ml-1.5 italic text-[var(--mr-text-secondary)]">
                                « {ref.quote} »
                              </span>
                            )}
                            {ref.char_start !== null && ref.char_end !== null && (
                              <span className="ml-1.5 font-mono text-[11px] tabular-nums text-[var(--mr-success-text)]">
                                · ancré ({ref.char_start}–{ref.char_end})
                              </span>
                            )}
                          </span>
                        </Button>
                      );
                    })}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
