import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookmarkCheck,
  BookOpen,
  ChevronDown,
  FileText,
  GitFork,
  HelpCircle,
  History,
  Layers,
  LayoutDashboard,
  Menu,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { Button } from '@monority/ui/button';
import { Callout } from '@monority/ui/callout';
import { EmptyState } from '@monority/ui/empty-state';
import { useTheme } from '@monority/ui/hooks';
import { IconButton } from '@monority/ui/icon-button';
import { Kbd } from '@monority/ui/kbd';
import { Sheet } from '@monority/ui/sheet';
import { Tabs } from '@monority/ui/tabs';
import { Text } from '@monority/ui/text';
import { ThemeToggle } from '@monority/ui/theme-toggle';
import { AppSidebar, type WorkspaceSection } from './components/AppSidebar';
import { MobileBottomNav } from './components/MobileBottomNav';
import { NewProjectModal } from './components/NewProjectModal';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import type { ProjectTab } from './components/ResumeView';
import type { SourceInspectionTarget } from './components/StatusText';
import { ViewErrorBoundary, ViewFallback } from './components/ViewFallback';
import { cmdCreateProject } from './domain/store';
import type { MemoryDatabase } from './domain/types';
import { useCloudAutoSync } from './hooks/useCloudAutoSync';
import { useLocalDiskSync } from './hooks/useLocalDiskSync';
import { useOnlineStatus } from './hooks/usePWA';
import { useSourceAnalysis } from './hooks/useSourceAnalysis';
import type { CloudSession } from './services/syncClient';
import { localRepository } from './storage/localRepository';

const ResumeView = lazy(() =>
  import('./components/ResumeView').then((m) => ({ default: m.ResumeView })),
);
const DecisionsView = lazy(() =>
  import('./components/DecisionsView').then((m) => ({ default: m.DecisionsView })),
);
const KnowledgeView = lazy(() =>
  import('./components/KnowledgeQuestionsView').then((m) => ({ default: m.KnowledgeView })),
);
const QuestionsView = lazy(() =>
  import('./components/KnowledgeQuestionsView').then((m) => ({ default: m.QuestionsView })),
);
const SourcesView = lazy(() =>
  import('./components/SourcesView').then((m) => ({ default: m.SourcesView })),
);
const DocumentsView = lazy(() =>
  import('./components/DocumentsView').then((m) => ({ default: m.DocumentsView })),
);
const IntelligenceView = lazy(() =>
  import('./components/IntelligenceView').then((m) => ({ default: m.IntelligenceView })),
);
const HistoryView = lazy(() =>
  import('./components/HistorySettingsView').then((m) => ({ default: m.HistoryView })),
);
const SettingsView = lazy(() =>
  import('./components/HistorySettingsView').then((m) => ({ default: m.SettingsView })),
);
const InboxView = lazy(() =>
  import('./components/InboxView').then((m) => ({ default: m.InboxView })),
);
const ProposalsView = lazy(() =>
  import('./components/ProposalsView').then((m) => ({ default: m.ProposalsView })),
);
const SearchView = lazy(() =>
  import('./components/SearchView').then((m) => ({ default: m.SearchView })),
);
const PipelineView = lazy(() =>
  import('./components/PipelineView').then((m) => ({ default: m.PipelineView })),
);
const OnboardingWizard = lazy(() =>
  import('./components/OnboardingWizard').then((m) => ({ default: m.OnboardingWizard })),
);
const SourceViewerDrawer = lazy(() =>
  import('./components/StatusText').then((m) => ({ default: m.SourceViewerDrawer })),
);

function resolveInitialSection(db: MemoryDatabase): WorkspaceSection {
  try {
    const requested = new URLSearchParams(window.location.search).get('section');
    if (
      requested === 'inbox' ||
      requested === 'proposals' ||
      requested === 'search' ||
      requested === 'pipeline' ||
      requested === 'settings' ||
      requested === 'project'
    ) {
      return requested;
    }
  } catch {
    // Ignore URL parsing errors
  }
  return db.projects.some((p) => !p.deleted_at) ? 'project' : 'inbox';
}

export default function App() {
  const [db, setDb] = useState<MemoryDatabase>(() => localRepository.load());
  const [section, setSection] = useState<WorkspaceSection>(() => resolveInitialSection(db));
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    () =>
      db.projects.find((p) => !p.deleted_at && p.status !== 'Archived')?.id ??
      db.projects[0]?.id ??
      null,
  );
  const [projectTab, setProjectTab] = useState<ProjectTab>('resume');
  const [focusEntityId, setFocusEntityId] = useState<string | null>(null);
  const [showArchivedProjects, setShowArchivedProjects] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showNewProjectModal, setShowNewProjectModal] = useState(false);
  const [inspectTarget, setInspectTarget] = useState<SourceInspectionTarget | null>(null);
  const [toast, setToast] = useState<{ message: string; tone: 'info' | 'error' } | null>(null);
  const [cloudSession, setCloudSession] = useState<CloudSession | null>(null);
  const [forceOnboarding, setForceOnboarding] = useState(false);
  // Une fois que l’utilisateur navigue, l’onboarding ne doit plus masquer les vues.
  const [onboardingDismissed, setOnboardingDismissed] = useState(false);

  const isOnline = useOnlineStatus();
  const { resolvedTheme, setTheme } = useTheme();
  const theme: 'light' | 'dark' = resolvedTheme === 'dark' ? 'dark' : 'light';
  const aiEnabled: boolean = db.workspace.settings_json?.ai_enabled !== false;
  const onboardingCompleted = db.workspace.settings_json?.onboarding_completed === true;
  const showOnboarding = !onboardingDismissed && (forceOnboarding || !onboardingCompleted);

  const navigate = useCallback((next: WorkspaceSection) => {
    setOnboardingDismissed(true);
    setSection(next);
  }, []);

  const notify = useCallback((message: string, tone: 'info' | 'error' = 'info') => {
    setToast({ message, tone });
  }, []);

  const { runtimeMode, persistToLocalDisk } = useLocalDiskSync({
    onHydrateDb: setDb,
    onNotify: notify,
  });

  const { hasPendingCloudSync, markPendingSync } = useCloudAutoSync({
    db,
    isOnline,
    cloudSession,
    onNotify: notify,
  });

  const updateDb = useCallback(
    (next: MemoryDatabase) => {
      setDb(next);
      localRepository.save(next);
      if (runtimeMode === 'local-app') {
        persistToLocalDisk(next);
      }
      if (cloudSession) {
        markPendingSync(true);
      }
    },
    [cloudSession, markPendingSync, runtimeMode, persistToLocalDisk],
  );

  const openProposalsSection = useCallback(() => navigate('proposals'), []);

  const { analyzingSourceId, analyzeSource } = useSourceAnalysis({
    db,
    onUpdateDb: updateDb,
    onOpenProposals: openProposalsSection,
    onNotify: notify,
  });

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(id);
  }, [toast]);

  // Keyboard shortcut '/' for Search and Escape to close mobile drawer
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && mobileMenuOpen) {
        setMobileMenuOpen(false);
        return;
      }
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isInput) return;
      if (e.key === '/') {
        e.preventDefault();
        navigate('search');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const handleToggleTheme = (nextTheme: 'light' | 'dark') => {
    setTheme(nextTheme);
    updateDb({
      ...db,
      workspace: {
        ...db.workspace,
        settings_json: { ...db.workspace.settings_json, theme: nextTheme },
      },
    });
  };

  const handleToggleAiEnabled = (enabled: boolean) => {
    updateDb({
      ...db,
      workspace: {
        ...db.workspace,
        settings_json: { ...db.workspace.settings_json, ai_enabled: enabled },
      },
    });
    notify(enabled ? 'Assistance IA activée (à la demande).' : 'Mode 100 % hors ligne sans IA activé.');
  };

  const handleCompleteOnboarding = useCallback(() => {
    setForceOnboarding(false);
    if (db.workspace.settings_json?.onboarding_completed !== true) {
      updateDb({
        ...db,
        workspace: {
          ...db.workspace,
          settings_json: { ...db.workspace.settings_json, onboarding_completed: true },
        },
      });
    }
    navigate('project');
  }, [db, updateDb]);

  const handleReopenOnboarding = useCallback(() => {
    setForceOnboarding(true);
    navigate('project');
  }, []);

  const activeProjects = useMemo(
    () => db.projects.filter((p) => !p.deleted_at && p.status !== 'Archived'),
    [db.projects],
  );
  const archivedProjects = useMemo(
    () => db.projects.filter((p) => !p.deleted_at && p.status === 'Archived'),
    [db.projects],
  );

  const currentProject = useMemo(
    () =>
      db.projects.find((p) => p.id === selectedProjectId && !p.deleted_at) ??
      activeProjects[0] ??
      archivedProjects[0] ??
      null,
    [db.projects, selectedProjectId, activeProjects, archivedProjects],
  );

  const inboxCount = useMemo(() => {
    return db.sources.filter((src) => {
      if (src.deleted_at) return false;
      return !db.project_sources.some((ps) => ps.source_id === src.id && !ps.deleted_at);
    }).length;
  }, [db.sources, db.project_sources]);

  const pendingProposalsCount = useMemo(
    () => db.ai_proposals.filter((p) => !p.deleted_at && p.status === 'Proposed').length,
    [db.ai_proposals],
  );

  const projectCounts = useMemo(() => {
    if (!currentProject) {
      return { decisions: 0, knowledge: 0, questions: 0, sources: 0, documents: 0, relations: 0 };
    }
    const pid = currentProject.id;
    const projectEntityIds = new Set<string>([
      ...db.decisions.filter((d) => d.project_id === pid && !d.deleted_at).map((d) => d.id),
      ...db.knowledge_items.filter((k) => k.project_id === pid && !k.deleted_at).map((k) => k.id),
      ...db.open_questions.filter((q) => q.project_id === pid && !q.deleted_at).map((q) => q.id),
      ...db.documents.filter((d) => d.project_id === pid && !d.deleted_at).map((d) => d.id),
    ]);
    return {
      decisions: db.decisions.filter(
        (d) => d.project_id === pid && !d.deleted_at && (d.status === 'Validated' || d.status === 'Proposed'),
      ).length,
      knowledge: db.knowledge_items.filter(
        (k) => k.project_id === pid && !k.deleted_at && (k.status === 'Confirmed' || k.status === 'Proposed'),
      ).length,
      questions: db.open_questions.filter(
        (q) => q.project_id === pid && !q.deleted_at && q.status === 'Open',
      ).length,
      sources: db.project_sources.filter(
        (ps) =>
          ps.project_id === pid &&
          !ps.deleted_at &&
          db.sources.some((s) => s.id === ps.source_id && !s.deleted_at),
      ).length,
      documents: db.documents.filter((d) => d.project_id === pid && !d.deleted_at).length,
      relations: db.relations.filter(
        (r) => !r.deleted_at && (projectEntityIds.has(r.from_id) || projectEntityIds.has(r.to_id)),
      ).length,
    };
  }, [db, currentProject]);

  const handleOpenProject = useCallback(
    (projectId: string, tab: ProjectTab = 'resume', focusId?: string) => {
      setSelectedProjectId(projectId);
      setProjectTab(tab);
      setFocusEntityId(focusId ?? null);
      navigate('project');
      setMobileMenuOpen(false);
    },
    [],
  );

  const handleOpenProjectFromSidebar = useCallback(
    (projectId: string) => handleOpenProject(projectId, 'resume'),
    [handleOpenProject],
  );
  const handleCloseMobile = useCallback(() => setMobileMenuOpen(false), []);
  const handleOpenMobile = useCallback(() => setMobileMenuOpen(true), []);
  const handleToggleArchived = useCallback(() => setShowArchivedProjects((v) => !v), []);
  const handleOpenNewProject = useCallback(() => setShowNewProjectModal(true), []);
  const handleCloseNewProject = useCallback(() => setShowNewProjectModal(false), []);
  const handleReturnToLanding = useCallback(() => {
    window.location.assign(runtimeMode === 'local-app' ? '/?site=1' : '/');
  }, [runtimeMode]);

  const handleCreateProject = useCallback(
    (input: { name: string; objective: string; phase: string }): boolean => {
      const res = cmdCreateProject(db, input);
      if (!res.ok) {
        notify(res.error.message, 'error');
        return false;
      }
      updateDb(res.data.db);
      handleOpenProject(res.data.project.id, 'resume');
      notify(`Projet « ${res.data.project.name} » créé.`);
      return true;
    },
    [db, updateDb, handleOpenProject, notify],
  );

  const handleReplaceDatabase = (nextDb: MemoryDatabase) => {
    updateDb(nextDb);
    const firstProj = nextDb.projects.find((p) => !p.deleted_at);
    setSelectedProjectId(firstProj?.id ?? null);
    navigate(firstProj ? 'project' : 'inbox');
    setProjectTab('resume');
  };

  const handleResetDemo = () => {
    const fresh = localRepository.reset();
    updateDb(fresh);
    setSelectedProjectId(fresh.projects[0]?.id ?? null);
    navigate('project');
    setProjectTab('resume');
    notify('Données d’exemple réinitialisées.');
  };

  const handleStartEmpty = () => {
    const empty = localRepository.createEmpty();
    updateDb(empty);
    setSelectedProjectId(null);
    navigate('inbox');
    notify('Espace local vierge prêt.');
  };

  const handleNavigateTab = useCallback((tab: ProjectTab, focusId?: string) => {
    setProjectTab(tab);
    setFocusEntityId(focusId ?? null);
  }, []);

  const tabs: Array<{
    key: ProjectTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }> = [
    { key: 'resume', label: 'Reprise', icon: LayoutDashboard },
    { key: 'decisions', label: 'Décisions', icon: BookmarkCheck, count: projectCounts.decisions },
    { key: 'knowledge', label: 'Connaissances', icon: BookOpen, count: projectCounts.knowledge },
    { key: 'questions', label: 'Questions ouvertes', icon: HelpCircle, count: projectCounts.questions },
    { key: 'sources', label: 'Sources', icon: Layers, count: projectCounts.sources },
    { key: 'documents', label: 'Documents', icon: FileText, count: projectCounts.documents },
    { key: 'intelligence', label: 'Analyse & Liens', icon: GitFork, count: projectCounts.relations },
    { key: 'history', label: 'Historique', icon: History },
  ];

  const showProposalsNav = aiEnabled || db.ai_proposals.length > 0;

  const sidebarNode = (
    <AppSidebar
      runtimeMode={runtimeMode}
      section={section}
      currentProjectId={currentProject?.id ?? null}
      activeProjects={activeProjects}
      archivedProjects={archivedProjects}
      showArchivedProjects={showArchivedProjects}
      inboxCount={inboxCount}
      pendingProposalsCount={pendingProposalsCount}
      showProposalsNav={showProposalsNav}
      isOnline={isOnline}
      cloudUserEmail={cloudSession?.user.email ?? null}
      onSelectSection={navigate}
      onOpenProject={handleOpenProjectFromSidebar}
      onToggleArchived={handleToggleArchived}
      onOpenNewProject={handleOpenNewProject}
      onCloseMobile={handleCloseMobile}
      onReturnToLanding={handleReturnToLanding}
    />
  );

  const sectionLabel =
    section === 'inbox'
      ? 'Boîte de réception'
      : section === 'proposals'
        ? 'Propositions IA'
        : section === 'search'
          ? 'Recherche'
          : section === 'pipeline'
            ? 'Pipeline MCP'
            : section === 'settings'
              ? 'Paramètres'
              : currentProject?.name ?? 'Projets';

  return (
    <div className="flex min-h-dvh overflow-x-clip bg-[var(--mr-bg-canvas)] text-[var(--mr-text-primary)]">
      {/* Desktop Left Sidebar — Exact same fixed 256px geometry */}
      <aside className="hidden w-64 shrink-0 lg:block bg-[var(--mr-bg-surface)] text-[var(--mr-text-primary)] border-r border-[var(--mr-border-subtle)]">
        <div className="sticky top-0 h-screen">{sidebarNode}</div>
      </aside>

      {/* Mobile Sidebar Sheet from @monority/ui */}
      <Sheet
        open={mobileMenuOpen}
        side="left"
        closeLabel="Fermer le menu"
        onClose={handleCloseMobile}
        onOpenChange={setMobileMenuOpen}
        className="lg:hidden"
      >
        {sidebarNode}
      </Sheet>

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar (Single Row) */}
        <header className="sticky top-0 z-20 flex h-13 items-center justify-between gap-2 px-2 backdrop-blur-xs sm:gap-4 sm:px-6 bg-[var(--mr-bg-surface)] text-[var(--mr-text-primary)] border-b border-[var(--mr-border-subtle)]">
          <div className="flex min-w-0 items-center gap-1 sm:gap-3">
            <IconButton
              label="Ouvrir la navigation et les projets"
              size="sm"
              tone="neutral"
              onClick={handleOpenMobile}
              className="lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </IconButton>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleOpenMobile}
              className="min-w-0 max-w-[calc(100vw-9.5rem)] overflow-hidden px-1.5 text-left sm:max-w-none lg:pointer-events-none lg:px-0"
              aria-label="Changer de projet ou d’espace"
            >
              <Text as="span" size="xs" tone="muted" className="hidden sm:inline shrink-0">
                {db.workspace.name}
              </Text>
              <Text as="span" size="xs" tone="muted" className="hidden sm:inline shrink-0">
                /
              </Text>
              <Text.Strong as="span" size="sm" className="truncate">
                {sectionLabel}
              </Text.Strong>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 lg:hidden" />
            </Button>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <PWAInstallButton
              variant="header"
              onInstalled={() => notify('monomory installée sur cet appareil.')}
            />

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => navigate('search')}
              iconLeading={<Search className="h-3.5 w-3.5" />}
              className="hidden sm:inline-flex"
            >
              <span>Rechercher…</span>
              <Kbd size="sm">/</Kbd>
            </Button>

            <ThemeToggle
              variant="icon"
              size="sm"
              lightTheme="light"
              darkTheme="dark"
              value={theme}
              onValueChange={handleToggleTheme}
              ariaLabel="Basculer le thème clair ou sombre"
            />
          </div>
        </header>

        {/* Project Secondary Navigation Tabs (Level 2) — @monority/ui Flush Tabs */}
        {section === 'project' && currentProject && !showOnboarding && (
          <div className="no-scrollbar overflow-x-auto px-3 sm:px-6 bg-[var(--mr-bg-surface)] text-[var(--mr-text-primary)] border-b border-[var(--mr-border-subtle)]">
            <Tabs
              variant="flush"
              size="sm"
              value={projectTab}
              onChange={(val) => handleNavigateTab(val as ProjectTab)}
              aria-label="Sections du projet"
            >
              <Tabs.List>
                {tabs.map((tab) => {
                  const Icon = tab.icon;
                  return (
                    <Tabs.Trigger key={tab.key} value={tab.key}>
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span>{tab.label}</span>
                        {tab.count !== undefined && (
                          <span className="font-mono text-[11px] tabular-nums opacity-70">
                            {tab.count}
                          </span>
                        )}
                      </span>
                    </Tabs.Trigger>
                  );
                })}
              </Tabs.List>
            </Tabs>
          </div>
        )}

        {/* Main Workspace Canvas */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-5 pb-24 sm:px-6 sm:py-7 lg:px-8 lg:pb-8">
          <ViewErrorBoundary
            resetKey={`${showOnboarding ? 'onboarding' : section}:${projectTab}:${currentProject?.id ?? 'none'}`}
          >
            <Suspense fallback={<ViewFallback />}>
              {showOnboarding ? (
                <OnboardingWizard
                  db={db}
                  activeProject={currentProject}
                  onDbChange={updateDb}
                  onSelectProject={(pid) => setSelectedProjectId(pid)}
                  onComplete={handleCompleteOnboarding}
                  onNotify={notify}
                />
              ) : (
                <>
                  {section === 'inbox' && (
                <InboxView
                  db={db}
                  aiEnabled={aiEnabled}
                  analyzingSourceId={analyzingSourceId}
                  onAnalyzeSource={analyzeSource}
                  onDbChange={updateDb}
                  onInspectSource={setInspectTarget}
                  onNotify={notify}
                />
              )}

              {section === 'proposals' && (
                <ProposalsView
                  db={db}
                  onDbChange={updateDb}
                  onInspectSource={setInspectTarget}
                  onNotify={notify}
                />
              )}

              {section === 'search' && (
                <SearchView
                  db={db}
                  aiEnabled={aiEnabled}
                  initialProjectId={null}
                  onOpenProjectTab={handleOpenProject}
                  onInspectSource={setInspectTarget}
                />
              )}

              {section === 'pipeline' && (
                <PipelineView
                  db={db}
                  initialProjectId={currentProject?.id ?? null}
                  onDbChange={updateDb}
                  onOpenProjectDecisions={(pid) => handleOpenProject(pid, 'decisions')}
                  onNotify={notify}
                />
              )}

              {section === 'settings' && (
                <SettingsView
                  db={db}
                  theme={theme}
                  aiEnabled={aiEnabled}
                  isOnline={isOnline}
                  hasPendingCloudSync={hasPendingCloudSync}
                  onSyncSettled={() => markPendingSync(false)}
                  cloudSession={cloudSession}
                  onCloudSessionChange={setCloudSession}
                  onToggleTheme={handleToggleTheme}
                  onToggleAiEnabled={handleToggleAiEnabled}
                  onReplaceDatabase={handleReplaceDatabase}
                  onResetDemo={handleResetDemo}
                  onStartEmpty={handleStartEmpty}
                  onReopenOnboarding={handleReopenOnboarding}
                  onNotify={notify}
                />
              )}

              {section === 'project' && !currentProject && (
                <EmptyState
                  variant="card"
                  title="Aucun projet dans votre espace local"
                  description="Créez un premier projet pour commencer à structurer vos décisions, connaissances et documents."
                  action={
                    <Button
                      variant="primary"
                      size="sm"
                      iconLeading={<Plus className="h-4 w-4" />}
                      onClick={handleOpenNewProject}
                    >
                      Nouveau projet
                    </Button>
                  }
                />
              )}

              {section === 'project' && currentProject && (
                <>
                  {projectTab === 'resume' && (
                    <ResumeView
                      db={db}
                      project={currentProject}
                      aiEnabled={aiEnabled}
                      onOpenProposals={openProposalsSection}
                      onDbChange={updateDb}
                      onNavigateTab={handleNavigateTab}
                      onInspectSource={setInspectTarget}
                      onNotify={notify}
                    />
                  )}
                  {projectTab === 'decisions' && (
                    <DecisionsView
                      db={db}
                      project={currentProject}
                      focusDecisionId={focusEntityId}
                      onDbChange={updateDb}
                      onInspectSource={setInspectTarget}
                      onNotify={notify}
                    />
                  )}
                  {projectTab === 'knowledge' && (
                    <KnowledgeView
                      db={db}
                      project={currentProject}
                      onDbChange={updateDb}
                      onInspectSource={setInspectTarget}
                      onNotify={notify}
                    />
                  )}
                  {projectTab === 'questions' && (
                    <QuestionsView
                      db={db}
                      project={currentProject}
                      onDbChange={updateDb}
                      onNavigateTab={handleNavigateTab}
                      onInspectSource={setInspectTarget}
                      onNotify={notify}
                    />
                  )}
                  {projectTab === 'sources' && (
                    <SourcesView
                      db={db}
                      project={currentProject}
                      aiEnabled={aiEnabled}
                      analyzingSourceId={analyzingSourceId}
                      onAnalyzeSource={analyzeSource}
                      onDbChange={updateDb}
                      onInspectSource={setInspectTarget}
                      onNotify={notify}
                    />
                  )}
                  {projectTab === 'documents' && (
                    <DocumentsView
                      db={db}
                      project={currentProject}
                      focusDocumentId={focusEntityId}
                      onDbChange={updateDb}
                      onNotify={notify}
                    />
                  )}
                  {projectTab === 'intelligence' && (
                    <IntelligenceView
                      db={db}
                      project={currentProject}
                      aiEnabled={aiEnabled}
                      onDbChange={updateDb}
                      onNavigateTab={handleNavigateTab}
                      onNotify={notify}
                    />
                  )}
                  {projectTab === 'history' && <HistoryView db={db} project={currentProject} />}
                </>
              )}
                </>
              )}
            </Suspense>
          </ViewErrorBoundary>
        </main>
      </div>

      {/* Create Project Modal */}
      {showNewProjectModal && (
        <NewProjectModal onClose={handleCloseNewProject} onCreate={handleCreateProject} />
      )}

      {/* Slide-Over Source Provenance Viewer */}
      {inspectTarget && (
        <Suspense fallback={null}>
          <SourceViewerDrawer
            db={db}
            target={inspectTarget}
            onClose={() => setInspectTarget(null)}
          />
        </Suspense>
      )}

      {/* Offline Connectivity Indicator */}
      <OfflineIndicator
        isOnline={isOnline}
        hasPendingCloudSync={hasPendingCloudSync && Boolean(cloudSession)}
      />

      {/* Mobile Fixed Bottom Navigation Bar */}
      <MobileBottomNav
        section={section}
        showProposalsNav={showProposalsNav}
        inboxCount={inboxCount}
        pendingProposalsCount={pendingProposalsCount}
        onSelectSection={navigate}
        onOpenMobileMenu={handleOpenMobile}
      />

      {/* Non-blocking Toast via @monority/ui Callout */}
      {toast && (
        <div className="fixed right-4 bottom-18 left-4 z-50 sm:left-auto sm:max-w-md lg:right-5 lg:bottom-5">
          <Callout
            tone={toast.tone === 'error' ? 'danger' : 'info'}
            size="sm"
            variant="surface"
            role="status"
            description={toast.message}
            action={
              <IconButton
                label="Fermer"
                size="sm"
                tone="neutral"
                onClick={() => setToast(null)}
              >
                <X className="h-3.5 w-3.5" />
              </IconButton>
            }
          />
        </div>
      )}
    </div>
  );
}
