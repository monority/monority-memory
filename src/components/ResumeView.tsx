import React, { useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  BookmarkCheck,
  Camera,
  Check,
  CircleDashed,
  Edit3,
  FileText,
  HelpCircle,
  Loader2,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { cmdCreateSnapshot, cmdUpdateProject } from '../domain/store';
import type { MemoryDatabase, Project, ProjectStatus, Snapshot } from '../domain/types';
import { KNOWLEDGE_CATEGORY_LABELS } from '../domain/types';
import type { ResumeApiResponse } from '../services/aiClient';
import { requestResumeSynthesis } from '../services/aiClient';
import type { SourceInspectionTarget } from './StatusText';
import { formatDateTime, formatShortDate, ProvenanceList, StatusText } from './StatusText';

export type ProjectTab =
  | 'resume'
  | 'decisions'
  | 'knowledge'
  | 'questions'
  | 'sources'
  | 'documents'
  | 'intelligence'
  | 'history';

export function ResumeView({
  db,
  project,
  aiEnabled,
  onOpenProposals,
  onDbChange,
  onNavigateTab,
  onInspectSource,
  onNotify,
}: {
  db: MemoryDatabase;
  project: Project;
  aiEnabled: boolean;
  onOpenProposals: () => void;
  onDbChange: (db: MemoryDatabase) => void;
  onNavigateTab: (tab: ProjectTab, focusEntityId?: string) => void;
  onInspectSource: (target: SourceInspectionTarget) => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}) {
  const [editingMeta, setEditingMeta] = useState(false);
  const [objectiveInput, setObjectiveInput] = useState(project.objective ?? '');
  const [phaseInput, setPhaseInput] = useState(project.phase ?? '');
  const [summaryInput, setSummaryInput] = useState(project.summary ?? '');
  const [statusInput, setStatusInput] = useState<ProjectStatus>(project.status);

  const [showSnapshotForm, setShowSnapshotForm] = useState(false);
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [activeSnapshot, setActiveSnapshot] = useState<Snapshot | null>(null);

  const [loadingSynthesis, setLoadingSynthesis] = useState(false);
  const [proposedSynthesis, setProposedSynthesis] = useState<ResumeApiResponse | null>(null);

  const isArchived = project.status === 'Archived';
  const pendingAIProposalsCount = db.ai_proposals.filter(
    (p) => !p.deleted_at && p.status === 'Proposed' && (p.project_id === project.id || p.project_id === null),
  ).length;

  const handleGenerateSynthesis = async () => {
    setLoadingSynthesis(true);
    try {
      const result = await requestResumeSynthesis(db, project);
      setProposedSynthesis(result);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erreur lors de la synthèse IA.', 'error');
    } finally {
      setLoadingSynthesis(false);
    }
  };

  const handleApplySynthesisSummary = () => {
    if (!proposedSynthesis?.summary) return;
    const res = cmdUpdateProject(db, {
      project_id: project.id,
      summary: proposedSynthesis.summary,
    });
    if (!res.ok) {
      onNotify(res.error.message, 'error');
      return;
    }
    onDbChange(res.data.db);
    setProposedSynthesis(null);
    onNotify('Synthèse appliquée comme état de reprise du projet.');
  };

  const validatedDecisions = db.decisions.filter(
    (d) => d.project_id === project.id && !d.deleted_at && d.status === 'Validated',
  );
  const proposedDecisions = db.decisions.filter(
    (d) => d.project_id === project.id && !d.deleted_at && d.status === 'Proposed',
  );
  const confirmedKnowledge = db.knowledge_items.filter(
    (k) =>
      k.project_id === project.id &&
      !k.deleted_at &&
      k.status === 'Confirmed' &&
      k.category !== 'hypothesis' &&
      k.category !== 'risk',
  );
  const hypothesesAndRisks = db.knowledge_items.filter(
    (k) =>
      k.project_id === project.id &&
      !k.deleted_at &&
      k.status === 'Confirmed' &&
      (k.category === 'hypothesis' || k.category === 'risk'),
  );
  const proposedKnowledge = db.knowledge_items.filter(
    (k) => k.project_id === project.id && !k.deleted_at && k.status === 'Proposed',
  );
  const openQuestions = db.open_questions.filter(
    (q) => q.project_id === project.id && !q.deleted_at && q.status === 'Open',
  );
  const activeDocs = db.documents
    .filter((d) => d.project_id === project.id && !d.deleted_at && d.current_version_id)
    .map((d) => ({
      doc: d,
      version: db.document_versions.find((v) => v.id === d.current_version_id) ?? null,
    }));
  const linkedSources = db.project_sources
    .filter((ps) => ps.project_id === project.id && !ps.deleted_at)
    .map((ps) => db.sources.find((s) => s.id === ps.source_id && !s.deleted_at))
    .filter((s): s is NonNullable<typeof s> => Boolean(s));
  const projectSnapshots = db.snapshots.filter((s) => s.project_id === project.id);
  const recentEvents = db.events.filter((e) => e.project_id === project.id).slice(0, 6);

  const startEditing = () => {
    setObjectiveInput(project.objective ?? '');
    setPhaseInput(project.phase ?? '');
    setSummaryInput(project.summary ?? '');
    setStatusInput(project.status);
    setEditingMeta(true);
  };

  const handleSaveMeta = (e: React.FormEvent) => {
    e.preventDefault();
    const res = cmdUpdateProject(db, {
      project_id: project.id,
      objective: objectiveInput.trim() || null,
      phase: phaseInput.trim() || null,
      summary: summaryInput.trim() || null,
      status: statusInput,
    });
    if (!res.ok) {
      onNotify(res.error.message, 'error');
      return;
    }
    onDbChange(res.data.db);
    setEditingMeta(false);
    onNotify('Fiche projet mise à jour.');
  };

  const handleToggleArchive = () => {
    const nextStatus: ProjectStatus = isArchived ? 'Active' : 'Archived';
    const res = cmdUpdateProject(db, { project_id: project.id, status: nextStatus });
    if (!res.ok) {
      onNotify(res.error.message, 'error');
      return;
    }
    onDbChange(res.data.db);
    onNotify(isArchived ? 'Projet réactivé.' : 'Projet archivé (lecture seule).');
  };

  const handleCreateSnapshot = (e: React.FormEvent) => {
    e.preventDefault();
    const res = cmdCreateSnapshot(db, {
      project_id: project.id,
      label: snapshotLabel.trim() || undefined,
    });
    if (!res.ok) {
      onNotify(res.error.message, 'error');
      return;
    }
    onDbChange(res.data.db);
    setSnapshotLabel('');
    setShowSnapshotForm(false);
    onNotify('Snapshot immuable enregistré.');
  };

  return (
    <div className="space-y-8">
      {/* Archived read-only banner */}
      {isArchived && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-300 bg-zinc-100/80 px-4 py-3 dark:border-zinc-700 dark:bg-zinc-900">
          <div className="flex items-center gap-2.5 text-sm text-zinc-700 dark:text-zinc-300">
            <Archive className="h-4 w-4 text-zinc-500" />
            <span>Ce projet est archivé en lecture seule. Vous pouvez le consulter ou le réactiver à tout moment.</span>
          </div>
          <button
            type="button"
            onClick={handleToggleArchive}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Désarchiver le projet
          </button>
        </div>
      )}

      {/* Header & Objective Card */}
      <section className="rounded-lg border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
        {editingMeta ? (
          <form onSubmit={handleSaveMeta} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Phase actuelle
                </label>
                <input
                  type="text"
                  value={phaseInput}
                  onChange={(e) => setPhaseInput(e.target.value)}
                  placeholder="Ex. Cadrage, Construction, Chiffrage…"
                  className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-950 focus:border-indigo-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Statut du projet
                </label>
                <select
                  value={statusInput}
                  onChange={(e) => setStatusInput(e.target.value as ProjectStatus)}
                  className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-950 focus:border-indigo-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50"
                >
                  <option value="Active">Actif</option>
                  <option value="Paused">En pause</option>
                  <option value="Archived">Archivé</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Objectif du projet
              </label>
              <input
                type="text"
                value={objectiveInput}
                onChange={(e) => setObjectiveInput(e.target.value)}
                placeholder="Quel résultat concret ce projet doit-il atteindre ?"
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-950 focus:border-indigo-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                État de reprise (où en est-on aujourd’hui ?)
              </label>
              <textarea
                rows={3}
                value={summaryInput}
                onChange={(e) => setSummaryInput(e.target.value)}
                placeholder="Résumé clair pour reprendre ce projet en 2 minutes après une coupure…"
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-950 focus:border-indigo-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingMeta(false)}
                className="rounded-md px-3 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
              >
                <Check className="h-3.5 w-3.5" />
                Enregistrer
              </button>
            </div>
          </form>
        ) : (
          <div>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                  <StatusText status={project.status} />
                  <span>·</span>
                  <span>Phase : {project.phase || 'Non définie'}</span>
                  <span>·</span>
                  <span className="font-mono tabular-nums">
                    Mis à jour le {formatShortDate(project.updated_at)}
                  </span>
                </div>
                <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                  {project.name}
                </h1>
              </div>

              {!isArchived && (
                <div className="flex flex-wrap items-center gap-2">
                  {aiEnabled && (
                    <button
                      type="button"
                      disabled={loadingSynthesis}
                      onClick={() => void handleGenerateSynthesis()}
                      className="inline-flex items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50/70 px-3 py-1.5 text-xs font-medium text-indigo-700 transition-colors hover:bg-indigo-100/70 disabled:opacity-50 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300"
                    >
                      {loadingSynthesis ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      {loadingSynthesis ? 'Synthèse…' : 'Synthèse assistée'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={startEditing}
                    className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Modifier le cadrage
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSnapshotForm((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-indigo-700"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    Figer un snapshot
                  </button>
                </div>
              )}
            </div>

            {project.objective ? (
              <div className="mt-4 border-t border-zinc-100 pt-4 dark:border-zinc-800">
                <div className="text-xs font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Objectif
                </div>
                <p className="mt-1 text-sm leading-relaxed text-zinc-900 dark:text-zinc-100">
                  {project.objective}
                </p>
              </div>
            ) : (
              <div className="mt-4 flex items-center justify-between gap-3 rounded-md border border-dashed border-amber-300 bg-amber-50/40 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/20 dark:text-amber-300">
                <span>Aucun objectif défini pour ce projet. Préciser l’objectif facilite la reprise après coupure.</span>
                {!isArchived && (
                  <button
                    type="button"
                    onClick={startEditing}
                    className="shrink-0 font-medium underline underline-offset-2"
                  >
                    Définir l’objectif
                  </button>
                )}
              </div>
            )}

            {project.summary && (
              <div className="mt-4 border-t border-zinc-100 pt-4 dark:border-zinc-800">
                <div className="text-xs font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Où en est le projet
                </div>
                <p className="mt-1 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                  {project.summary}
                </p>
              </div>
            )}

            {/* Key Counters Strip (Zero-pill clean tabular metrics) */}
            <div className="mt-5 grid grid-cols-2 gap-4 border-t border-zinc-100 pt-4 sm:grid-cols-4 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => onNavigateTab('decisions')}
                className="text-left transition-colors hover:text-indigo-600 dark:hover:text-indigo-400"
              >
                <div className="font-mono text-xl font-semibold tabular-nums text-zinc-950 dark:text-zinc-50">
                  {validatedDecisions.length}
                </div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400">
                  Décisions validées
                  {proposedDecisions.length > 0 && ` · ${proposedDecisions.length} en attente`}
                </div>
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('knowledge')}
                className="text-left transition-colors hover:text-indigo-600 dark:hover:text-indigo-400"
              >
                <div className="font-mono text-xl font-semibold tabular-nums text-zinc-950 dark:text-zinc-50">
                  {confirmedKnowledge.length + hypothesesAndRisks.length}
                </div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400">Connaissances confirmées</div>
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('questions')}
                className="text-left transition-colors hover:text-indigo-600 dark:hover:text-indigo-400"
              >
                <div className="font-mono text-xl font-semibold tabular-nums text-zinc-950 dark:text-zinc-50">
                  {openQuestions.length}
                </div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400">Questions ouvertes</div>
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('sources')}
                className="text-left transition-colors hover:text-indigo-600 dark:hover:text-indigo-400"
              >
                <div className="font-mono text-xl font-semibold tabular-nums text-zinc-950 dark:text-zinc-50">
                  {linkedSources.length}
                </div>
                <div className="text-xs text-zinc-500 dark:text-zinc-400">
                  Sources liées · {activeDocs.length} doc{activeDocs.length > 1 ? 's' : ''}
                </div>
              </button>
            </div>
          </div>
        )}

        {showSnapshotForm && (
          <form
            onSubmit={handleCreateSnapshot}
            className="mt-5 flex flex-wrap items-end gap-3 border-t border-zinc-200 pt-4 dark:border-zinc-800"
          >
            <div className="min-w-[240px] flex-1">
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Nom du snapshot immuable (optionnel)
              </label>
              <input
                type="text"
                value={snapshotLabel}
                onChange={(e) => setSnapshotLabel(e.target.value)}
                placeholder="Ex. Avant arbitrage devis, Fin de cadrage…"
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm text-zinc-950 focus:border-indigo-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50"
              />
            </div>
            <button
              type="submit"
              className="rounded-md bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
            >
              Enregistrer le snapshot
            </button>
            <button
              type="button"
              onClick={() => setShowSnapshotForm(false)}
              className="rounded-md px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
            >
              Annuler
            </button>
          </form>
        )}
      </section>

      {/* Pending AI Proposals Banner */}
      {pendingAIProposalsCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-amber-300 bg-amber-50/35 px-4 py-3 text-xs dark:border-amber-700/70 dark:bg-amber-950/15">
          <div className="flex items-center gap-2 text-zinc-800 dark:text-zinc-200">
            <CircleDashed className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              <strong>{pendingAIProposalsCount} proposition(s) IA</strong> attendent votre validation avant d’intégrer la mémoire établie.
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenProposals}
            className="inline-flex items-center gap-1 font-medium text-indigo-700 hover:underline dark:text-indigo-400"
          >
            Examiner les propositions <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Proposed Assisted Resume Synthesis (Dashed border, explicit validation required) */}
      {proposedSynthesis && (
        <section className="space-y-4 rounded-lg border border-dashed border-amber-300 bg-amber-50/25 p-5 dark:border-amber-700/70 dark:bg-amber-950/10">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                <StatusText status="Proposed" />
                <span>·</span>
                <span>Synthèse assistée de reprise</span>
                <span>·</span>
                <span className="font-mono text-[11px]">{proposedSynthesis.model}</span>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-zinc-900 dark:text-zinc-100">
                {proposedSynthesis.summary}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setProposedSynthesis(null)}
              className="rounded-md p-1 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
              aria-label="Fermer la proposition de synthèse"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid gap-4 border-t border-dashed border-amber-200 pt-3.5 text-xs sm:grid-cols-3 dark:border-amber-900/50">
            <div>
              <div className="font-semibold text-emerald-700 dark:text-emerald-400">Faits établis clés</div>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-zinc-700 dark:text-zinc-300">
                {proposedSynthesis.established_highlights.map((h, i) => (
                  <li key={i}>{h}</li>
                ))}
              </ul>
            </div>
            <div>
              <div className="font-semibold text-amber-700 dark:text-amber-400">Points de vigilance</div>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-zinc-700 dark:text-zinc-300">
                {proposedSynthesis.attention_points.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </div>
            <div>
              <div className="font-semibold text-indigo-700 dark:text-indigo-400">Prochaines étapes</div>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-zinc-700 dark:text-zinc-300">
                {proposedSynthesis.recommended_next_steps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-dashed border-amber-200 pt-3 dark:border-amber-900/50">
            <button
              type="button"
              onClick={() => setProposedSynthesis(null)}
              className="rounded-md px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
            >
              Ignorer
            </button>
            <button
              type="button"
              onClick={handleApplySynthesisSummary}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
            >
              <Check className="h-3.5 w-3.5" />
              Appliquer comme état de reprise
            </button>
          </div>
        </section>
      )}

      {/* Main Two-Column Resume Synthesis */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Column: Faits établis (Validated Decisions + Confirmed Knowledge + Active Docs) */}
        <div className="space-y-6 lg:col-span-7">
          {/* Validated Decisions */}
          <section className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5 dark:border-zinc-800">
              <div className="flex items-center gap-2">
                <BookmarkCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                  Décisions validées
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('decisions')}
                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
              >
                Tout voir <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            {validatedDecisions.length === 0 ? (
              <p className="px-5 py-6 text-sm text-zinc-500 dark:text-zinc-400">
                Aucune décision validée pour l’instant.
              </p>
            ) : (
              <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {validatedDecisions.map((d) => (
                  <li key={d.id} className="px-5 py-4">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                      <StatusText status={d.status} />
                      <span>·</span>
                      <span className="font-mono tabular-nums">rév. {d.entity_revision}</span>
                      {d.validated_at && (
                        <>
                          <span>·</span>
                          <span>{formatShortDate(d.validated_at)}</span>
                        </>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigateTab('decisions', d.id)}
                      className="mt-1 block text-left text-sm font-semibold text-zinc-950 transition-colors hover:text-indigo-700 dark:text-zinc-50 dark:hover:text-indigo-300"
                    >
                      {d.question}
                    </button>
                    <p className="mt-1 text-sm text-zinc-700 dark:text-zinc-300">
                      <span className="font-medium text-zinc-900 dark:text-zinc-100">Choix :</span> {d.choice}
                    </p>
                    {d.reasoning && (
                      <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                        {d.reasoning}
                      </p>
                    )}
                    <ProvenanceList
                      db={db}
                      targetType="decision"
                      targetId={d.id}
                      onInspectSource={onInspectSource}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Confirmed Facts / Constraints / Rules */}
          <section className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5 dark:border-zinc-800">
              <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                Repères & contraintes confirmés
              </h2>
              <button
                type="button"
                onClick={() => onNavigateTab('knowledge')}
                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
              >
                Connaissances <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            {confirmedKnowledge.length === 0 ? (
              <p className="px-5 py-6 text-sm text-zinc-500 dark:text-zinc-400">
                Aucune connaissance confirmée pour le moment.
              </p>
            ) : (
              <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {confirmedKnowledge.map((k) => (
                  <li key={k.id} className="px-5 py-4">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                      <StatusText status={k.status} />
                      <span>·</span>
                      <span className="font-medium text-zinc-700 dark:text-zinc-300">
                        {KNOWLEDGE_CATEGORY_LABELS[k.category]}
                      </span>
                    </div>
                    <h3 className="mt-1 text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                      {k.title}
                    </h3>
                    <p className="mt-1 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
                      {k.body}
                    </p>
                    <ProvenanceList
                      db={db}
                      targetType="knowledge_item"
                      targetId={k.id}
                      onInspectSource={onInspectSource}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Active Reference Documents */}
          <section className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5 dark:border-zinc-800">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-zinc-500" />
                <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                  Documents de référence actifs
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('documents')}
                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
              >
                Ouvrir <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            {activeDocs.length === 0 ? (
              <p className="px-5 py-6 text-sm text-zinc-500 dark:text-zinc-400">
                Aucun document publié.
              </p>
            ) : (
              <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {activeDocs.map(({ doc, version }) => (
                  <li key={doc.id} className="flex items-center justify-between gap-4 px-5 py-3.5">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onNavigateTab('documents', doc.id)}
                        className="truncate text-left text-sm font-medium text-zinc-950 hover:text-indigo-700 dark:text-zinc-50 dark:hover:text-indigo-300"
                      >
                        {doc.title}
                      </button>
                      <div className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                        <span className="font-mono tabular-nums">
                          Version {version?.version_number ?? 1}
                        </span>
                        <span> · Publiée le {formatShortDate(version?.updated_at ?? doc.updated_at)}</span>
                      </div>
                    </div>
                    <StatusText status="Active" />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Right Column: En attente / Hypothèses / Questions ouvertes / Snapshots / Sources */}
        <div className="space-y-6 lg:col-span-5">
          {/* Open Questions */}
          <section className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5 dark:border-zinc-800">
              <div className="flex items-center gap-2">
                <HelpCircle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                  Questions ouvertes à trancher
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('questions')}
                className="text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
              >
                Gérer
              </button>
            </div>
            {openQuestions.length === 0 ? (
              <p className="px-5 py-5 text-sm text-zinc-500 dark:text-zinc-400">
                Aucune question ouverte en attente.
              </p>
            ) : (
              <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {openQuestions.map((q) => (
                  <li key={q.id} className="px-5 py-3.5">
                    <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      {q.question}
                    </div>
                    {q.context && (
                      <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                        {q.context}
                      </p>
                    )}
                    <ProvenanceList
                      db={db}
                      targetType="open_question"
                      targetId={q.id}
                      onInspectSource={onInspectSource}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Hypotheses & Risks — Visually distinct from established facts */}
          {hypothesesAndRisks.length > 0 && (
            <section className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex items-center gap-2 border-b border-zinc-200 px-5 py-3.5 dark:border-zinc-800">
                <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                  Hypothèses & points de vigilance
                </h2>
              </div>
              <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {hypothesesAndRisks.map((item) => (
                  <li key={item.id} className="px-5 py-3.5">
                    <div className="text-xs font-medium text-amber-700 dark:text-amber-400">
                      {KNOWLEDGE_CATEGORY_LABELS[item.category]}
                    </div>
                    <div className="mt-0.5 text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      {item.title}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                      {item.body}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Proposed Items (Pending Human Validation — Dashed Border to guarantee visual distinction) */}
          {(proposedDecisions.length > 0 || proposedKnowledge.length > 0) && (
            <section className="rounded-lg border border-dashed border-amber-300 bg-amber-50/30 dark:border-amber-700/60 dark:bg-amber-950/10">
              <div className="flex items-center justify-between border-b border-dashed border-amber-200 px-5 py-3.5 dark:border-amber-800/50">
                <div className="flex items-center gap-2">
                  <CircleDashed className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                  <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                    Propositions non encore validées
                  </h2>
                </div>
              </div>
              <ul className="divide-y divide-amber-200/60 dark:divide-amber-900/40">
                {proposedDecisions.map((d) => (
                  <li key={d.id} className="px-5 py-3.5">
                    <div className="flex items-center gap-2 text-xs">
                      <StatusText status="Proposed" />
                      <span className="text-zinc-400">·</span>
                      <span className="text-zinc-600 dark:text-zinc-400">Décision</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigateTab('decisions', d.id)}
                      className="mt-1 block text-left text-sm font-medium text-zinc-900 hover:text-indigo-700 dark:text-zinc-100 dark:hover:text-indigo-300"
                    >
                      {d.question}
                    </button>
                    <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
                      Option envisagée : {d.choice}
                    </p>
                  </li>
                ))}
                {proposedKnowledge.map((k) => (
                  <li key={k.id} className="px-5 py-3.5">
                    <div className="flex items-center gap-2 text-xs">
                      <StatusText status="Proposed" />
                      <span className="text-zinc-400">·</span>
                      <span className="text-zinc-600 dark:text-zinc-400">
                        {KNOWLEDGE_CATEGORY_LABELS[k.category]}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigateTab('knowledge')}
                      className="mt-1 block text-left text-sm font-medium text-zinc-900 hover:text-indigo-700 dark:text-zinc-100 dark:hover:text-indigo-300"
                    >
                      {k.title}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Snapshots History */}
          <section className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5 dark:border-zinc-800">
              <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                Snapshots figés ({projectSnapshots.length})
              </h2>
            </div>
            {projectSnapshots.length === 0 ? (
              <p className="px-5 py-5 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                Aucun snapshot enregistré. Utilisez « Figer un snapshot » pour conserver une photographie datée de l’état du projet.
              </p>
            ) : (
              <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {projectSnapshots.map((snap) => (
                  <li key={snap.id} className="flex items-center justify-between gap-3 px-5 py-3">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                        {snap.label}
                      </div>
                      <div className="mt-0.5 font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                        {formatDateTime(snap.created_at)} · {snap.content_json.validated_decisions.length} déc. ·{' '}
                        {snap.content_json.open_questions.length} quest.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveSnapshot(snap)}
                      className="shrink-0 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
                    >
                      Consulter
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Recent Activity */}
          <section className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5 dark:border-zinc-800">
              <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                Activité récente
              </h2>
              <button
                type="button"
                onClick={() => onNavigateTab('history')}
                className="text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
              >
                Historique
              </button>
            </div>
            {recentEvents.length === 0 ? (
              <p className="px-5 py-5 text-xs text-zinc-500 dark:text-zinc-400">
                Aucun événement récent.
              </p>
            ) : (
              <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {recentEvents.map((ev) => (
                  <li key={ev.id} className="flex items-baseline justify-between gap-3 px-5 py-2.5 text-xs">
                    <span className="truncate text-zinc-700 dark:text-zinc-300">
                      {formatEventSummary(ev.type, ev.payload_json)}
                    </span>
                    <span className="shrink-0 font-mono tabular-nums text-zinc-400">
                      {formatShortDate(ev.occurred_at)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      {/* Immutable Snapshot Modal */}
      {activeSnapshot && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 p-4 backdrop-blur-[1px]"
          onClick={() => setActiveSnapshot(null)}
        >
          <div
            className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-zinc-200 bg-white p-6 shadow-xl dark:border-zinc-800 dark:bg-zinc-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-zinc-200 pb-4 dark:border-zinc-800">
              <div>
                <div className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                  Snapshot immuable · {formatDateTime(activeSnapshot.created_at)}
                </div>
                <h3 className="mt-1 font-display text-lg font-semibold text-zinc-950 dark:text-zinc-50">
                  {activeSnapshot.label}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveSnapshot(null)}
                className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-5 text-sm">
              <div>
                <div className="text-xs font-medium uppercase tracking-wider text-zinc-500">Objectif & Phase</div>
                <p className="mt-1 text-zinc-800 dark:text-zinc-200">
                  {activeSnapshot.content_json.objective || 'Non défini'} — Phase :{' '}
                  {activeSnapshot.content_json.phase || 'Non définie'}
                </p>
              </div>
              <div>
                <div className="text-xs font-medium uppercase tracking-wider text-zinc-500">
                  Décisions validées ({activeSnapshot.content_json.validated_decisions.length})
                </div>
                <ul className="mt-2 space-y-2">
                  {activeSnapshot.content_json.validated_decisions.map((d) => (
                    <li key={d.id} className="rounded-md border border-zinc-200 px-3 py-2 dark:border-zinc-800">
                      <div className="font-medium text-zinc-900 dark:text-zinc-100">{d.question}</div>
                      <div className="text-xs text-zinc-600 dark:text-zinc-400">{d.choice}</div>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <div className="text-xs font-medium uppercase tracking-wider text-zinc-500">
                  Questions ouvertes ({activeSnapshot.content_json.open_questions.length})
                </div>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-zinc-700 dark:text-zinc-300">
                  {activeSnapshot.content_json.open_questions.map((q) => (
                    <li key={q.id}>{q.question}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function formatEventSummary(type: string, payload: Record<string, unknown>): string {
  switch (type) {
    case 'ProjectCreated':
      return `Projet créé : ${String(payload.name ?? '')}`;
    case 'ProjectPhaseChanged':
      return `Phase modifiée → ${String(payload.new_phase ?? 'Non définie')}`;
    case 'ProjectArchived':
      return 'Projet archivé';
    case 'ProjectUnarchived':
      return 'Projet réactivé';
    case 'ImportCompleted':
      return `Source importée : ${String(payload.title ?? '')}`;
    case 'SourceLinkedToProject':
      return `Source rattachée : ${String(payload.source_title ?? '')}`;
    case 'SourcePurged':
      return 'Source purgée définitivement';
    case 'DecisionCreated':
      return `Décision proposée : ${String(payload.question ?? '')}`;
    case 'DecisionValidated':
      return `Décision validée : ${String(payload.question ?? '')}`;
    case 'DecisionUpdated':
      return `Décision révisée (rév. ${String(payload.revision_number ?? '')})`;
    case 'DecisionSuperseded':
      return `Décision remplacée → ${String(payload.new_choice ?? '')}`;
    case 'KnowledgeCreated':
      return `Connaissance proposée : ${String(payload.title ?? '')}`;
    case 'KnowledgeConfirmed':
      return `Connaissance confirmée : ${String(payload.title ?? '')}`;
    case 'KnowledgeUpdated':
      return `Connaissance mise à jour : ${String(payload.title ?? '')}`;
    case 'OpenQuestionCreated':
      return `Question ouverte : ${String(payload.question ?? '')}`;
    case 'OpenQuestionResolved':
      return `Question résolue : ${String(payload.question ?? '')}`;
    case 'DocumentVersionPublished':
      return `Document publié : ${String(payload.title ?? '')} (v${String(payload.version_number ?? '')})`;
    case 'SnapshotCreated':
      return `Snapshot figé : ${String(payload.label ?? '')}`;
    case 'AIProposalCreated':
      return `Proposition IA générée depuis « ${String(payload.source_title ?? '')} »`;
    case 'AIProposalAccepted':
      return 'Proposition IA validée par l’utilisateur';
    case 'AIProposalRejected':
      return 'Proposition IA rejetée';
    case 'AIProposalDeferred':
      return 'Proposition IA différée';
    case 'RelationCreated':
      return `Lien ajouté : « ${String(payload.from_label ?? '')} » ${String(payload.relation_label ?? '')} « ${String(payload.to_label ?? '')} »`;
    case 'RelationRemoved':
      return `Lien retiré (${String(payload.relation_label ?? '')})`;
    default:
      return type;
  }
}
