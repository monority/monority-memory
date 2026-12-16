import React, { useState } from 'react';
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
          <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            Propositions IA à valider
          </h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Rien n’entre dans votre mémoire validée sans votre accord explicite. Chaque proposition pointe vers son extrait exact dans la source.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-md border border-zinc-200 bg-white p-1 dark:border-zinc-800 dark:bg-zinc-900">
          {(
            [
              ['pending', `À valider (${pendingCount})`],
              ['deferred', `Différées (${deferredCount})`],
              ['history', 'Historique'],
            ] as Array<[ProposalFilter, string]>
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
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-lg border border-dashed border-zinc-300 bg-white px-6 py-12 text-center dark:border-zinc-700 dark:bg-zinc-900">
          <Sparkles className="mx-auto h-7 w-7 text-zinc-400" />
          <p className="mt-2.5 text-sm font-medium text-zinc-900 dark:text-zinc-100">
            {filter === 'pending'
              ? 'Aucune proposition IA en attente'
              : filter === 'deferred'
                ? 'Aucune proposition différée'
                : 'Aucune proposition traitée pour le moment'}
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Lancez « Analyser avec l’IA » depuis l’Inbox ou depuis l’onglet Sources d’un projet pour extraire des candidats sourcés.
          </p>
        </div>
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
              <article
                key={p.id}
                className={`rounded-lg border p-5 ${
                  isPending
                    ? 'border-dashed border-amber-300 bg-amber-50/25 dark:border-amber-700/70 dark:bg-amber-950/10'
                    : 'border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900'
                }`}
              >
                {/* Metadata Header (Zero-pill inline typographic run) */}
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                    <StatusText status={p.status} />
                    <span>·</span>
                    <span className="font-medium text-zinc-800 dark:text-zinc-200">
                      {TASK_LABELS[p.task_type]}
                    </span>
                    <span>·</span>
                    <span className="font-mono text-[11px]">{p.model}</span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">{formatDateTime(p.generated_at)}</span>
                  </div>

                  {isReviewable && !isEditing && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleAccept(p, false)}
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Accepter & valider
                      </button>
                      {content.kind !== 'classification' && (
                        <button
                          type="button"
                          onClick={() => startEditing(p)}
                          className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Modifier
                        </button>
                      )}
                      {p.status === 'Proposed' ? (
                        <button
                          type="button"
                          onClick={() => handleReviewStatus(p.id, 'Deferred')}
                          className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2.5 py-1.5 text-xs text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300"
                        >
                          <Clock className="h-3.5 w-3.5" />
                          Différer
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleReviewStatus(p.id, 'Proposed')}
                          className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2.5 py-1.5 text-xs text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Remettre en attente
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleReviewStatus(p.id, 'Rejected')}
                        className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2 py-1.5 text-xs text-rose-700 hover:bg-rose-50 dark:border-rose-900/60 dark:text-rose-400"
                        title="Rejeter la proposition"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Proposal Content OR Inline Edit Form */}
                {isEditing ? (
                  <div className="mt-4 space-y-3 rounded-md border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
                    {content.kind === 'decision' && (
                      <>
                        <div>
                          <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                            Question tranchée
                          </label>
                          <input
                            type="text"
                            value={editQuestion}
                            onChange={(e) => setEditQuestion(e.target.value)}
                            className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                            Choix retenu
                          </label>
                          <input
                            type="text"
                            value={editChoice}
                            onChange={(e) => setEditChoice(e.target.value)}
                            className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                            Raisonnement
                          </label>
                          <textarea
                            rows={2}
                            value={editReasoning}
                            onChange={(e) => setEditReasoning(e.target.value)}
                            className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                          />
                        </div>
                      </>
                    )}

                    {content.kind === 'knowledge_item' && (
                      <>
                        <div>
                          <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                            Catégorie
                          </label>
                          <select
                            value={editCategory}
                            onChange={(e) => setEditCategory(e.target.value as KnowledgeCategory)}
                            className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                          >
                            {Object.entries(KNOWLEDGE_CATEGORY_LABELS).map(([k, lbl]) => (
                              <option key={k} value={k}>
                                {lbl}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                            Titre
                          </label>
                          <input
                            type="text"
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                            Contenu
                          </label>
                          <textarea
                            rows={2}
                            value={editBody}
                            onChange={(e) => setEditBody(e.target.value)}
                            className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                          />
                        </div>
                      </>
                    )}

                    {content.kind === 'open_question' && (
                      <>
                        <div>
                          <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                            Question
                          </label>
                          <input
                            type="text"
                            value={editQuestion}
                            onChange={(e) => setEditQuestion(e.target.value)}
                            className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                            Contexte
                          </label>
                          <textarea
                            rows={2}
                            value={editContext}
                            onChange={(e) => setEditContext(e.target.value)}
                            className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                          />
                        </div>
                      </>
                    )}

                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
                      >
                        <X className="h-3.5 w-3.5" />
                        Annuler
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAccept(p, true)}
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Valider avec ces modifications
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3">
                    {content.kind === 'decision' && (
                      <>
                        <h3 className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50">
                          {content.question}
                        </h3>
                        <p className="mt-1 text-sm text-zinc-800 dark:text-zinc-200">
                          <span className="font-medium">Choix proposé : </span>
                          {content.choice}
                        </p>
                        {content.reasoning && (
                          <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                            {content.reasoning}
                          </p>
                        )}
                      </>
                    )}

                    {content.kind === 'knowledge_item' && (
                      <>
                        <div className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                          Catégorie : {KNOWLEDGE_CATEGORY_LABELS[content.category]}
                        </div>
                        <h3 className="mt-0.5 font-display text-base font-semibold text-zinc-950 dark:text-zinc-50">
                          {content.title}
                        </h3>
                        <p className="mt-1 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                          {content.body}
                        </p>
                      </>
                    )}

                    {content.kind === 'open_question' && (
                      <>
                        <h3 className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50">
                          {content.question}
                        </h3>
                        {content.context && (
                          <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                            {content.context}
                          </p>
                        )}
                      </>
                    )}

                    {content.kind === 'classification' && (
                      <div className="space-y-1.5">
                        <div className="text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                          Rattacher « {src?.title ?? 'Source'} » aux projets suivants :
                        </div>
                        <ul className="space-y-1 text-xs text-zinc-700 dark:text-zinc-300">
                          {content.suggested_projects.map((sp) => (
                            <li key={sp.project_id} className="flex flex-wrap items-baseline gap-2">
                              <span className="font-medium text-zinc-900 dark:text-zinc-100">
                                {sp.project_name}
                              </span>
                              <span className="font-mono tabular-nums text-zinc-500">
                                ({Math.round(sp.confidence * 100)} %)
                              </span>
                              <span className="text-zinc-500">— {sp.rationale}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {/* Target Project Selector when accepting from Inbox or changing destination */}
                {isReviewable && content.kind !== 'classification' && activeProjects.length > 0 && (
                  <div className="mt-3.5 flex flex-wrap items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
                    <FolderGit2 className="h-3.5 w-3.5 text-zinc-400" />
                    <span>Projet de destination :</span>
                    <select
                      value={getTargetProjectId(p)}
                      onChange={(e) =>
                        setProjectOverrides((prev) => ({ ...prev, [p.id]: e.target.value }))
                      }
                      className="rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-800 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                    >
                      {activeProjects.map((proj) => (
                        <option key={proj.id} value={proj.id}>
                          {proj.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Deterministically Anchored Citations */}
                {refs.length > 0 && (
                  <div className="mt-3.5 flex flex-col gap-1.5 border-t border-amber-200/70 pt-3 dark:border-amber-900/50">
                    {refs.map((ref) => {
                      if (ref.source_purged || !ref.source_id) {
                        return (
                          <div
                            key={ref.id}
                            className="flex items-center gap-1.5 text-xs text-zinc-500"
                          >
                            <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
                            <span>Extrait purgé avec sa source d’origine</span>
                          </div>
                        );
                      }
                      const refSrc = db.sources.find((s) => s.id === ref.source_id);
                      return (
                        <button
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
                          className="group flex items-start gap-2 text-left text-xs text-zinc-600 transition-colors hover:text-indigo-700 dark:text-zinc-400 dark:hover:text-indigo-300"
                        >
                          <Link2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-400 group-hover:text-indigo-600" />
                          <span className="leading-relaxed">
                            <span className="font-medium text-zinc-800 group-hover:text-indigo-700 dark:text-zinc-200 dark:group-hover:text-indigo-300">
                              {refSrc?.title ?? 'Source'}
                            </span>
                            {ref.quote && (
                              <span className="ml-1.5 italic text-zinc-500 dark:text-zinc-400">
                                « {ref.quote} »
                              </span>
                            )}
                            {ref.char_start !== null && ref.char_end !== null && (
                              <span className="ml-1.5 font-mono text-[11px] tabular-nums text-emerald-700 dark:text-emerald-400">
                                · ancré ({ref.char_start}–{ref.char_end})
                              </span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
