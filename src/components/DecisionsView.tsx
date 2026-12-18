import React, { useState } from 'react';
import {
  Archive,
  ArrowUpRight,
  Check,
  Edit3,
  GitBranch,
  History,
  Plus,
  X,
  XCircle,
} from 'lucide-react';
import { Button } from '@monority/ui/button';
import { Callout } from '@monority/ui/callout';
import { Card } from '@monority/ui/card';
import { EmptyState } from '@monority/ui/empty-state';
import { IconButton } from '@monority/ui/icon-button';
import { Input } from '@monority/ui/input';
import { Modal } from '@monority/ui/modal';
import { SegmentedControl } from '@monority/ui/segmented-control';
import { Select } from '@monority/ui/select';
import { Text } from '@monority/ui/text';
import { Textarea } from '@monority/ui/textarea';
import { Title } from '@monority/ui/title';
import {
  cmdCreateDecision,
  cmdSupersedeDecision,
  cmdTransitionDecisionStatus,
  cmdUpdateDecision,
  cmdValidateDecision,
} from '../domain/store';
import type { Decision, MemoryDatabase, Project } from '../domain/types';
import type { SourceInspectionTarget } from './StatusText';
import { formatDateTime, formatShortDate, ProvenanceList, StatusText } from './StatusText';

type FilterMode = 'active' | 'proposed' | 'superseded' | 'all';

export function DecisionsView({
  db,
  project,
  focusDecisionId,
  onDbChange,
  onInspectSource,
  onNotify,
}: {
  db: MemoryDatabase;
  project: Project;
  focusDecisionId?: string | null;
  onDbChange: (db: MemoryDatabase) => void;
  onInspectSource: (target: SourceInspectionTarget) => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}) {
  const [filter, setFilter] = useState<FilterMode>('active');
  const [showCreate, setShowCreate] = useState(false);

  // Create form state
  const [question, setQuestion] = useState('');
  const [choice, setChoice] = useState('');
  const [context, setContext] = useState('');
  const [reasoning, setReasoning] = useState('');
  const [alternativesText, setAlternativesText] = useState('');
  const [consequencesText, setConsequencesText] = useState('');
  const [initialStatus, setInitialStatus] = useState<'Proposed' | 'Validated'>('Validated');
  const [sourceId, setSourceId] = useState('');
  const [quote, setQuote] = useState('');

  // Revision modal state
  const [editingDecision, setEditingDecision] = useState<Decision | null>(null);
  const [editQuestion, setEditQuestion] = useState('');
  const [editChoice, setEditChoice] = useState('');
  const [editContext, setEditContext] = useState('');
  const [editReasoning, setEditReasoning] = useState('');
  const [editReason, setEditReason] = useState('');

  // Supersede modal state
  const [supersedingDecision, setSupersedingDecision] = useState<Decision | null>(null);
  const [supQuestion, setSupQuestion] = useState('');
  const [supChoice, setSupChoice] = useState('');
  const [supReasoning, setSupReasoning] = useState('');

  // Expanded revision history
  const [expandedHistoryIds, setExpandedHistoryIds] = useState<Record<string, boolean>>({});

  const isArchived = project.status === 'Archived';

  const projectDecisions = db.decisions.filter(
    (d) => d.project_id === project.id && !d.deleted_at,
  );
  const projectSources = db.project_sources
    .filter((ps) => ps.project_id === project.id && !ps.deleted_at)
    .map((ps) => db.sources.find((s) => s.id === ps.source_id && !s.deleted_at))
    .filter((s): s is NonNullable<typeof s> => Boolean(s));

  const filtered = projectDecisions.filter((d) => {
    if (filter === 'active') return d.status === 'Validated' || d.status === 'Proposed';
    if (filter === 'proposed') return d.status === 'Proposed';
    if (filter === 'superseded') return d.status === 'Superseded' || d.status === 'Archived' || d.status === 'Rejected';
    return true;
  });

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const res = cmdCreateDecision(db, {
      project_id: project.id,
      question,
      choice,
      context,
      reasoning,
      alternatives: alternativesText.split('\n').filter((l) => l.trim()),
      consequences: consequencesText.split('\n').filter((l) => l.trim()),
      status: initialStatus,
      source_id: sourceId || null,
      quote,
    });
    if (!res.ok) {
      onNotify(res.error.message, 'error');
      return;
    }
    onDbChange(res.data.db);
    setQuestion('');
    setChoice('');
    setContext('');
    setReasoning('');
    setAlternativesText('');
    setConsequencesText('');
    setSourceId('');
    setQuote('');
    setShowCreate(false);
    onNotify(
      initialStatus === 'Validated'
        ? 'Décision validée et enregistrée.'
        : 'Proposition de décision créée.',
    );
  };

  const handleValidate = (decisionId: string) => {
    const res = cmdValidateDecision(db, { decision_id: decisionId });
    if (!res.ok) {
      onNotify(res.error.message, 'error');
      return;
    }
    onDbChange(res.data);
    onNotify('Décision validée.');
  };

  const openEdit = (d: Decision) => {
    setEditingDecision(d);
    setEditQuestion(d.question);
    setEditChoice(d.choice);
    setEditContext(d.context ?? '');
    setEditReasoning(d.reasoning ?? '');
    setEditReason('');
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDecision) return;
    const res = cmdUpdateDecision(db, {
      decision_id: editingDecision.id,
      question: editQuestion,
      choice: editChoice,
      context: editContext || null,
      reasoning: editReasoning || null,
      alternatives: editingDecision.alternatives,
      consequences: editingDecision.consequences,
      change_reason: editReason || 'Précision de la décision',
    });
    if (!res.ok) {
      onNotify(res.error.message, 'error');
      return;
    }
    onDbChange(res.data);
    setEditingDecision(null);
    onNotify('Nouvelle révision enregistrée (historique conservé).');
  };

  const openSupersede = (d: Decision) => {
    setSupersedingDecision(d);
    setSupQuestion(d.question);
    setSupChoice('');
    setSupReasoning('');
  };

  const handleSupersedeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!supersedingDecision) return;
    const res = cmdSupersedeDecision(db, {
      old_decision_id: supersedingDecision.id,
      question: supQuestion,
      choice: supChoice,
      reasoning: supReasoning,
    });
    if (!res.ok) {
      onNotify(res.error.message, 'error');
      return;
    }
    onDbChange(res.data.db);
    setSupersedingDecision(null);
    onNotify('Décision remplacée : lien de remplacement créé.');
  };

  const handleTransition = (decisionId: string, status: 'Rejected' | 'Archived') => {
    const res = cmdTransitionDecisionStatus(db, { decision_id: decisionId, status });
    if (!res.ok) {
      onNotify(res.error.message, 'error');
      return;
    }
    onDbChange(res.data);
    onNotify(status === 'Rejected' ? 'Proposition rejetée.' : 'Décision archivée.');
  };

  const findReplacementFor = (oldId: string): Decision | undefined => {
    const rel = db.relations.find(
      (r) => !r.deleted_at && r.type === 'supersedes' && r.to_id === oldId,
    );
    if (!rel) return undefined;
    return db.decisions.find((d) => d.id === rel.from_id);
  };

  const findSupersededBy = (newId: string): Decision | undefined => {
    const rel = db.relations.find(
      (r) => !r.deleted_at && r.type === 'supersedes' && r.from_id === newId,
    );
    if (!rel) return undefined;
    return db.decisions.find((d) => d.id === rel.to_id);
  };

  return (
    <div className="space-y-6">
      {/* Header & Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <SegmentedControl
          size="sm"
          value={filter}
          onChange={(val) => setFilter(val as FilterMode)}
          options={[
            { value: 'active', label: 'Actives' },
            { value: 'proposed', label: 'Proposées' },
            { value: 'superseded', label: 'Historique' },
            { value: 'all', label: 'Toutes' },
          ]}
        />

        {!isArchived && (
          <Button
            type="button"
            size="sm"
            variant="primary"
            onClick={() => setShowCreate((v) => !v)}
            iconLeading={<Plus className="h-3.5 w-3.5" />}
          >
            Nouvelle décision
          </Button>
        )}
      </div>

      {/* Create Decision Form */}
      {showCreate && !isArchived && (
        <Card padding="md">
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="flex items-center justify-between">
              <Title as="h2" size="sm">
                Enregistrer une décision
              </Title>
              <IconButton label="Fermer le formulaire" size="sm" onClick={() => setShowCreate(false)}>
                <X className="h-4 w-4" />
              </IconButton>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Question tranchée *"
                size="sm"
                required
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ex. Quel type d’isolant retenir pour les rampants ?"
              />
              <Input
                label="Choix retenu *"
                size="sm"
                required
                value={choice}
                onChange={(e) => setChoice(e.target.value)}
                placeholder="Ex. Laine de bois 240 mm (R = 6,3)"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Textarea
                label="Contexte (optionnel)"
                size="sm"
                rows={2}
                value={context}
                onChange={(e) => setContext(e.target.value)}
              />
              <Textarea
                label="Raisonnement / Pourquoi ce choix ?"
                size="sm"
                rows={2}
                value={reasoning}
                onChange={(e) => setReasoning(e.target.value)}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Textarea
                label="Alternatives écartées (1 par ligne)"
                size="sm"
                rows={2}
                value={alternativesText}
                onChange={(e) => setAlternativesText(e.target.value)}
              />
              <Textarea
                label="Conséquences / impacts (1 par ligne)"
                size="sm"
                rows={2}
                value={consequencesText}
                onChange={(e) => setConsequencesText(e.target.value)}
              />
            </div>

            <div className="grid gap-4 pt-4 sm:grid-cols-3 border-t border-[var(--mr-border-subtle)]">
              <Select
                label="Statut initial"
                size="sm"
                value={initialStatus}
                onChange={(e) => setInitialStatus(e.target.value as 'Proposed' | 'Validated')}
                options={[
                  { value: 'Validated', label: 'Validée (décision actée)' },
                  { value: 'Proposed', label: 'Proposée (à confirmer)' },
                ]}
              />
              <Select
                label="Source justificative (optionnel)"
                size="sm"
                value={sourceId}
                onChange={(e) => setSourceId(e.target.value)}
                options={[
                  { value: '', label: 'Aucune source' },
                  ...projectSources.map((s) => ({ value: s.id, label: s.title })),
                ]}
              />
              <Input
                label="Extrait exact de la source"
                size="sm"
                value={quote}
                disabled={!sourceId}
                onChange={(e) => setQuote(e.target.value)}
                placeholder="Phrase exacte issue de la source"
                inputClassName="font-mono text-xs"
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              <Button type="button" size="sm" variant="ghost" onClick={() => setShowCreate(false)}>
                Annuler
              </Button>
              <Button type="submit" size="sm" variant="primary">
                Enregistrer la décision
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Decision List */}
      {filtered.length === 0 ? (
        <EmptyState
          variant="card"
          title="Aucune décision dans cette vue"
          description="Changez de filtre ou enregistrez une nouvelle décision pour documenter les arbitrages du projet."
        />
      ) : (
        <div className="space-y-4">
          {filtered.map((d) => {
            const isProposed = d.status === 'Proposed';
            const isSuperseded = d.status === 'Superseded';
            const isFocused = focusDecisionId === d.id;
            const revisions = db.decision_revisions
              .filter((r) => r.decision_id === d.id)
              .sort((a, b) => b.revision_number - a.revision_number);
            const replacedBy = isSuperseded ? findReplacementFor(d.id) : undefined;
            const supersedesOld = findSupersededBy(d.id);
            const historyOpen = Boolean(expandedHistoryIds[d.id]);

            return (
              <Card
                key={d.id}
                padding="md"
                className={
                  isProposed
                    ? 'border-dashed border-[var(--mr-warning-border)] bg-[var(--mr-warning-subtle)]'
                    : isFocused
                      ? 'border-[var(--mr-accent-border)]'
                      : undefined
                }
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--mr-text-secondary)]">
                      <StatusText status={d.status} />
                      <span>·</span>
                      <span className="font-mono tabular-nums">rév. {d.entity_revision}</span>
                      <span>·</span>
                      <span>{formatShortDate(d.updated_at)}</span>
                      {supersedesOld && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1 text-[var(--mr-accent-text)]">
                            <GitBranch className="h-3 w-3" />
                            Remplace : « {supersedesOld.choice} »
                          </span>
                        </>
                      )}
                    </div>
                    <Title as="h3" size="sm"
                      className={`mt-1.5 text-base font-semibold ${
                        isSuperseded
                          ? 'text-[var(--mr-text-secondary)] line-through'
                          : 'text-[var(--mr-text-primary)]'
                      }`}
                    >
                      {d.question}
                    </Title>
                    <Text as="p" size="sm" className="mt-1.5">
                      <Text.Strong>Choix : </Text.Strong>
                      {d.choice}
                    </Text>
                  </div>

                  {/* Actions */}
                  {!isArchived && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isProposed && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="primary"
                            tone="success"
                            onClick={() => handleValidate(d.id)}
                            iconLeading={<Check className="h-3.5 w-3.5" />}
                          >
                            Valider
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleTransition(d.id, 'Rejected')}
                            iconLeading={<XCircle className="h-3.5 w-3.5" />}
                          >
                            Rejeter
                          </Button>
                        </>
                      )}
                      {d.status === 'Validated' && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => openEdit(d)}
                            iconLeading={<Edit3 className="h-3.5 w-3.5" />}
                          >
                            Réviser
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => openSupersede(d)}
                            iconLeading={<GitBranch className="h-3.5 w-3.5" />}
                          >
                            Remplacer
                          </Button>
                          <IconButton
                            label="Archiver la décision"
                            size="sm"
                            onClick={() => handleTransition(d.id, 'Archived')}
                          >
                            <Archive className="h-3.5 w-3.5" />
                          </IconButton>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {replacedBy && (
                  <div className="mt-3">
                    <Callout
                      tone="neutral"
                      size="sm"
                      variant="sunken"
                      icon={<ArrowUpRight className="h-3.5 w-3.5" />}
                      description={
                        <>
                          Remplacée par : <strong className="font-medium">{replacedBy.choice}</strong>
                        </>
                      }
                    />
                  </div>
                )}

                {(d.context || d.reasoning || d.alternatives.length > 0 || d.consequences.length > 0) && (
                  <div className="mt-3.5 grid gap-3 pt-3.5 text-xs sm:grid-cols-2 border-t border-[var(--mr-border-subtle)]">
                    {d.context && (
                      <div>
                        <Text as="div" size="xs" tone="muted" className="font-medium">
                          Contexte
                        </Text>
                        <Text as="p" size="xs" className="mt-0.5 leading-relaxed">
                          {d.context}
                        </Text>
                      </div>
                    )}
                    {d.reasoning && (
                      <div>
                        <Text as="div" size="xs" tone="muted" className="font-medium">
                          Raisonnement
                        </Text>
                        <Text as="p" size="xs" className="mt-0.5 leading-relaxed">
                          {d.reasoning}
                        </Text>
                      </div>
                    )}
                    {d.alternatives.length > 0 && (
                      <div>
                        <Text as="div" size="xs" tone="muted" className="font-medium">
                          Alternatives écartées
                        </Text>
                        <ul className="mt-0.5 list-disc space-y-0.5 pl-4 text-[var(--mr-text-secondary)]">
                          {d.alternatives.map((a, idx) => (
                            <li key={idx}>{a}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {d.consequences.length > 0 && (
                      <div>
                        <Text as="div" size="xs" tone="muted" className="font-medium">
                          Conséquences
                        </Text>
                        <ul className="mt-0.5 list-disc space-y-0.5 pl-4 text-[var(--mr-text-secondary)]">
                          {d.consequences.map((c, idx) => (
                            <li key={idx}>{c}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                <ProvenanceList
                  db={db}
                  targetType="decision"
                  targetId={d.id}
                  onInspectSource={onInspectSource}
                />

                {/* Immutable Revisions Toggle */}
                {revisions.length > 0 && (
                  <div className="mt-3 pt-2.5 border-t border-[var(--mr-border-subtle)]">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setExpandedHistoryIds((prev) => ({ ...prev, [d.id]: !prev[d.id] }))
                      }
                      iconLeading={<History className="h-3.5 w-3.5" />}
                    >
                      Historique des révisions ({revisions.length})
                    </Button>
                    {historyOpen && (
                      <ol className="mt-2.5 space-y-2 border-l border-[var(--mr-border-subtle)] pl-3.5">
                        {revisions.map((rev) => (
                          <li key={rev.id} className="text-xs">
                            <div className="flex flex-wrap items-center gap-2 text-[var(--mr-text-secondary)]">
                              <span className="font-mono font-medium text-[var(--mr-text-primary)]">
                                rév. {rev.revision_number}
                              </span>
                              <span>·</span>
                              <span className="font-mono tabular-nums">{formatDateTime(rev.created_at)}</span>
                              {rev.change_reason && (
                                <>
                                  <span>·</span>
                                  <span>{rev.change_reason}</span>
                                </>
                              )}
                            </div>
                            <div className="mt-0.5 text-[var(--mr-text-primary)]">
                              Choix : {rev.snapshot_json.choice}
                            </div>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* Edit (Revision) Modal */}
      <Modal
        open={Boolean(editingDecision)}
        onOpenChange={(open) => {
          if (!open) setEditingDecision(null);
        }}
        title={
          editingDecision
            ? `Réviser la décision (créera la révision ${editingDecision.entity_revision + 1})`
            : 'Réviser la décision'
        }
        footer={
          <>
            <Button type="button" size="sm" variant="ghost" onClick={() => setEditingDecision(null)}>
              Annuler
            </Button>
            <Button type="submit" form="decision-edit-form" size="sm" variant="primary">
              Enregistrer la révision
            </Button>
          </>
        }
      >
        <form id="decision-edit-form" onSubmit={handleSaveEdit} className="space-y-4">
          <Input
            label="Question"
            size="sm"
            required
            value={editQuestion}
            onChange={(e) => setEditQuestion(e.target.value)}
          />
          <Input
            label="Choix"
            size="sm"
            required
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
          <Input
            label="Motif de la révision *"
            size="sm"
            required
            value={editReason}
            onChange={(e) => setEditReason(e.target.value)}
            placeholder="Ex. Précision suite au devis reçu"
          />
        </form>
      </Modal>

      {/* Supersede Modal */}
      <Modal
        open={Boolean(supersedingDecision)}
        onOpenChange={(open) => {
          if (!open) setSupersedingDecision(null);
        }}
        title="Remplacer par une nouvelle décision"
        description={
          supersedingDecision
            ? `L’ancienne décision (« ${supersedingDecision.choice} ») passera au statut Remplacée et restera consultable.`
            : undefined
        }
        footer={
          <>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setSupersedingDecision(null)}
            >
              Annuler
            </Button>
            <Button type="submit" form="decision-supersede-form" size="sm" variant="primary">
              Valider le remplacement
            </Button>
          </>
        }
      >
        <form id="decision-supersede-form" onSubmit={handleSupersedeSubmit} className="space-y-4">
          <Input
            label="Question"
            size="sm"
            required
            value={supQuestion}
            onChange={(e) => setSupQuestion(e.target.value)}
          />
          <Input
            label="Nouveau choix retenu *"
            size="sm"
            required
            value={supChoice}
            onChange={(e) => setSupChoice(e.target.value)}
            placeholder="Ex. Ouate de cellulose soufflée 300 mm"
          />
          <Textarea
            label="Pourquoi ce changement ?"
            size="sm"
            rows={3}
            value={supReasoning}
            onChange={(e) => setSupReasoning(e.target.value)}
          />
        </form>
      </Modal>
    </div>
  );
}
