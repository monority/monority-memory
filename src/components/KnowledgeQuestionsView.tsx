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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-md border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
        >
          <option value="all">Toutes les catégories</option>
          {Object.entries(KNOWLEDGE_CATEGORY_LABELS).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>

        {!isArchived && (
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700"
          >
            <Plus className="h-3.5 w-3.5" />
            Ajouter une connaissance
          </button>
        )}
      </div>

      {showCreate && !isArchived && (
        <form
          onSubmit={handleCreate}
          className="space-y-4 rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              Nouvelle connaissance structurée
            </h2>
            <button type="button" onClick={() => setShowCreate(false)} className="text-zinc-400">
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">Catégorie</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as KnowledgeCategory)}
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              >
                {Object.entries(KNOWLEDGE_CATEGORY_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">Statut</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'Confirmed' | 'Proposed')}
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              >
                <option value="Confirmed">Confirmée (fait établi)</option>
                <option value="Proposed">Proposée (à vérifier)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">Source (optionnel)</label>
              <select
                value={sourceId}
                onChange={(e) => setSourceId(e.target.value)}
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              >
                <option value="">Aucune</option>
                {projectSources.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">Titre *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex. Plafond budgétaire travaux, Règle de chiffrement…"
              className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">Contenu *</label>
            <textarea
              rows={3}
              required
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
            />
          </div>

          {sourceId && (
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Extrait exact de la source (optionnel)
              </label>
              <input
                type="text"
                value={quote}
                onChange={(e) => setQuote(e.target.value)}
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>
          )}

          <div className="flex justify-end gap-2">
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
              Enregistrer
            </button>
          </div>
        </form>
      )}

      {items.length === 0 ? (
        <div className="rounded-lg border border-zinc-200 bg-white px-6 py-10 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900">
          Aucune connaissance dans cette catégorie.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((k) => {
            const isProposed = k.status === 'Proposed';
            return (
              <article
                key={k.id}
                className={`rounded-lg border p-5 ${
                  isProposed
                    ? 'border-dashed border-amber-300 bg-amber-50/25 dark:border-amber-700/70 dark:bg-amber-950/10'
                    : 'border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                      <StatusText status={k.status} />
                      <span>·</span>
                      <span className="font-medium text-zinc-700 dark:text-zinc-300">
                        {KNOWLEDGE_CATEGORY_LABELS[k.category]}
                      </span>
                      <span>·</span>
                      <span>{formatShortDate(k.updated_at)}</span>
                    </div>
                    <h3 className="mt-1.5 font-display text-base font-semibold text-zinc-950 dark:text-zinc-50">
                      {k.title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                      {k.body}
                    </p>
                  </div>

                  {!isArchived && (
                    <div className="flex shrink-0 items-center gap-1.5">
                      {k.status === 'Proposed' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleTransition(k.id, 'Confirmed')}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Confirmer
                          </button>
                          <button
                            type="button"
                            onClick={() => handleTransition(k.id, 'Rejected')}
                            className="rounded-md border border-zinc-200 px-2 py-1.5 text-xs text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300"
                          >
                            Rejeter
                          </button>
                        </>
                      )}
                      {k.status === 'Confirmed' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleTransition(k.id, 'Historical')}
                            className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2.5 py-1.5 text-xs text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                          >
                            <History className="h-3.5 w-3.5" />
                            Historique
                          </button>
                          <button
                            type="button"
                            onClick={() => handleTransition(k.id, 'Archived')}
                            className="rounded-md border border-zinc-200 p-1.5 text-zinc-500 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
                            title="Archiver"
                          >
                            <Archive className="h-3.5 w-3.5" />
                          </button>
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
              </article>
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
      <div className="flex items-center justify-between">
        <div className="text-xs text-zinc-500 dark:text-zinc-400">
          {questions.filter((q) => q.status === 'Open').length} ouverte(s) ·{' '}
          {questions.filter((q) => q.status === 'Answered').length} résolue(s)
        </div>
        {!isArchived && (
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700"
          >
            <Plus className="h-3.5 w-3.5" />
            Nouvelle question ouverte
          </button>
        )}
      </div>

      {showCreate && !isArchived && (
        <form
          onSubmit={handleCreate}
          className="space-y-3 rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900"
        >
          <div>
            <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">Question *</label>
            <input
              type="text"
              required
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Quel point reste à arbitrer ou clarifier ?"
              className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">Contexte (optionnel)</label>
            <textarea
              rows={2}
              value={context}
              onChange={(e) => setContext(e.target.value)}
              className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-md px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="rounded-md bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
            >
              Ajouter
            </button>
          </div>
        </form>
      )}

      {questions.length === 0 ? (
        <div className="rounded-lg border border-zinc-200 bg-white px-6 py-10 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900">
          Aucune question enregistrée pour ce projet.
        </div>
      ) : (
        <div className="space-y-3">
          {questions.map((q) => {
            const resolved = getResolvedLabel(q);
            return (
              <article
                key={q.id}
                className="rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                      <StatusText status={q.status} />
                      <span>·</span>
                      <span>{formatShortDate(q.updated_at)}</span>
                    </div>
                    <h3 className="mt-1.5 font-display text-base font-semibold text-zinc-950 dark:text-zinc-50">
                      {q.question}
                    </h3>
                    {q.context && (
                      <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{q.context}</p>
                    )}
                    {resolved && (
                      <button
                        type="button"
                        onClick={() => onNavigateTab(resolved.tab, q.resolved_by_entity_id ?? undefined)}
                        className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-400"
                      >
                        <Link2 className="h-3.5 w-3.5" />
                        Résolue par · {resolved.label}
                      </button>
                    )}
                  </div>

                  {!isArchived && (
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      {q.status === 'Open' && (
                        <>
                          <button
                            type="button"
                            onClick={() => openResolveModal(q)}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Résoudre
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQuickStatus(q.id, 'Deferred')}
                            className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2.5 py-1.5 text-xs text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300"
                          >
                            <Clock className="h-3.5 w-3.5" />
                            Différer
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQuickStatus(q.id, 'Dismissed')}
                            className="rounded-md border border-zinc-200 p-1.5 text-zinc-500 hover:bg-zinc-50 dark:border-zinc-700"
                            title="Écarter"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                      {q.status !== 'Open' && (
                        <button
                          type="button"
                          onClick={() => handleQuickStatus(q.id, 'Open')}
                          className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2.5 py-1.5 text-xs text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Rouvrir
                        </button>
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
              </article>
            );
          })}
        </div>
      )}

      {/* Resolve Modal */}
      {resolvingQ && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 p-4 backdrop-blur-[1px]"
          onClick={() => setResolvingQ(null)}
        >
          <form
            onSubmit={handleResolveSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg space-y-4 rounded-lg border border-zinc-200 bg-white p-6 shadow-xl dark:border-zinc-800 dark:bg-zinc-900"
          >
            <div>
              <div className="text-xs text-zinc-500">Résoudre la question</div>
              <h3 className="mt-1 font-display text-base font-semibold text-zinc-950 dark:text-zinc-50">
                {resolvingQ.question}
              </h3>
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Relier la réponse à un élément du projet (recommandé)
              </label>
              <select
                value={resolveType}
                onChange={(e) => {
                  const val = e.target.value as 'none' | 'decision' | 'knowledge_item' | 'document';
                  setResolveType(val);
                  if (val === 'decision') setResolveTargetId(projectDecisions[0]?.id ?? '');
                  else if (val === 'knowledge_item') setResolveTargetId(projectKnowledge[0]?.id ?? '');
                  else if (val === 'document') setResolveTargetId(projectDocs[0]?.id ?? '');
                  else setResolveTargetId('');
                }}
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              >
                <option value="decision">Une décision ({projectDecisions.length})</option>
                <option value="knowledge_item">Une connaissance ({projectKnowledge.length})</option>
                <option value="document">Un document ({projectDocs.length})</option>
                <option value="none">Marquer résolue sans lien spécifique</option>
              </select>
            </div>
            {resolveType !== 'none' && (
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">Élément cible</label>
                <select
                  value={resolveTargetId}
                  onChange={(e) => setResolveTargetId(e.target.value)}
                  className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                >
                  {resolveType === 'decision' &&
                    projectDecisions.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.question} → {d.choice}
                      </option>
                    ))}
                  {resolveType === 'knowledge_item' &&
                    projectKnowledge.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.title}
                      </option>
                    ))}
                  {resolveType === 'document' &&
                    projectDocs.map((doc) => (
                      <option key={doc.id} value={doc.id}>
                        {doc.title}
                      </option>
                    ))}
                </select>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setResolvingQ(null)}
                className="rounded-md px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="rounded-md bg-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
              >
                Marquer résolue
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
