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
      <button
        type="button"
        onClick={() => onNavigateTab(tabForEntityType(type), id)}
        className="inline-flex max-w-full items-center gap-1.5 text-left text-xs font-medium text-indigo-700 hover:underline dark:text-indigo-300"
      >
        <Icon className="h-3.5 w-3.5 shrink-0 opacity-75" />
        <span className="truncate">{meta?.label ?? id.slice(0, 8)}</span>
      </button>
    );
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            Analyse de cohérence & Relations
          </h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Reliez vos décisions, repères, documents et questions ouvertes, et détectez à la demande les contradictions ou éléments devenus obsolètes.
          </p>
        </div>

        {!isArchived && (
          <button
            type="button"
            disabled={auditLoading || !aiEnabled || entityOptions.length < 2}
            onClick={() => void handleRunAudit()}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-indigo-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-indigo-700 disabled:opacity-50"
          >
            {auditLoading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            {auditLoading ? 'Audit en cours…' : 'Lancer un audit de cohérence'}
          </button>
        )}
      </div>

      {/* Section 1: Coherence Audit (AI on-demand, strictly human-validated) */}
      <section className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 px-5 py-3.5 dark:border-zinc-800">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              Audit de cohérence IA
            </h2>
          </div>
          {auditResult && (
            <div className="font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
              {auditResult.model} · {formatDateTime(auditResult.generated_at)} · {auditResult.latency_ms} ms
            </div>
          )}
        </div>

        <div className="p-5">
          {!aiEnabled && (
            <div className="flex items-start gap-2.5 text-xs text-zinc-600 dark:text-zinc-400">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                L’assistance IA est désactivée (mode hors ligne). Vous pouvez gérer toutes vos relations manuellement ci-dessous ou réactiver l’IA dans <strong>Paramètres</strong> pour lancer un audit automatique.
              </span>
            </div>
          )}

          {aiEnabled && entityOptions.length < 2 && (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Ajoutez au moins deux éléments (décisions, connaissances, questions ou documents) dans ce projet pour lancer un audit de cohérence.
            </p>
          )}

          {auditError && (
            <div className="flex items-start gap-2.5 rounded-md border border-rose-200 bg-rose-50/60 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/30 dark:text-rose-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{auditError}</span>
            </div>
          )}

          {auditLoading && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
                Analyse croisée de {entityOptions.length} éléments du projet (contradictions, obsolescence et liens manquants)…
              </div>
              <div className="space-y-2">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-12 animate-pulse rounded-md bg-zinc-100 dark:bg-zinc-800/70" />
                ))}
              </div>
            </div>
          )}

          {aiEnabled && entityOptions.length >= 2 && !auditLoading && !auditResult && !auditError && (
            <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
              L’audit croise les <span className="font-mono tabular-nums font-medium text-zinc-900 dark:text-zinc-100">{entityOptions.length}</span> éléments actifs de ce projet pour repérer d’éventuelles contradictions, signaler des repères potentiellement obsolètes et suggérer des liens manquants. <strong>Aucune modification n’est appliquée sans votre clic explicite.</strong>
            </p>
          )}

          {!auditLoading && auditResult && (
            <div className="space-y-6">
              {/* Summary Strip */}
              <div className="grid grid-cols-3 gap-4 border-b border-zinc-100 pb-4 dark:border-zinc-800">
                <div>
                  <div className="font-mono text-lg font-semibold tabular-nums text-zinc-950 dark:text-zinc-50">
                    {visibleContradictions.length}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">Contradiction(s) à examiner</div>
                </div>
                <div>
                  <div className="font-mono text-lg font-semibold tabular-nums text-zinc-950 dark:text-zinc-50">
                    {visibleObsolescence.length}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">Alerte(s) d’obsolescence</div>
                </div>
                <div>
                  <div className="font-mono text-lg font-semibold tabular-nums text-zinc-950 dark:text-zinc-50">
                    {visibleSuggestedRels.length}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">Lien(s) suggéré(s)</div>
                </div>
              </div>

              {visibleContradictions.length === 0 &&
                visibleObsolescence.length === 0 &&
                visibleSuggestedRels.length === 0 && (
                  <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400">
                    <Check className="h-4 w-4 shrink-0" />
                    <span>Aucun point en attente : la mémoire active de ce projet est cohérente.</span>
                  </div>
                )}

              {/* 1. Contradictions */}
              {visibleContradictions.length > 0 && (
                <div className="space-y-3">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold text-rose-700 dark:text-rose-400">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Contradictions ou tensions détectées ({visibleContradictions.length})
                  </h3>
                  <div className="space-y-3">
                    {visibleContradictions.map((c) => (
                      <div
                        key={c.id}
                        className="space-y-3 rounded-lg border border-dashed border-amber-300 bg-amber-50/25 p-4 dark:border-amber-700/70 dark:bg-amber-950/15"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                          <span
                            className={`font-medium ${
                              c.severity === 'high'
                                ? 'text-rose-700 dark:text-rose-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {c.severity === 'high' ? 'Tension élevée' : 'Point de vigilance'}
                          </span>
                          <span>Proposition d’audit · Validation humaine requise</span>
                        </div>

                        <div className="grid gap-2 sm:grid-cols-2">
                          <div className="rounded-md border border-zinc-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900">
                            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              {ENTITY_TYPE_LABELS[c.entity_a_type]}
                            </div>
                            <div className="mt-0.5">{renderEntityButton(c.entity_a_type, c.entity_a_id)}</div>
                          </div>
                          <div className="rounded-md border border-zinc-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900">
                            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              {ENTITY_TYPE_LABELS[c.entity_b_type]}
                            </div>
                            <div className="mt-0.5">{renderEntityButton(c.entity_b_type, c.entity_b_id)}</div>
                          </div>
                        </div>

                        <p className="text-xs leading-relaxed text-zinc-800 dark:text-zinc-200">
                          {c.explanation}
                        </p>
                        <p className="text-xs text-zinc-600 dark:text-zinc-400">
                          <span className="font-medium text-zinc-800 dark:text-zinc-200">Piste :</span>{' '}
                          {c.recommended_action}
                        </p>

                        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => dismissItem(c.id)}
                            className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
                          >
                            <X className="h-3.5 w-3.5" />
                            Ignorer
                          </button>
                          {!isArchived && (
                            <button
                              type="button"
                              onClick={() => handleCreateArbitrationQuestion(c)}
                              className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
                            >
                              <HelpCircle className="h-3.5 w-3.5" />
                              Créer une question d’arbitrage
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 2. Obsolescence Alerts */}
              {visibleObsolescence.length > 0 && (
                <div className="space-y-3">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
                    <Clock className="h-3.5 w-3.5" />
                    Éléments potentiellement obsolètes ({visibleObsolescence.length})
                  </h3>
                  <div className="space-y-2.5">
                    {visibleObsolescence.map((obs) => (
                      <div
                        key={obs.id}
                        className="flex flex-col justify-between gap-3 rounded-lg border border-dashed border-amber-300 bg-amber-50/20 p-4 sm:flex-row sm:items-center dark:border-amber-700/70 dark:bg-amber-950/10"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                            <span>{ENTITY_TYPE_LABELS[obs.entity_type]}</span>
                            <span>·</span>
                            {renderEntityButton(obs.entity_type, obs.entity_id)}
                          </div>
                          <p className="text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                            {obs.reason}
                          </p>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => dismissItem(obs.id)}
                            className="rounded-md px-2.5 py-1.5 text-xs text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
                          >
                            Ignorer
                          </button>
                          {!isArchived && obs.entity_type === 'knowledge_item' && (
                            <button
                              type="button"
                              onClick={() => handleMarkObsolescenceHistorical(obs)}
                              className="inline-flex items-center gap-1 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                            >
                              Passer en Historique
                            </button>
                          )}
                          {obs.entity_type === 'decision' && (
                            <button
                              type="button"
                              onClick={() => onNavigateTab('decisions', obs.entity_id)}
                              className="inline-flex items-center gap-1 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                            >
                              Ouvrir pour remplacer
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 3. Suggested Missing Relations */}
              {visibleSuggestedRels.length > 0 && (
                <div className="space-y-3">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                    <GitFork className="h-3.5 w-3.5" />
                    Relations suggérées ({visibleSuggestedRels.length})
                  </h3>
                  <div className="space-y-2.5">
                    {visibleSuggestedRels.map((rel) => (
                      <div
                        key={rel.id}
                        className="flex flex-col justify-between gap-3 rounded-lg border border-dashed border-amber-300 bg-amber-50/20 p-4 sm:flex-row sm:items-center dark:border-amber-700/70 dark:bg-amber-950/10"
                      >
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            {renderEntityButton(rel.from_type, rel.from_id)}
                            <span className="font-mono text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                              — {RELATION_TYPE_LABELS[rel.relation_type]} →
                            </span>
                            {renderEntityButton(rel.to_type, rel.to_id)}
                          </div>
                          <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                            {rel.rationale}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => dismissItem(rel.id)}
                            className="rounded-md px-2.5 py-1.5 text-xs text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
                          >
                            Rejeter
                          </button>
                          {!isArchived && (
                            <button
                              type="button"
                              onClick={() => handleAcceptSuggestedRelation(rel)}
                              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Créer le lien
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Section 2: Active Project Relations Registry (100% Local & Offline) */}
      <section className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 px-5 py-3.5 dark:border-zinc-800">
          <div className="flex items-center gap-2">
            <GitFork className="h-4 w-4 text-zinc-500" />
            <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              Registre des relations ({projectRelations.length})
            </h2>
          </div>

          {!isArchived && entityOptions.length >= 2 && (
            <button
              type="button"
              onClick={() => setShowAddRelation((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <Plus className="h-3.5 w-3.5" />
              Ajouter un lien manuel
            </button>
          )}
        </div>

        {showAddRelation && (
          <form
            onSubmit={handleManualRelationSubmit}
            className="grid gap-3 border-b border-zinc-200 bg-zinc-50/70 p-5 sm:grid-cols-12 dark:border-zinc-800 dark:bg-zinc-950/40"
          >
            <div className="sm:col-span-5">
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Élément source
              </label>
              <select
                required
                value={fromKey}
                onChange={(e) => setFromKey(e.target.value)}
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-2.5 py-2 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              >
                <option value="">Choisir un élément…</option>
                {entityOptions.map((opt) => (
                  <option key={`${opt.type}::${opt.id}`} value={`${opt.type}::${opt.id}`}>
                    [{ENTITY_TYPE_LABELS[opt.type]}] {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Relation
              </label>
              <select
                value={relType}
                onChange={(e) => setRelType(e.target.value as RelationType)}
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-2.5 py-2 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              >
                {RELATION_TYPES_LIST.map((rt) => (
                  <option key={rt} value={rt}>
                    {RELATION_TYPE_LABELS[rt]}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-5">
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Élément cible
              </label>
              <select
                required
                value={toKey}
                onChange={(e) => setToKey(e.target.value)}
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-2.5 py-2 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              >
                <option value="">Choisir un élément…</option>
                {entityOptions.map((opt) => (
                  <option key={`${opt.type}::${opt.id}`} value={`${opt.type}::${opt.id}`}>
                    [{ENTITY_TYPE_LABELS[opt.type]}] {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex justify-end gap-2 sm:col-span-12">
              <button
                type="button"
                onClick={() => setShowAddRelation(false)}
                className="rounded-md px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="rounded-md bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
              >
                Enregistrer la relation
              </button>
            </div>
          </form>
        )}

        {projectRelations.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
            Aucune relation enregistrée dans ce projet pour l’instant. Ajoutez un lien manuel ou lancez l’audit de cohérence pour découvrir les liens structurants.
          </div>
        ) : (
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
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
                      <span className="text-zinc-500">{rel.from_id.slice(0, 8)}</span>
                    )}
                    <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                      — {RELATION_TYPE_LABELS[rel.type]} →
                    </span>
                    {validTo ? (
                      renderEntityButton(toType, rel.to_id)
                    ) : (
                      <span className="text-zinc-500">{rel.to_id.slice(0, 8)}</span>
                    )}
                  </div>
                  {!isArchived && (
                    <button
                      type="button"
                      onClick={() => handleRemoveRelation(rel.id)}
                      className="rounded-md p-1 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-rose-600 dark:hover:bg-zinc-800 dark:hover:text-rose-400"
                      title="Retirer cette relation"
                      aria-label="Retirer cette relation"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
