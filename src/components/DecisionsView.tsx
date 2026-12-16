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
        <div className="no-scrollbar flex max-w-full items-center gap-1 overflow-x-auto rounded-md border border-zinc-200 bg-white p-1 dark:border-zinc-800 dark:bg-zinc-900">
          {(
            [
              ['active', 'Actives'],
              ['proposed', 'Proposées'],
              ['superseded', 'Historique'],
              ['all', 'Toutes'],
            ] as Array<[FilterMode, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`rounded-sm px-3 py-1 text-xs font-medium transition-colors ${
                filter === key
                  ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                  : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {!isArchived && (
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-indigo-700"
          >
            <Plus className="h-3.5 w-3.5" />
            Nouvelle décision
          </button>
        )}
      </div>

      {/* Create Decision Form */}
      {showCreate && !isArchived && (
        <form
          onSubmit={handleCreate}
          className="space-y-4 rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              Enregistrer une décision
            </h2>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Question tranchée *
              </label>
              <input
                type="text"
                required
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ex. Quel type d’isolant retenir pour les rampants ?"
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Choix retenu *
              </label>
              <input
                type="text"
                required
                value={choice}
                onChange={(e) => setChoice(e.target.value)}
                placeholder="Ex. Laine de bois 240 mm (R = 6,3)"
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Contexte (optionnel)
              </label>
              <textarea
                rows={2}
                value={context}
                onChange={(e) => setContext(e.target.value)}
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Raisonnement / Pourquoi ce choix ?
              </label>
              <textarea
                rows={2}
                value={reasoning}
                onChange={(e) => setReasoning(e.target.value)}
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Alternatives écartées (1 par ligne)
              </label>
              <textarea
                rows={2}
                value={alternativesText}
                onChange={(e) => setAlternativesText(e.target.value)}
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Conséquences / impacts (1 par ligne)
              </label>
              <textarea
                rows={2}
                value={consequencesText}
                onChange={(e) => setConsequencesText(e.target.value)}
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
          </div>

          <div className="grid gap-4 border-t border-zinc-100 pt-4 sm:grid-cols-3 dark:border-zinc-800">
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Statut initial
              </label>
              <select
                value={initialStatus}
                onChange={(e) => setInitialStatus(e.target.value as 'Proposed' | 'Validated')}
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              >
                <option value="Validated">Validée (décision actée)</option>
                <option value="Proposed">Proposée (à confirmer)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Source justificative (optionnel)
              </label>
              <select
                value={sourceId}
                onChange={(e) => setSourceId(e.target.value)}
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              >
                <option value="">Aucune source</option>
                {projectSources.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Extrait exact de la source
              </label>
              <input
                type="text"
                value={quote}
                disabled={!sourceId}
                onChange={(e) => setQuote(e.target.value)}
                placeholder="Phrase exacte issue de la source"
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-xs font-mono disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-md px-3 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="rounded-md bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
            >
              Enregistrer la décision
            </button>
          </div>
        </form>
      )}

      {/* Decision List */}
      {filtered.length === 0 ? (
        <div className="rounded-lg border border-zinc-200 bg-white px-6 py-10 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
          Aucune décision dans cette vue.
        </div>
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
              <article
                key={d.id}
                className={`rounded-lg border p-5 transition-colors ${
                  isProposed
                    ? 'border-dashed border-amber-300 bg-amber-50/25 dark:border-amber-700/70 dark:bg-amber-950/10'
                    : isFocused
                      ? 'border-indigo-400 bg-white dark:border-indigo-500 dark:bg-zinc-900'
                      : 'border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                      <StatusText status={d.status} />
                      <span>·</span>
                      <span className="font-mono tabular-nums">rév. {d.entity_revision}</span>
                      <span>·</span>
                      <span>{formatShortDate(d.updated_at)}</span>
                      {supersedesOld && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1 text-indigo-700 dark:text-indigo-400">
                            <GitBranch className="h-3 w-3" />
                            Remplace : « {supersedesOld.choice} »
                          </span>
                        </>
                      )}
                    </div>
                    <h3
                      className={`mt-1.5 font-display text-base font-semibold ${
                        isSuperseded
                          ? 'text-zinc-500 line-through dark:text-zinc-400'
                          : 'text-zinc-950 dark:text-zinc-50'
                      }`}
                    >
                      {d.question}
                    </h3>
                    <p className="mt-1.5 text-sm text-zinc-800 dark:text-zinc-200">
                      <span className="font-medium text-zinc-950 dark:text-zinc-50">Choix : </span>
                      {d.choice}
                    </p>
                  </div>

                  {/* Actions */}
                  {!isArchived && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isProposed && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleValidate(d.id)}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Valider
                          </button>
                          <button
                            type="button"
                            onClick={() => handleTransition(d.id, 'Rejected')}
                            className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Rejeter
                          </button>
                        </>
                      )}
                      {d.status === 'Validated' && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEdit(d)}
                            className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            Réviser
                          </button>
                          <button
                            type="button"
                            onClick={() => openSupersede(d)}
                            className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                          >
                            <GitBranch className="h-3.5 w-3.5" />
                            Remplacer
                          </button>
                          <button
                            type="button"
                            onClick={() => handleTransition(d.id, 'Archived')}
                            className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2 py-1.5 text-xs text-zinc-500 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800"
                            title="Archiver"
                          >
                            <Archive className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {replacedBy && (
                  <div className="mt-3 flex items-center gap-2 rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300">
                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
                    <span>
                      Remplacée par : <strong className="font-medium">{replacedBy.choice}</strong>
                    </span>
                  </div>
                )}

                {(d.context || d.reasoning || d.alternatives.length > 0 || d.consequences.length > 0) && (
                  <div className="mt-3.5 grid gap-3 border-t border-zinc-100 pt-3.5 text-xs sm:grid-cols-2 dark:border-zinc-800">
                    {d.context && (
                      <div>
                        <div className="font-medium text-zinc-500 dark:text-zinc-400">Contexte</div>
                        <p className="mt-0.5 leading-relaxed text-zinc-700 dark:text-zinc-300">{d.context}</p>
                      </div>
                    )}
                    {d.reasoning && (
                      <div>
                        <div className="font-medium text-zinc-500 dark:text-zinc-400">Raisonnement</div>
                        <p className="mt-0.5 leading-relaxed text-zinc-700 dark:text-zinc-300">{d.reasoning}</p>
                      </div>
                    )}
                    {d.alternatives.length > 0 && (
                      <div>
                        <div className="font-medium text-zinc-500 dark:text-zinc-400">Alternatives écartées</div>
                        <ul className="mt-0.5 list-disc space-y-0.5 pl-4 text-zinc-600 dark:text-zinc-400">
                          {d.alternatives.map((a, idx) => (
                            <li key={idx}>{a}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {d.consequences.length > 0 && (
                      <div>
                        <div className="font-medium text-zinc-500 dark:text-zinc-400">Conséquences</div>
                        <ul className="mt-0.5 list-disc space-y-0.5 pl-4 text-zinc-600 dark:text-zinc-400">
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
                  <div className="mt-3 border-t border-zinc-100 pt-2.5 dark:border-zinc-800/80">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedHistoryIds((prev) => ({ ...prev, [d.id]: !prev[d.id] }))
                      }
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
                    >
                      <History className="h-3.5 w-3.5" />
                      Historique des révisions ({revisions.length})
                    </button>
                    {historyOpen && (
                      <ol className="mt-2.5 space-y-2 border-l border-zinc-200 pl-3.5 dark:border-zinc-800">
                        {revisions.map((rev) => (
                          <li key={rev.id} className="text-xs">
                            <div className="flex flex-wrap items-center gap-2 text-zinc-500 dark:text-zinc-400">
                              <span className="font-mono font-medium text-zinc-800 dark:text-zinc-200">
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
                            <div className="mt-0.5 text-zinc-700 dark:text-zinc-300">
                              Choix : {rev.snapshot_json.choice}
                            </div>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Edit (Revision) Modal */}
      {editingDecision && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 p-4 backdrop-blur-[1px]"
          onClick={() => setEditingDecision(null)}
        >
          <form
            onSubmit={handleSaveEdit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl space-y-4 rounded-lg border border-zinc-200 bg-white p-6 shadow-xl dark:border-zinc-800 dark:bg-zinc-900"
          >
            <h3 className="font-display text-lg font-semibold text-zinc-950 dark:text-zinc-50">
              Réviser la décision (créera la révision {editingDecision.entity_revision + 1})
            </h3>
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">Question</label>
              <input
                type="text"
                required
                value={editQuestion}
                onChange={(e) => setEditQuestion(e.target.value)}
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">Choix</label>
              <input
                type="text"
                required
                value={editChoice}
                onChange={(e) => setEditChoice(e.target.value)}
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">Raisonnement</label>
              <textarea
                rows={2}
                value={editReasoning}
                onChange={(e) => setEditReasoning(e.target.value)}
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Motif de la révision *
              </label>
              <input
                type="text"
                required
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="Ex. Précision suite au devis reçu"
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingDecision(null)}
                className="rounded-md px-3 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="rounded-md bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
              >
                Enregistrer la révision
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Supersede Modal */}
      {supersedingDecision && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 p-4 backdrop-blur-[1px]"
          onClick={() => setSupersedingDecision(null)}
        >
          <form
            onSubmit={handleSupersedeSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl space-y-4 rounded-lg border border-zinc-200 bg-white p-6 shadow-xl dark:border-zinc-800 dark:bg-zinc-900"
          >
            <div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                L’ancienne décision (« {supersedingDecision.choice} ») passera au statut Remplacée et restera consultable.
              </div>
              <h3 className="mt-1 font-display text-lg font-semibold text-zinc-950 dark:text-zinc-50">
                Remplacer par une nouvelle décision
              </h3>
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">Question</label>
              <input
                type="text"
                required
                value={supQuestion}
                onChange={(e) => setSupQuestion(e.target.value)}
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Nouveau choix retenu *
              </label>
              <input
                type="text"
                required
                value={supChoice}
                onChange={(e) => setSupChoice(e.target.value)}
                placeholder="Ex. Ouate de cellulose soufflée 300 mm"
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Pourquoi ce changement ?
              </label>
              <textarea
                rows={3}
                value={supReasoning}
                onChange={(e) => setSupReasoning(e.target.value)}
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSupersedingDecision(null)}
                className="rounded-md px-3 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="rounded-md bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
              >
                Valider le remplacement
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
