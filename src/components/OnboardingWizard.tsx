import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  FileText,
  FolderPlus,
  Sparkles,
  Upload,
} from 'lucide-react';
import { Button } from '@monority/ui/button';
import { Card } from '@monority/ui/card';
import { Divider } from '@monority/ui/divider';
import { Input } from '@monority/ui/input';
import { Text } from '@monority/ui/text';
import { Title } from '@monority/ui/title';
import {
  isDecisionAlreadyInProject,
  isQuestionAlreadyInProject,
  parseMultipleMarkdownDocuments,
  SAMPLE_MARKDOWN_ADR,
} from '../domain/lowTokenPipeline';
import {
  cmdCreateDecision,
  cmdCreateOpenQuestion,
  cmdCreateProject,
} from '../domain/store';
import type { MemoryDatabase, Project } from '../domain/types';
import { AiAutoConnectPanel } from './AiAutoConnectPanel';

interface OnboardingWizardProps {
  db: MemoryDatabase;
  activeProject: Project | null;
  onDbChange: (next: MemoryDatabase) => void;
  onSelectProject: (projectId: string) => void;
  onComplete: () => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

const STEPS = [
  { num: 1, title: 'Votre projet' },
  { num: 2, title: 'Scan 0 token' },
  { num: 3, title: 'Outils IA en 1 clic' },
] as const;

export function OnboardingWizard({
  db,
  activeProject,
  onDbChange,
  onSelectProject,
  onComplete,
  onNotify,
}: OnboardingWizardProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [projectName, setProjectName] = useState('');
  const [projectObjective, setProjectObjective] = useState('');
  const [targetProjectId, setTargetProjectId] = useState<string | null>(activeProject?.id ?? null);
  const [projectError, setProjectError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [mdFiles, setMdFiles] = useState<Array<{ name: string; content: string }>>([]);
  const [importedCount, setImportedCount] = useState<number>(0);

  const parsedMd = useMemo(() => parseMultipleMarkdownDocuments(mdFiles), [mdFiles]);

  const currentProject = useMemo(
    () =>
      db.projects.find((p) => p.id === targetProjectId && !p.deleted_at) ?? activeProject ?? null,
    [db.projects, targetProjectId, activeProject],
  );

  const handleCreateProjectStep = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = projectName.trim();
    if (!trimmedName) {
      setProjectError('Indiquez un nom de projet ou choisissez le projet d’exemple.');
      return;
    }
    setProjectError(null);
    const res = cmdCreateProject(db, {
      name: trimmedName,
      objective:
        projectObjective.trim() || 'Garder une mémoire claire des décisions et contraintes.',
      description: 'Projet créé depuis le parcours guidé de démarrage.',
      phase: 'Initialisation',
    });
    if (!res.ok) {
      setProjectError(res.error.message);
      return;
    }
    onDbChange(res.data.db);
    setTargetProjectId(res.data.project.id);
    onSelectProject(res.data.project.id);
    onNotify(`Projet « ${res.data.project.name} » créé.`);
    setStep(2);
  };

  const handleUseExistingProject = () => {
    setProjectError(null);
    if (activeProject) {
      setTargetProjectId(activeProject.id);
      onSelectProject(activeProject.id);
    }
    setStep(2);
  };

  const handleSelectMarkdownFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const loaded: Array<{ name: string; content: string }> = [];
    for (let i = 0; i < fileList.length; i++) {
      const file = fileList[i];
      if (!/\.(md|markdown|txt)$/i.test(file.name)) continue;
      if (file.size > 512_000) continue;
      const content = await file.text();
      loaded.push({ name: file.name, content });
    }
    if (loaded.length === 0) {
      onNotify('Aucun fichier Markdown (.md / .txt) valide détecté.', 'error');
    } else {
      setMdFiles(loaded);
      onNotify(`${loaded.length} fichier(s) analysé(s) localement (0 token IA).`);
    }
    e.target.value = '';
  };

  const handleLoadSampleAdr = () => {
    setMdFiles([{ name: 'ADR-exemple-architecture.md', content: SAMPLE_MARKDOWN_ADR }]);
    onNotify('Exemple d’ADR analysé localement (0 token IA).');
  };

  const handleImportAndContinue = () => {
    if (!currentProject) {
      setStep(3);
      return;
    }
    let nextDb = db;
    let added = 0;

    for (const d of parsedMd.decisions) {
      if (isDecisionAlreadyInProject(nextDb.decisions, currentProject.id, d)) continue;
      const res = cmdCreateDecision(nextDb, {
        project_id: currentProject.id,
        question: d.question,
        choice: d.choice,
        context: d.context || `Extrait localement de ${d.source_file}`,
        reasoning: d.reasoning,
        alternatives: d.alternatives,
        consequences: d.consequences,
        status: 'Proposed',
      });
      if (res.ok) {
        nextDb = res.data.db;
        added++;
      }
    }

    for (const q of parsedMd.open_questions) {
      if (isQuestionAlreadyInProject(nextDb.open_questions, currentProject.id, q)) continue;
      const res = cmdCreateOpenQuestion(nextDb, {
        project_id: currentProject.id,
        question: q.question,
        context: q.context,
      });
      if (res.ok) {
        nextDb = res.data.db;
        added++;
      }
    }

    if (added > 0) {
      onDbChange(nextDb);
      setImportedCount(added);
      onNotify(`${added} élément(s) ajouté(s) dans votre projet (à valider).`);
    }
    setStep(3);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Header & Step Progress */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <Title as="h1" size="lg">
            Démarrer avec monomory
          </Title>
          <Text as="p" size="sm" tone="muted">
            Trois étapes rapides pour initialiser votre mémoire projet locale et brancher vos outils
            IA.
          </Text>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={onComplete}>
          Passer et ouvrir le workspace
        </Button>
      </div>

      {/* Editorial 3-Step Indicator (Zero Pill Bloat) */}
      <nav aria-label="Étapes de démarrage" className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {STEPS.map((item, idx) => {
          const isCurrent = step === item.num;
          const isDone = step > item.num;
          return (
            <React.Fragment key={item.num}>
              <Button variant="ghost"
                type="button"
                onClick={() => setStep(item.num)}
                className={`inline-flex items-center gap-1.5 text-sm transition-colors ${
                  isCurrent
                    ? 'font-semibold text-[var(--mr-text-primary)]'
                    : isDone
                      ? 'text-[var(--mr-success-text)] hover:text-[var(--mr-text-primary)]'
                      : 'text-[var(--mr-text-tertiary)] hover:text-[var(--mr-text-secondary)]'
                }`}
              >
                {isDone ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <span className="font-mono text-xs tabular-nums">0{item.num}.</span>
                )}
                <span>{item.title}</span>
              </Button>
              {idx < STEPS.length - 1 && (
                <span className="text-[var(--mr-text-tertiary)]" aria-hidden="true">
                  ·
                </span>
              )}
            </React.Fragment>
          );
        })}
      </nav>

      {/* STEP 1: Project Setup */}
      {step === 1 && (
        <Card padding="lg" className="space-y-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <FolderPlus className="h-4 w-4 text-[var(--mr-accent-text)]" />
              <Title as="h2" size="md">
                01. Créez votre premier projet
              </Title>
            </div>
            <Text as="p" size="sm" tone="muted">
              Vos décisions, contraintes et questions ouvertes seront regroupées dans ce projet et
              servies en ~350 tokens à vos outils IA.
            </Text>
          </div>

          <form onSubmit={handleCreateProjectStep} className="space-y-4">
            <Input
              id="onboarding-project-name"
              label="Nom du projet"
              placeholder="Ex. Mon application SaaS, API Facturation…"
              value={projectName}
              onChange={(e) => {
                setProjectName(e.target.value);
                if (projectError) setProjectError(null);
              }}
              error={projectError ?? undefined}
            />
            <Input
              id="onboarding-project-objective"
              label="Objectif principal (optionnel)"
              placeholder="Ex. Livrer la v1 stable sans dette d’architecture"
              value={projectObjective}
              onChange={(e) => setProjectObjective(e.target.value)}
            />

            <Divider />

            <div className="flex flex-wrap items-center justify-between gap-3">
              {activeProject ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleUseExistingProject}
                >
                  Garder « {activeProject.name} »
                </Button>
              ) : (
                <span />
              )}
              <Button
                type="submit"
                variant="primary"
                size="sm"
                iconTrailing={<ArrowRight className="h-4 w-4" />}
              >
                Créer et continuer
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* STEP 2: Zero-Token Markdown Scan */}
      {step === 2 && (
        <Card padding="lg" className="space-y-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-[var(--mr-accent-text)]" />
              <Title as="h2" size="md">
                02. Scannez vos docs Markdown (0 token IA)
              </Title>
            </div>
            <Text as="p" size="sm" tone="muted">
              Sélectionnez un <span className="font-mono">README.md</span>, des ADR ou des notes
              locales. monomory en extrait automatiquement les décisions sans aucun appel LLM.
            </Text>
          </div>

          <Input
            ref={fileInputRef}
            type="file"
            accept=".md,.markdown,.txt"
            multiple
            className="hidden"
            onChange={(e) => void handleSelectMarkdownFiles(e)}
          />

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="primary"
              size="sm"
              iconLeading={<Upload className="h-4 w-4" />}
              onClick={() => fileInputRef.current?.click()}
            >
              Choisir des fichiers .md
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              iconLeading={<Sparkles className="h-4 w-4" />}
              onClick={handleLoadSampleAdr}
            >
              Essayer avec un exemple d’ADR
            </Button>
          </div>

          {mdFiles.length > 0 && (
            <div className="space-y-2 rounded-md border border-[var(--mr-border-subtle)] bg-[var(--mr-bg-sunken)] p-4">
              <Text.Strong size="sm">
                Résultat instantané ({mdFiles.length} fichier{mdFiles.length > 1 ? 's' : ''})
              </Text.Strong>
              <Text as="p" size="xs" tone="muted" className="tabular-nums">
                {parsedMd.decisions.length} décision(s) détectée(s) ·{' '}
                {parsedMd.open_questions.length} question(s) ouverte(s) · 0 token consommé
              </Text>
              <Text as="p" size="xs" tone="muted">
                Projet cible :{' '}
                <Text.Strong size="xs">{currentProject?.name ?? 'Projet actif'}</Text.Strong>
              </Text>
            </div>
          )}

          <Divider />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              iconLeading={<ArrowLeft className="h-4 w-4" />}
              onClick={() => setStep(1)}
            >
              Retour
            </Button>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setStep(3)}>
                Passer cette étape
              </Button>
              {mdFiles.length > 0 && (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  iconTrailing={<ArrowRight className="h-4 w-4" />}
                  onClick={handleImportAndContinue}
                >
                  Importer et continuer
                </Button>
              )}
            </div>
          </div>
        </Card>
      )}

      {/* STEP 3: 1-Click AI Client Auto-Connect */}
      {step === 3 && (
        <div className="space-y-5">
          <AiAutoConnectPanel compact showDoctor={false} onNotify={onNotify} />

          <Card padding="md">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                iconLeading={<ArrowLeft className="h-4 w-4" />}
                onClick={() => setStep(2)}
              >
                Retour
              </Button>
              <div className="flex flex-wrap items-center gap-3">
                {importedCount > 0 && (
                  <Text size="xs" tone="muted" className="tabular-nums">
                    {importedCount} proposition(s) prête(s) à valider
                  </Text>
                )}
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  iconTrailing={<ArrowRight className="h-4 w-4" />}
                  onClick={onComplete}
                >
                  Ouvrir mon workspace
                </Button>
              </div>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
