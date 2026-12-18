import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  BookmarkCheck,
  BookOpen,
  Check,
  Clock,
  FileText,
  GitFork,
  HelpCircle,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from '@monority/ui/button';
import { Callout } from '@monority/ui/callout';
import { Card } from '@monority/ui/card';
import { IconButton } from '@monority/ui/icon-button';
import { Select } from '@monority/ui/select';
import { Skeleton } from '@monority/ui/skeleton';
import { Text } from '@monority/ui/text';
import { Title } from '@monority/ui/title';
import type { LinkableEntityType } from '../domain/store';
import {
  cmdCreateOpenQuestion,
  cmdCreateRelation,
  cmdDeleteRelation,
  cmdTransitionKnowledgeStatus,
} from '../domain/store';
import type { MemoryDatabase, Project, RelationType } from '../domain/types';
import { RELATION_TYPE_LABELS } from '../domain/types';
import type {
  AuditContradiction,
  AuditEntityType,
  AuditObsolescenceAlert,
  AuditSuggestedRelation,
  CoherenceAuditApiResponse,
} from '../services/aiClient';
import { requestCoherenceAudit } from '../services/aiClient';
import type { ProjectTab } from './ResumeView';
import { formatDateTime } from './StatusText';

interface ProjectEntityOption {
  id: string;
  type: LinkableEntityType;
  label: string;
  status: string;
}

const ENTITY_TYPE_LABELS: Record<LinkableEntityType, string> = {
  decision: 'Décision',
  knowledge_item: 'Connaissance',
  open_question: 'Question ouverte',
  document: 'Document',
};

const ENTITY_TYPE_ICONS: Record<LinkableEntityType, React.ComponentType<{ className?: string }>> = {
  decision: BookmarkCheck,
  knowledge_item: BookOpen,
  open_question: HelpCircle,
  document: FileText,
};

const RELATION_TYPES_LIST: RelationType[] = [
  'justifies',
  'concerns',
  'formalizes',
  'supersedes',
  'resolves',
  'modifies',
  'produced',
  'relates_to',
];

function tabForEntityType(type: AuditEntityType): ProjectTab {
  switch (type) {
    case 'decision':
      return 'decisions';
    case 'knowledge_item':
      return 'knowledge';
    case 'open_question':
      return 'questions';
    case 'document':
      return 'documents';
  }
}

export function IntelligenceView({
  db,
  project,
  aiEnabled,
  onDbChange,
  onNavigateTab,
  onNotify,
}: {
  db: MemoryDatabase;
  project: Project;
  aiEnabled: boolean;
  onDbChange: (db: MemoryDatabase) => void;
  onNavigateTab: (tab: ProjectTab, focusEntityId?: string) => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}) {
  const isArchived = project.status === 'Archived';

  // Audit state (explicitly on-demand, never mutates without human click)
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [auditResult, setAuditResult] = useState<CoherenceAuditApiResponse | null>(null);
  const [dismissedIds, setDismissedIds] = useState<Record<string, boolean>>({});

  // Manual relation form state (works 100% offline)
  const [showAddRelation, setShowAddRelation] = useState(false);
  const [fromKey, setFromKey] = useState('');
  const [toKey, setToKey] = useState('');
  const [relType, setRelType] = useState<RelationType>('justifies');

  // Index all active linkable entities in this project
  const entityOptions = useMemo<ProjectEntityOption[]>(() => {
    const list: ProjectEntityOption[] = [];
    for (const d of db.decisions) {
      if (d.project_id === project.id && !d.deleted_at && d.status !== 'Rejected') {
        list.push({ id: d.id, type: 'decision', label: d.question, status: d.status });
      }
    }
    for (const k of db.knowledge_items) {
      if (k.project_id === project.id && !k.deleted_at && k.status !== 'Rejected') {
        list.push({ id: k.id, type: 'knowledge_item', label: k.title, status: k.status });
      }
    }
    for (const q of db.open_questions) {
      if (q.project_id === project.id && !q.deleted_at && q.status !== 'Dismissed') {
        list.push({ id: q.id, type: 'open_question', label: q.question, status: q.status });
      }
    }
    for (const doc of db.documents) {
      if (doc.project_id === project.id && !doc.deleted_at) {
        list.push({ id: doc.id, type: 'document', label: doc.title, status: 'Document' });
      }
    }
    return list;
  }, [db, project.id]);

  const entityLookup = useMemo(() => {
    const map = new Map<string, ProjectEntityOption>();
    for (const opt of entityOptions) {
      map.set(opt.id, opt);
    }
    return map;
  }, [entityOptions]);

  const projectRelations = useMemo(() => {
    return db.relations.filter(
      (r) => !r.deleted_at && (entityLookup.has(r.from_id) || entityLookup.has(r.to_id)),
    );
  }, [db.relations, entityLookup]);

  const dismissItem = (id: string) => {
    setDismissedIds((prev) => ({ ...prev, [id]: true }));
  };

  const handleRunAudit = async () => {
    if (!aiEnabled) {
      setAuditError('L’assistance IA est désactivée dans les Paramètres.');
      return;
    }
    setAuditLoading(true);
    setAuditError(null);
    setDismissedIds({});
    try {
      const res = await requestCoherenceAudit(db, project);
      setAuditResult(res);
      const total =
        res.contradictions.length +
        res.obsolescence_alerts.length +
        res.suggested_relations.length;
      onNotify(
        total === 0
          ? 'Audit terminé : aucune incohérence détectée dans ce projet.'
          : `Audit terminé : ${total} point(s) à examiner.`,
      );
    } catch (err) {
      setAuditError(
        err instanceof Error ? err.message : 'Erreur lors de l’audit de cohérence.',
      );
    } finally {
      setAuditLoading(false);
    }
  };

  const handleAcceptSuggestedRelation = (rel: AuditSuggestedRelation) => {
    const res = cmdCreateRelation(db, {
      from_type: rel.from_type,
      from_id: rel.from_id,
      to_type: rel.to_type,
      to_id: rel.to_id,
      type: rel.relation_type,
    });
    if (!res.ok) {
      onNotify(res.error.message, 'error');
      return;
    }
    onDbChange(res.data.db);
    dismissItem(rel.id);
    onNotify('Relation validée et enregistrée dans le projet.');
  };

  const handleCreateArbitrationQuestion = (c: AuditContradiction) => {
    const entA = entityLookup.get(c.entity_a_id);
    const entB = entityLookup.get(c.entity_b_id);
    const qText = `Arbitrer la tension entre « ${entA?.label ?? 'Élément A'} » et « ${entB?.label ?? 'Élément B'} »`;
    const context = `${c.explanation}\nAction suggérée : ${c.recommended_action}`;
    const qRes = cmdCreateOpenQuestion(db, {
      project_id: project.id,
      question: qText,
      context,
    });
    if (!qRes.ok) {
      onNotify(qRes.error.message, 'error');
      return;
    }
    let nextDb = qRes.data.db;
    const relA = cmdCreateRelation(nextDb, {
      from_type: 'open_question',
      from_id: qRes.data.question.id,
      to_type: c.entity_a_type,
      to_id: c.entity_a_id,
      type: 'concerns',
    });
    if (relA.ok) nextDb = relA.data.db;
    const relB = cmdCreateRelation(nextDb, {
      from_type: 'open_question',
      from_id: qRes.data.question.id,
      to_type: c.entity_b_type,
      to_id: c.entity_b_id,
      type: 'concerns',
    });
    if (relB.ok) nextDb = relB.data.db;

    onDbChange(nextDb);
    dismissItem(c.id);
    onNotify('Question ouverte d’arbitrage créée et reliée aux deux éléments.');
  };

  const handleMarkObsolescenceHistorical = (alert: AuditObsolescenceAlert) => {
    if (alert.entity_type !== 'knowledge_item') return;
    const res = cmdTransitionKnowledgeStatus(db, {
      item_id: alert.entity_id,
      status: 'Historical',
    });
    if (!res.ok) {
      onNotify(res.error.message, 'error');
      return;
    }
    onDbChange(res.data);
    dismissItem(alert.id);
    onNotify('Connaissance passée en statut Historique.');
  };

  const handleManualRelationSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fromKey || !toKey) return;
    const [fromType, fromId] = fromKey.split('::') as [LinkableEntityType, string];
    const [toType, toId] = toKey.split('::') as [LinkableEntityType, string];
    const res = cmdCreateRelation(db, {
      from_type: fromType,
      from_id: fromId,
      to_type: toType,
      to_id: toId,
      type: relType,
    });
    if (!res.ok) {
      onNotify(res.error.message, 'error');
      return;
    }
    onDbChange(res.data.db);
    setFromKey('');
    setToKey('');
    setShowAddRelation(false);
    onNotify('Relation enregistrée.');
  };

  const handleRemoveRelation = (relationId: string) => {
    const res = cmdDeleteRelation(db, { relation_id: relationId });
    if (!res.ok) {
      onNotify(res.error.message, 'error');
      return;
    }
    onDbChange(res.data);
    onNotify('Relation retirée.');
  };

  const visibleContradictions = (auditResult?.contradictions ?? []).filter((c) => !dismissedIds[c.id]);
  const visibleObsolescence = (auditResult?.obsolescence_alerts ?? []).filter((o) => !dismissedIds[o.id]);
  const visibleSuggestedRels = (auditResult?.suggested_relations ?? []).filter((r) => !dismissedIds[r.id]);

  const renderEntityButton = (type: LinkableEntityType, id: string) => {
    const meta = entityLookup.get(id);
    const Icon = ENTITY_TYPE_ICONS[type];
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        tone="accent"
        onClick={() => onNavigateTab(tabForEntityType(type), id)}
        iconLeading={<Icon className="h-3.5 w-3.5 shrink-0" />}
        className="h-auto max-w-full justify-start px-1.5 py-0.5 text-left text-xs"
      >
        <span className="truncate">{meta?.label ?? id.slice(0, 8)}</span>
      </Button>
    );
  };

  const entitySelectOptions = [
    { value: '', label: 'Choisir un élément…' },
    ...entityOptions.map((opt) => ({
      value: `${opt.type}::${opt.id}`,
      label: `[${ENTITY_TYPE_LABELS[opt.type]}] ${opt.label}`,
    })),
  ];

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Title as="h1" size="lg">
            Analyse de cohérence & Relations
          </Title>
          <Text as="p" size="sm" tone="muted" className="mt-1">
            Reliez vos décisions, repères, documents et questions ouvertes, et détectez à la demande les contradictions ou éléments devenus obsolètes.
          </Text>
        </div>

        {!isArchived && (
          <Button
            type="button"
            size="sm"
            variant="primary"
            disabled={auditLoading || !aiEnabled || entityOptions.length < 2}
            onClick={() => void handleRunAudit()}
            iconLeading={
              auditLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )
            }
          >
            {auditLoading ? 'Audit en cours…' : 'Lancer un audit de cohérence'}
          </Button>
        )}
      </div>

      {/* Section 1: Coherence Audit (AI on-demand, strictly human-validated) */}
      <Card padding="none">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-[var(--mr-border-subtle)]">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[var(--mr-accent-text)]" />
            <Title as="h2" size="sm">
              Audit de cohérence IA
            </Title>
          </div>
          {auditResult && (
            <div className="font-mono text-xs tabular-nums text-[var(--mr-text-secondary)]">
              {auditResult.model} · {formatDateTime(auditResult.generated_at)} · {auditResult.latency_ms} ms
            </div>
          )}
        </div>

        <div className="p-5">
          {!aiEnabled && (
            <Callout
              tone="warning"
              size="sm"
              icon={<AlertCircle className="h-4 w-4" />}
              description={
                <>
                  L’assistance IA est désactivée (mode hors ligne). Vous pouvez gérer toutes vos relations manuellement ci-dessous ou réactiver l’IA dans <strong>Paramètres</strong> pour lancer un audit automatique.
                </>
              }
            />
          )}

          {aiEnabled && entityOptions.length < 2 && (
            <Text size="xs" tone="muted">
              Ajoutez au moins deux éléments (décisions, connaissances, questions ou documents) dans ce projet pour lancer un audit de cohérence.
            </Text>
          )}

          {auditError && (
            <Callout
              tone="danger"
              size="sm"
              icon={<AlertCircle className="h-4 w-4" />}
              description={auditError}
            />
          )}

          {auditLoading && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs text-[var(--mr-text-secondary)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--mr-accent-text)]" />
                Analyse croisée de {entityOptions.length} éléments du projet (contradictions, obsolescence et liens manquants)…
              </div>
              <div className="space-y-2">
                <Skeleton height={48} />
                <Skeleton height={48} />
                <Skeleton height={48} />
              </div>
            </div>
          )}

          {aiEnabled && entityOptions.length >= 2 && !auditLoading && !auditResult && !auditError && (
            <Text as="p" size="xs" tone="muted" className="leading-relaxed">
              L’audit croise les <span className="font-mono font-medium tabular-nums text-[var(--mr-text-primary)]">{entityOptions.length}</span> éléments actifs de ce projet pour repérer d’éventuelles contradictions, signaler des repères potentiellement obsolètes et suggérer des liens manquants. <Text.Strong>Aucune modification n’est appliquée sans votre clic explicite.</Text.Strong>
            </Text>
          )}

          {!auditLoading && auditResult && (
            <div className="space-y-6">
              {/* Summary Strip */}
              <div className="grid grid-cols-3 gap-4 pb-4 border-b border-[var(--mr-border-subtle)]">
                <div>
                  <div className="font-mono text-lg font-semibold tabular-nums text-[var(--mr-text-primary)]">
                    {visibleContradictions.length}
                  </div>
                  <Text size="xs" tone="muted">Contradiction(s) à examiner</Text>
                </div>
                <div>
                  <div className="font-mono text-lg font-semibold tabular-nums text-[var(--mr-text-primary)]">
                    {visibleObsolescence.length}
                  </div>
                  <Text size="xs" tone="muted">Alerte(s) d’obsolescence</Text>
                </div>
                <div>
                  <div className="font-mono text-lg font-semibold tabular-nums text-[var(--mr-text-primary)]">
                    {visibleSuggestedRels.length}
                  </div>
                  <Text size="xs" tone="muted">Lien(s) suggéré(s)</Text>
                </div>
              </div>

              {visibleContradictions.length === 0 &&
                visibleObsolescence.length === 0 &&
                visibleSuggestedRels.length === 0 && (
                  <Callout
                    tone="success"
                    size="sm"
                    icon={<Check className="h-4 w-4" />}
                    description="Aucun point en attente : la mémoire active de ce projet est cohérente."
                  />
                )}

              {/* 1. Contradictions */}
              {visibleContradictions.length > 0 && (
                <div className="space-y-3">
                  <Title as="h3" size="sm" className="flex items-center gap-1.5 text-xs font-semibold text-[var(--mr-danger-text)]">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Contradictions ou tensions détectées ({visibleContradictions.length})
                  </Title>
                  <div className="space-y-3">
                    {visibleContradictions.map((c) => (
                      <Card
                        key={c.id}
                        padding="sm"
                        className="space-y-3 border-dashed border-[var(--mr-warning-border)] bg-[var(--mr-warning-subtle)]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--mr-text-secondary)]">
                          <span
                            className={`font-medium ${
                              c.severity === 'high'
                                ? 'text-[var(--mr-danger-text)]'
                                : 'text-[var(--mr-warning-text)]'
                            }`}
                          >
                            {c.severity === 'high' ? 'Tension élevée' : 'Point de vigilance'}
                          </span>
                          <span>Proposition d’audit · Validation humaine requise</span>
                        </div>

                        <div className="grid gap-2 sm:grid-cols-2">
                          <Card padding="sm" variant="default">
                            <div className="text-[11px] text-[var(--mr-text-secondary)]">
                              {ENTITY_TYPE_LABELS[c.entity_a_type]}
                            </div>
                            <div className="mt-0.5">{renderEntityButton(c.entity_a_type, c.entity_a_id)}</div>
                          </Card>
                          <Card padding="sm" variant="default">
                            <div className="text-[11px] text-[var(--mr-text-secondary)]">
                              {ENTITY_TYPE_LABELS[c.entity_b_type]}
                            </div>
                            <div className="mt-0.5">{renderEntityButton(c.entity_b_type, c.entity_b_id)}</div>
                          </Card>
                        </div>

                        <Text as="p" size="xs" className="leading-relaxed">
                          {c.explanation}
                        </Text>
                        <Text as="p" size="xs" tone="muted">
                          <Text.Strong>Piste :</Text.Strong> {c.recommended_action}
                        </Text>

                        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => dismissItem(c.id)}
                            iconLeading={<X className="h-3.5 w-3.5" />}
                          >
                            Ignorer
                          </Button>
                          {!isArchived && (
                            <Button
                              type="button"
                              size="sm"
                              variant="primary"
                              onClick={() => handleCreateArbitrationQuestion(c)}
                              iconLeading={<HelpCircle className="h-3.5 w-3.5" />}
                            >
                              Créer une question d’arbitrage
                            </Button>
                          )}
                        </div>
                      </Card>
                    ))}
                  </div>
                </div>
              )}

              {/* 2. Obsolescence Alerts */}
              {visibleObsolescence.length > 0 && (
                <div className="space-y-3">
                  <Title as="h3" size="sm" className="flex items-center gap-1.5 text-xs font-semibold text-[var(--mr-warning-text)]">
                    <Clock className="h-3.5 w-3.5" />
                    Éléments potentiellement obsolètes ({visibleObsolescence.length})
                  </Title>
                  <div className="space-y-2.5">
                    {visibleObsolescence.map((obs) => (
                      <Card
                        key={obs.id}
                        padding="sm"
                        className="flex flex-col justify-between gap-3 border-dashed border-[var(--mr-warning-border)] bg-[var(--mr-warning-subtle)] sm:flex-row sm:items-center"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--mr-text-secondary)]">
                            <span>{ENTITY_TYPE_LABELS[obs.entity_type]}</span>
                            <span>·</span>
                            {renderEntityButton(obs.entity_type, obs.entity_id)}
                          </div>
                          <Text as="p" size="xs" tone="muted" className="leading-relaxed">
                            {obs.reason}
                          </Text>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          <Button type="button" size="sm" variant="ghost" onClick={() => dismissItem(obs.id)}>
                            Ignorer
                          </Button>
                          {!isArchived && obs.entity_type === 'knowledge_item' && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleMarkObsolescenceHistorical(obs)}
                            >
                              Passer en Historique
                            </Button>
                          )}
                          {obs.entity_type === 'decision' && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => onNavigateTab('decisions', obs.entity_id)}
                              iconTrailing={<ArrowRight className="h-3.5 w-3.5" />}
                            >
                              Ouvrir pour remplacer
                            </Button>
                          )}
                        </div>
                      </Card>
                    ))}
                  </div>
                </div>
              )}

              {/* 3. Suggested Missing Relations */}
              {visibleSuggestedRels.length > 0 && (
                <div className="space-y-3">
                  <Title as="h3" size="sm" className="flex items-center gap-1.5 text-xs font-semibold text-[var(--mr-accent-text)]">
                    <GitFork className="h-3.5 w-3.5" />
                    Relations suggérées ({visibleSuggestedRels.length})
                  </Title>
                  <div className="space-y-2.5">
                    {visibleSuggestedRels.map((rel) => (
                      <Card
                        key={rel.id}
                        padding="sm"
                        className="flex flex-col justify-between gap-3 border-dashed border-[var(--mr-warning-border)] bg-[var(--mr-warning-subtle)] sm:flex-row sm:items-center"
                      >
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            {renderEntityButton(rel.from_type, rel.from_id)}
                            <span className="font-mono text-[11px] font-medium text-[var(--mr-text-secondary)]">
                              — {RELATION_TYPE_LABELS[rel.relation_type]} →
                            </span>
                            {renderEntityButton(rel.to_type, rel.to_id)}
                          </div>
                          <Text as="p" size="xs" tone="muted" className="leading-relaxed">
                            {rel.rationale}
                          </Text>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <Button type="button" size="sm" variant="ghost" onClick={() => dismissItem(rel.id)}>
                            Rejeter
                          </Button>
                          {!isArchived && (
                            <Button
                              type="button"
                              size="sm"
                              variant="primary"
                              tone="success"
                              onClick={() => handleAcceptSuggestedRelation(rel)}
                              iconLeading={<Check className="h-3.5 w-3.5" />}
                            >
                              Créer le lien
                            </Button>
                          )}
                        </div>
                      </Card>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </Card>

      {/* Section 2: Active Project Relations Registry (100% Local & Offline) */}
      <Card padding="none">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-[var(--mr-border-subtle)]">
          <div className="flex items-center gap-2">
            <GitFork className="h-4 w-4 text-[var(--mr-text-secondary)]" />
            <Title as="h2" size="sm">
              Registre des relations ({projectRelations.length})
            </Title>
          </div>

          {!isArchived && entityOptions.length >= 2 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setShowAddRelation((v) => !v)}
              iconLeading={<Plus className="h-3.5 w-3.5" />}
            >
              Ajouter un lien manuel
            </Button>
          )}
        </div>

        {showAddRelation && (
          <form
            onSubmit={handleManualRelationSubmit}
            className="grid gap-3 bg-[var(--mr-bg-sunken)] p-5 sm:grid-cols-12 border-b border-[var(--mr-border-subtle)]"
          >
            <div className="sm:col-span-5">
              <Select
                label="Élément source"
                size="sm"
                required
                value={fromKey}
                onChange={(e) => setFromKey(e.target.value)}
                options={entitySelectOptions}
              />
            </div>

            <div className="sm:col-span-2">
              <Select
                label="Relation"
                size="sm"
                value={relType}
                onChange={(e) => setRelType(e.target.value as RelationType)}
                options={RELATION_TYPES_LIST.map((rt) => ({
                  value: rt,
                  label: RELATION_TYPE_LABELS[rt],
                }))}
              />
            </div>

            <div className="sm:col-span-5">
              <Select
                label="Élément cible"
                size="sm"
                required
                value={toKey}
                onChange={(e) => setToKey(e.target.value)}
                options={entitySelectOptions}
              />
            </div>

            <div className="flex justify-end gap-2 sm:col-span-12">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setShowAddRelation(false)}
              >
                Annuler
              </Button>
              <Button type="submit" size="sm" variant="primary">
                Enregistrer la relation
              </Button>
            </div>
          </form>
        )}

        {projectRelations.length === 0 ? (
          <div className="px-5 py-8 text-center">
            <Text size="xs" tone="muted">
              Aucune relation enregistrée dans ce projet pour l’instant. Ajoutez un lien manuel ou lancez l’audit de cohérence pour découvrir les liens structurants.
            </Text>
          </div>
        ) : (
          <ul className="divide-y divide-[var(--mr-border-subtle)]">
            {projectRelations.map((rel) => {
              const fromType = rel.from_type as LinkableEntityType;
              const toType = rel.to_type as LinkableEntityType;
              const validFrom = fromType in ENTITY_TYPE_LABELS;
              const validTo = toType in ENTITY_TYPE_LABELS;
              return (
                <li
                  key={rel.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs"
                >
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                    {validFrom ? (
                      renderEntityButton(fromType, rel.from_id)
                    ) : (
                      <span className="text-[var(--mr-text-secondary)]">{rel.from_id.slice(0, 8)}</span>
                    )}
                    <span className="font-mono text-[11px] text-[var(--mr-text-secondary)]">
                      — {RELATION_TYPE_LABELS[rel.type]} →
                    </span>
                    {validTo ? (
                      renderEntityButton(toType, rel.to_id)
                    ) : (
                      <span className="text-[var(--mr-text-secondary)]">{rel.to_id.slice(0, 8)}</span>
                    )}
                  </div>
                  {!isArchived && (
                    <IconButton
                      label="Retirer cette relation"
                      size="sm"
                      tone="danger"
                      onClick={() => handleRemoveRelation(rel.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </IconButton>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
