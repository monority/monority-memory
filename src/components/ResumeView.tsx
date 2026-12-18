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
import { Button } from '@monority/ui/button';
import { Callout } from '@monority/ui/callout';
import { Card } from '@monority/ui/card';
import { Divider } from '@monority/ui/divider';
import { IconButton } from '@monority/ui/icon-button';
import { Input } from '@monority/ui/input';
import { Modal } from '@monority/ui/modal';
import { Select } from '@monority/ui/select';
import { Text } from '@monority/ui/text';
import { Textarea } from '@monority/ui/textarea';
import { Title } from '@monority/ui/title';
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
    onNotify('Instantané immuable enregistré.');
  };

  return (
    <div className="space-y-8">
      {/* Archived read-only banner */}
      {isArchived && (
        <Callout
          tone="neutral"
          variant="sunken"
          icon={<Archive className="h-4 w-4" />}
          description="Ce projet est archivé en lecture seule. Vous pouvez le consulter ou le réactiver à tout moment."
          action={
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleToggleArchive}
              iconLeading={<RotateCcw className="h-3.5 w-3.5" />}
            >
              Désarchiver le projet
            </Button>
          }
        />
      )}

      {/* Header & Objective Card */}
      <Card padding="lg">
        {editingMeta ? (
          <form onSubmit={handleSaveMeta} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Phase actuelle"
                size="sm"
                value={phaseInput}
                onChange={(e) => setPhaseInput(e.target.value)}
                placeholder="Ex. Cadrage, Construction, Chiffrage…"
              />
              <Select
                label="Statut du projet"
                size="sm"
                value={statusInput}
                onChange={(e) => setStatusInput(e.target.value as ProjectStatus)}
                options={[
                  { value: 'Active', label: 'Actif' },
                  { value: 'Paused', label: 'En pause' },
                  { value: 'Archived', label: 'Archivé' },
                ]}
              />
            </div>
            <Input
              label="Objectif du projet"
              size="sm"
              value={objectiveInput}
              onChange={(e) => setObjectiveInput(e.target.value)}
              placeholder="Quel résultat concret ce projet doit-il atteindre ?"
            />
            <Textarea
              label="État de reprise (où en est-on aujourd’hui ?)"
              size="sm"
              rows={3}
              value={summaryInput}
              onChange={(e) => setSummaryInput(e.target.value)}
              placeholder="Résumé clair pour reprendre ce projet en 2 minutes après une coupure…"
            />
            <div className="flex items-center justify-end gap-2">
              <Button type="button" size="sm" variant="ghost" onClick={() => setEditingMeta(false)}>
                Annuler
              </Button>
              <Button
                type="submit"
                size="sm"
                variant="primary"
                iconLeading={<Check className="h-3.5 w-3.5" />}
              >
                Enregistrer
              </Button>
            </div>
          </form>
        ) : (
          <div>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--mr-text-secondary)]">
                  <StatusText status={project.status} />
                  <span>·</span>
                  <span>Phase : {project.phase || 'Non définie'}</span>
                  <span>·</span>
                  <span className="font-mono tabular-nums">
                    Mis à jour le {formatShortDate(project.updated_at)}
                  </span>
                </div>
                <Title as="h1" size="lg">
                  {project.name}
                </Title>
              </div>

              {!isArchived && (
                <div className="flex flex-wrap items-center gap-2">
                  {aiEnabled && (
                    <Button
                      type="button"
                      size="sm"
                      variant="subtle"
                      tone="accent"
                      disabled={loadingSynthesis}
                      onClick={() => void handleGenerateSynthesis()}
                      iconLeading={
                        loadingSynthesis ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="h-3.5 w-3.5" />
                        )
                      }
                    >
                      {loadingSynthesis ? 'Synthèse…' : 'Synthèse assistée'}
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={startEditing}
                    iconLeading={<Edit3 className="h-3.5 w-3.5" />}
                  >
                    Modifier le cadrage
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    onClick={() => setShowSnapshotForm((v) => !v)}
                    iconLeading={<Camera className="h-3.5 w-3.5" />}
                  >
                    Figer un instantané
                  </Button>
                </div>
              )}
            </div>

            {project.objective ? (
              <div className="mt-4 pt-4 border-t border-[var(--mr-border-subtle)]">
                <Text as="div" size="xs" tone="muted" className="font-medium uppercase tracking-wider">
                  Objectif
                </Text>
                <Text as="p" size="sm" className="mt-1 leading-relaxed">
                  {project.objective}
                </Text>
              </div>
            ) : (
              <div className="mt-4">
                <Callout
                  tone="warning"
                  size="sm"
                  description="Aucun objectif défini pour ce projet. Préciser l’objectif facilite la reprise après coupure."
                  action={
                    !isArchived ? (
                      <Button type="button" size="sm" variant="ghost" onClick={startEditing}>
                        Définir l’objectif
                      </Button>
                    ) : undefined
                  }
                />
              </div>
            )}

            {project.summary && (
              <div className="mt-4 pt-4 border-t border-[var(--mr-border-subtle)]">
                <Text as="div" size="xs" tone="muted" className="font-medium uppercase tracking-wider">
                  Où en est le projet
                </Text>
                <Text as="p" size="sm" tone="muted" className="mt-1 leading-relaxed">
                  {project.summary}
                </Text>
              </div>
            )}

            {/* Key Counters Strip */}
            <div className="mt-5 grid grid-cols-2 gap-3 pt-4 sm:grid-cols-4 border-t border-[var(--mr-border-subtle)]">
              <Button
                type="button"
                variant="ghost"
                onClick={() => onNavigateTab('decisions')}
                className="h-auto w-full justify-start px-2 py-1.5 text-left"
              >
                <div className="flex flex-col items-start">
                  <span className="font-mono text-xl font-semibold tabular-nums text-[var(--mr-text-primary)]">
                    {validatedDecisions.length}
                  </span>
                  <span className="text-xs font-normal text-[var(--mr-text-secondary)]">
                    Décisions validées
                    {proposedDecisions.length > 0 && ` · ${proposedDecisions.length} en attente`}
                  </span>
                </div>
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => onNavigateTab('knowledge')}
                className="h-auto w-full justify-start px-2 py-1.5 text-left"
              >
                <div className="flex flex-col items-start">
                  <span className="font-mono text-xl font-semibold tabular-nums text-[var(--mr-text-primary)]">
                    {confirmedKnowledge.length + hypothesesAndRisks.length}
                  </span>
                  <span className="text-xs font-normal text-[var(--mr-text-secondary)]">
                    Connaissances confirmées
                  </span>
                </div>
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => onNavigateTab('questions')}
                className="h-auto w-full justify-start px-2 py-1.5 text-left"
              >
                <div className="flex flex-col items-start">
                  <span className="font-mono text-xl font-semibold tabular-nums text-[var(--mr-text-primary)]">
                    {openQuestions.length}
                  </span>
                  <span className="text-xs font-normal text-[var(--mr-text-secondary)]">
                    Questions ouvertes
                  </span>
                </div>
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => onNavigateTab('sources')}
                className="h-auto w-full justify-start px-2 py-1.5 text-left"
              >
                <div className="flex flex-col items-start">
                  <span className="font-mono text-xl font-semibold tabular-nums text-[var(--mr-text-primary)]">
                    {linkedSources.length}
                  </span>
                  <span className="text-xs font-normal text-[var(--mr-text-secondary)]">
                    Sources liées · {activeDocs.length} document{activeDocs.length > 1 ? 's' : ''}
                  </span>
                </div>
              </Button>
            </div>
          </div>
        )}

        {showSnapshotForm && (
          <form
            onSubmit={handleCreateSnapshot}
            className="mt-5 flex flex-wrap items-end gap-3 pt-4 border-t border-[var(--mr-border-subtle)]"
          >
            <div className="min-w-[240px] flex-1">
              <Input
                label="Nom de l’instantané immuable (optionnel)"
                size="sm"
                value={snapshotLabel}
                onChange={(e) => setSnapshotLabel(e.target.value)}
                placeholder="Ex. Avant arbitrage devis, Fin de cadrage…"
              />
            </div>
            <Button type="submit" size="sm" variant="primary">
              Enregistrer l’instantané
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setShowSnapshotForm(false)}
            >
              Annuler
            </Button>
          </form>
        )}
      </Card>

      {/* Pending AI Proposals Banner */}
      {pendingAIProposalsCount > 0 && (
        <Callout
          tone="warning"
          size="sm"
          icon={<CircleDashed className="h-4 w-4" />}
          description={
            <>
              <strong>{pendingAIProposalsCount} proposition(s) IA</strong> attendent votre validation avant d’intégrer la mémoire établie.
            </>
          }
          action={
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={onOpenProposals}
              iconTrailing={<ArrowRight className="h-3.5 w-3.5" />}
            >
              Examiner les propositions
            </Button>
          }
        />
      )}

      {/* Proposed Assisted Resume Synthesis (Dashed border, explicit validation required) */}
      {proposedSynthesis && (
        <Card
          padding="md"
          className="space-y-4 border-dashed border-[var(--mr-warning-border)] bg-[var(--mr-warning-subtle)]"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--mr-text-secondary)]">
                <StatusText status="Proposed" />
                <span>·</span>
                <span>Synthèse assistée de reprise</span>
                <span>·</span>
                <span className="font-mono text-[11px]">{proposedSynthesis.model}</span>
              </div>
              <Text as="p" size="sm" className="mt-2 leading-relaxed">
                {proposedSynthesis.summary}
              </Text>
            </div>
            <IconButton
              label="Fermer la proposition de synthèse"
              size="sm"
              onClick={() => setProposedSynthesis(null)}
            >
              <X className="h-4 w-4" />
            </IconButton>
          </div>

          <Divider />

          <div className="grid gap-4 text-xs sm:grid-cols-3">
            <div>
              <Text as="div" size="xs" tone="success" className="font-semibold">
                Faits établis clés
              </Text>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[var(--mr-text-secondary)]">
                {proposedSynthesis.established_highlights.map((h, i) => (
                  <li key={i}>{h}</li>
                ))}
              </ul>
            </div>
            <div>
              <Text as="div" size="xs" tone="warning" className="font-semibold">
                Points de vigilance
              </Text>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[var(--mr-text-secondary)]">
                {proposedSynthesis.attention_points.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </div>
            <div>
              <Text as="div" size="xs" tone="accent" className="font-semibold">
                Prochaines étapes
              </Text>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[var(--mr-text-secondary)]">
                {proposedSynthesis.recommended_next_steps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-[var(--mr-border-subtle)]">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setProposedSynthesis(null)}
            >
              Ignorer
            </Button>
            <Button
              type="button"
              size="sm"
              variant="primary"
              tone="success"
              onClick={handleApplySynthesisSummary}
              iconLeading={<Check className="h-3.5 w-3.5" />}
            >
              Appliquer comme état de reprise
            </Button>
          </div>
        </Card>
      )}

      {/* Main Two-Column Resume Synthesis */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Column: Faits établis (Validated Decisions + Confirmed Knowledge + Active Docs) */}
        <div className="space-y-6 lg:col-span-7">
          {/* Validated Decisions */}
          <Card padding="none">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--mr-border-subtle)]">
              <div className="flex items-center gap-2">
                <BookmarkCheck className="h-4 w-4 text-[var(--mr-success-text)]" />
                <Title as="h2" size="sm">
                  Décisions validées
                </Title>
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => onNavigateTab('decisions')}
                iconTrailing={<ArrowRight className="h-3.5 w-3.5" />}
              >
                Tout voir
              </Button>
            </div>
            {validatedDecisions.length === 0 ? (
              <Text as="p" size="sm" tone="muted" className="px-5 py-6">
                Aucune décision validée pour l’instant.
              </Text>
            ) : (
              <ul className="divide-y divide-[var(--mr-border-subtle)]">
                {validatedDecisions.map((d) => (
                  <li key={d.id} className="px-5 py-4">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--mr-text-secondary)]">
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
                    <Button variant="ghost"
                      type="button"
                      onClick={() => onNavigateTab('decisions', d.id)}
                      className="mt-1 block text-left text-sm font-semibold text-[var(--mr-text-primary)] transition-colors hover:text-[var(--mr-accent-text)]"
                    >
                      {d.question}
                    </Button>
                    <Text as="p" size="sm" tone="muted" className="mt-1">
                      <Text.Strong>Choix :</Text.Strong> {d.choice}
                    </Text>
                    {d.reasoning && (
                      <Text as="p" size="xs" tone="muted" className="mt-1 leading-relaxed">
                        {d.reasoning}
                      </Text>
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
          </Card>

          {/* Confirmed Facts / Constraints / Rules */}
          <Card padding="none">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--mr-border-subtle)]">
              <Title as="h2" size="sm">
                Repères & contraintes confirmés
              </Title>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => onNavigateTab('knowledge')}
                iconTrailing={<ArrowRight className="h-3.5 w-3.5" />}
              >
                Connaissances
              </Button>
            </div>
            {confirmedKnowledge.length === 0 ? (
              <Text as="p" size="sm" tone="muted" className="px-5 py-6">
                Aucune connaissance confirmée pour le moment.
              </Text>
            ) : (
              <ul className="divide-y divide-[var(--mr-border-subtle)]">
                {confirmedKnowledge.map((k) => (
                  <li key={k.id} className="px-5 py-4">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--mr-text-secondary)]">
                      <StatusText status={k.status} />
                      <span>·</span>
                      <Text.Strong>{KNOWLEDGE_CATEGORY_LABELS[k.category]}</Text.Strong>
                    </div>
                    <Title as="h3" size="sm" className="mt-1 text-sm font-semibold text-[var(--mr-text-primary)]">
                      {k.title}
                    </Title>
                    <Text as="p" size="sm" tone="muted" className="mt-1 leading-relaxed">
                      {k.body}
                    </Text>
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
          </Card>

          {/* Active Reference Documents */}
          <Card padding="none">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--mr-border-subtle)]">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-[var(--mr-text-secondary)]" />
                <Title as="h2" size="sm">
                  Documents de référence actifs
                </Title>
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => onNavigateTab('documents')}
                iconTrailing={<ArrowRight className="h-3.5 w-3.5" />}
              >
                Ouvrir
              </Button>
            </div>
            {activeDocs.length === 0 ? (
              <Text as="p" size="sm" tone="muted" className="px-5 py-6">
                Aucun document publié.
              </Text>
            ) : (
              <ul className="divide-y divide-[var(--mr-border-subtle)]">
                {activeDocs.map(({ doc, version }) => (
                  <li key={doc.id} className="flex items-center justify-between gap-4 px-5 py-3.5">
                    <div className="min-w-0">
                      <Button variant="ghost"
                        type="button"
                        onClick={() => onNavigateTab('documents', doc.id)}
                        className="truncate text-left text-sm font-medium text-[var(--mr-text-primary)] transition-colors hover:text-[var(--mr-accent-text)]"
                      >
                        {doc.title}
                      </Button>
                      <div className="mt-0.5 text-xs text-[var(--mr-text-secondary)]">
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
          </Card>
        </div>

        {/* Right Column: En attente / Hypothèses / Questions ouvertes / Instantanés / Activité */}
        <div className="space-y-6 lg:col-span-5">
          {/* Open Questions */}
          <Card padding="none">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--mr-border-subtle)]">
              <div className="flex items-center gap-2">
                <HelpCircle className="h-4 w-4 text-[var(--mr-warning-text)]" />
                <Title as="h2" size="sm">
                  Questions ouvertes à trancher
                </Title>
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => onNavigateTab('questions')}
              >
                Gérer
              </Button>
            </div>
            {openQuestions.length === 0 ? (
              <Text as="p" size="sm" tone="muted" className="px-5 py-5">
                Aucune question ouverte en attente.
              </Text>
            ) : (
              <ul className="divide-y divide-[var(--mr-border-subtle)]">
                {openQuestions.map((q) => (
                  <li key={q.id} className="px-5 py-3.5">
                    <div className="text-sm font-medium text-[var(--mr-text-primary)]">
                      {q.question}
                    </div>
                    {q.context && (
                      <Text as="p" size="xs" tone="muted" className="mt-1 leading-relaxed">
                        {q.context}
                      </Text>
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
          </Card>

          {/* Hypotheses & Risks */}
          {hypothesesAndRisks.length > 0 && (
            <Card padding="none">
              <div className="flex items-center gap-2 px-5 py-3.5 border-b border-[var(--mr-border-subtle)]">
                <AlertTriangle className="h-4 w-4 text-[var(--mr-warning-text)]" />
                <Title as="h2" size="sm">
                  Hypothèses & points de vigilance
                </Title>
              </div>
              <ul className="divide-y divide-[var(--mr-border-subtle)]">
                {hypothesesAndRisks.map((item) => (
                  <li key={item.id} className="px-5 py-3.5">
                    <Text as="div" size="xs" tone="warning" className="font-medium">
                      {KNOWLEDGE_CATEGORY_LABELS[item.category]}
                    </Text>
                    <div className="mt-0.5 text-sm font-medium text-[var(--mr-text-primary)]">
                      {item.title}
                    </div>
                    <Text as="p" size="xs" tone="muted" className="mt-1 leading-relaxed">
                      {item.body}
                    </Text>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {/* Proposed Items (Pending Human Validation — Dashed Border) */}
          {(proposedDecisions.length > 0 || proposedKnowledge.length > 0) && (
            <Card
              padding="none"
              className="border-dashed border-[var(--mr-warning-border)] bg-[var(--mr-warning-subtle)]"
            >
              <div className="flex items-center gap-2 border-b border-dashed border-[var(--mr-warning-border)] px-5 py-3.5">
                <CircleDashed className="h-4 w-4 text-[var(--mr-warning-text)]" />
                <Title as="h2" size="sm">
                  Propositions non encore validées
                </Title>
              </div>
              <ul className="divide-y divide-[var(--mr-warning-border)]">
                {proposedDecisions.map((d) => (
                  <li key={d.id} className="px-5 py-3.5">
                    <div className="flex items-center gap-2 text-xs">
                      <StatusText status="Proposed" />
                      <span className="text-[var(--mr-text-tertiary)]">·</span>
                      <span className="text-[var(--mr-text-secondary)]">Décision</span>
                    </div>
                    <Button variant="ghost"
                      type="button"
                      onClick={() => onNavigateTab('decisions', d.id)}
                      className="mt-1 block text-left text-sm font-medium text-[var(--mr-text-primary)] hover:text-[var(--mr-accent-text)]"
                    >
                      {d.question}
                    </Button>
                    <Text as="p" size="xs" tone="muted" className="mt-0.5">
                      Option envisagée : {d.choice}
                    </Text>
                  </li>
                ))}
                {proposedKnowledge.map((k) => (
                  <li key={k.id} className="px-5 py-3.5">
                    <div className="flex items-center gap-2 text-xs">
                      <StatusText status="Proposed" />
                      <span className="text-[var(--mr-text-tertiary)]">·</span>
                      <span className="text-[var(--mr-text-secondary)]">
                        {KNOWLEDGE_CATEGORY_LABELS[k.category]}
                      </span>
                    </div>
                    <Button variant="ghost"
                      type="button"
                      onClick={() => onNavigateTab('knowledge')}
                      className="mt-1 block text-left text-sm font-medium text-[var(--mr-text-primary)] hover:text-[var(--mr-accent-text)]"
                    >
                      {k.title}
                    </Button>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {/* Snapshots History */}
          <Card padding="none">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--mr-border-subtle)]">
              <Title as="h2" size="sm">
                Instantanés figés ({projectSnapshots.length})
              </Title>
            </div>
            {projectSnapshots.length === 0 ? (
              <Text as="p" size="xs" tone="muted" className="px-5 py-5 leading-relaxed">
                Aucun instantané enregistré. Utilisez « Figer un instantané » pour conserver une photographie datée de l’état du projet.
              </Text>
            ) : (
              <ul className="divide-y divide-[var(--mr-border-subtle)]">
                {projectSnapshots.map((snap) => (
                  <li key={snap.id} className="flex items-center justify-between gap-3 px-5 py-3">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-[var(--mr-text-primary)]">
                        {snap.label}
                      </div>
                      <div className="mt-0.5 font-mono text-xs tabular-nums text-[var(--mr-text-secondary)]">
                        {formatDateTime(snap.created_at)} · {snap.content_json.validated_decisions.length} déc. ·{' '}
                        {snap.content_json.open_questions.length} quest.
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setActiveSnapshot(snap)}
                    >
                      Consulter
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {/* Recent Activity */}
          <Card padding="none">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--mr-border-subtle)]">
              <Title as="h2" size="sm">
                Activité récente
              </Title>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => onNavigateTab('history')}
              >
                Historique
              </Button>
            </div>
            {recentEvents.length === 0 ? (
              <Text as="p" size="xs" tone="muted" className="px-5 py-5">
                Aucun événement récent.
              </Text>
            ) : (
              <ul className="divide-y divide-[var(--mr-border-subtle)]">
                {recentEvents.map((ev) => (
                  <li key={ev.id} className="flex items-baseline justify-between gap-3 px-5 py-2.5 text-xs">
                    <span className="truncate text-[var(--mr-text-primary)]">
                      {formatEventSummary(ev.type, ev.payload_json)}
                    </span>
                    <span className="shrink-0 font-mono tabular-nums text-[var(--mr-text-tertiary)]">
                      {formatShortDate(ev.occurred_at)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      {/* Immutable Snapshot Modal */}
      <Modal
        open={Boolean(activeSnapshot)}
        onOpenChange={(open) => {
          if (!open) setActiveSnapshot(null);
        }}
        title={activeSnapshot?.label ?? 'Instantané'}
        description={
          activeSnapshot
            ? `Instantané immuable · ${formatDateTime(activeSnapshot.created_at)}`
            : undefined
        }
        footer={
          <Button type="button" size="sm" variant="outline" onClick={() => setActiveSnapshot(null)}>
            Fermer
          </Button>
        }
      >
        {activeSnapshot && (
          <div className="space-y-5 text-sm">
            <div>
              <Text as="div" size="xs" tone="muted" className="font-medium uppercase tracking-wider">
                Objectif & Phase
              </Text>
              <Text as="p" size="sm" className="mt-1">
                {activeSnapshot.content_json.objective || 'Non défini'} — Phase :{' '}
                {activeSnapshot.content_json.phase || 'Non définie'}
              </Text>
            </div>
            <div>
              <Text as="div" size="xs" tone="muted" className="font-medium uppercase tracking-wider">
                Décisions validées ({activeSnapshot.content_json.validated_decisions.length})
              </Text>
              <ul className="mt-2 space-y-2">
                {activeSnapshot.content_json.validated_decisions.map((d) => (
                  <li key={d.id}>
                    <Card padding="sm" variant="sunken">
                      <div className="font-medium text-[var(--mr-text-primary)]">{d.question}</div>
                      <Text as="div" size="xs" tone="muted" className="mt-0.5">
                        {d.choice}
                      </Text>
                    </Card>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <Text as="div" size="xs" tone="muted" className="font-medium uppercase tracking-wider">
                Questions ouvertes ({activeSnapshot.content_json.open_questions.length})
              </Text>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-[var(--mr-text-secondary)]">
                {activeSnapshot.content_json.open_questions.map((q) => (
                  <li key={q.id}>{q.question}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </Modal>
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
      return `Instantané figé : ${String(payload.label ?? '')}`;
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
