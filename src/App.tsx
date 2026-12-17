import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  Moon,
  Plus,
  Search,
  Sun,
  X,
} from 'lucide-react';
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

const LandingView = lazy(() =>
  import('./components/LandingView').then((m) => ({ default: m.LandingView })),
);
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
const SourceViewerDrawer = lazy(() =>
  import('./components/StatusText').then((m) => ({ default: m.SourceViewerDrawer })),
);

function resolveInitialViewMode(): 'landing' | 'app' {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('site') === '1') return 'landing';
    if (
      params.get('app') === '1' ||
      window.location.hash === '#app' ||
      window.location.pathname.startsWith('/app')
    ) {
      return 'app';
    }
    if (window.matchMedia?.('(display-mode: standalone)').matches) return 'app';
    const saved = window.sessionStorage.getItem('monority_view_mode');
    if (saved === 'app' || saved === 'landing') return saved;
    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return 'app';
    return 'landing';
  } catch {
    return 'landing';
  }
}

export default function App() {
  const [viewMode, setViewMode] = useState<'landing' | 'app'>(resolveInitialViewMode);
  const [db, setDb] = useState<MemoryDatabase>(() => localRepository.load());
  const [section, setSection] = useState<WorkspaceSection>(() =>
    db.projects.some((p) => !p.deleted_at) ? 'project' : 'inbox',
  );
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
  const tabRefs = useRef<Partial<Record<ProjectTab, HTMLButtonElement | null>>>({});

  const isOnline = useOnlineStatus();
  const theme: 'light' | 'dark' = db.workspace.settings_json?.theme === 'dark' ? 'dark' : 'light';
  const aiEnabled: boolean = db.workspace.settings_json?.ai_enabled !== false;

  const notify = useCallback((message: string, tone: 'info' | 'error' = 'info') => {
    setToast({ message, tone });
  }, []);

  const { runtimeMode, persistToLocalDisk } = useLocalDiskSync({
    onHydrateDb: setDb,
    onSyncViewMode: setViewMode,
    onNotify: notify,
  });

  const { hasPendingCloudSync, markPendingSync } = useCloudAutoSync({
    db,
    isOnline,
    cloudSession,
    onNotify: notify,
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  const handleSetViewMode = useCallback(
    (nextMode: 'landing' | 'app', targetSection?: 'project' | 'pipeline') => {
      setViewMode(nextMode);
      if (targetSection) {
        setSection(targetSection);
      }
      try {
        window.sessionStorage.setItem('monority_view_mode', nextMode);
      } catch {
        // Ignore storage errors
      }
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [],
  );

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

  const openProposalsSection = useCallback(() => setSection('proposals'), []);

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
        setSection('search');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  // Lock background scroll when mobile drawer is open
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [mobileMenuOpen]);

  // Keep active project tab centered in view on narrow mobile screens
  useEffect(() => {
    if (section !== 'project') return;
    const activeEl = tabRefs.current[projectTab];
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [section, projectTab]);

  const handleToggleTheme = (nextTheme: 'light' | 'dark') => {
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
      setSection('project');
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
  const handleReturnToLanding = useCallback(() => handleSetViewMode('landing'), [handleSetViewMode]);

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
    setSection(firstProj ? 'project' : 'inbox');
    setProjectTab('resume');
  };

  const handleResetDemo = () => {
    const fresh = localRepository.reset();
    updateDb(fresh);
    setSelectedProjectId(fresh.projects[0]?.id ?? null);
    setSection('project');
    setProjectTab('resume');
    notify('Données d’exemple réinitialisées.');
  };

  const handleStartEmpty = () => {
    const empty = localRepository.createEmpty();
    updateDb(empty);
    setSelectedProjectId(null);
    setSection('inbox');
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

  if (viewMode === 'landing') {
    return (
      <ViewErrorBoundary resetKey="landing">
        <Suspense fallback={<ViewFallback variant="landing" />}>
          <LandingView
            db={db}
            theme={theme}
            onToggleTheme={handleToggleTheme}
            onOpenPreview={(target) => handleSetViewMode('app', target ?? 'project')}
          />
        </Suspense>
      </ViewErrorBoundary>
    );
  }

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
      onSelectSection={setSection}
      onOpenProject={handleOpenProjectFromSidebar}
      onToggleArchived={handleToggleArchived}
      onOpenNewProject={handleOpenNewProject}
      onCloseMobile={handleCloseMobile}
      onReturnToLanding={handleReturnToLanding}
    />
  );

  const sectionLabel =
    section === 'inbox'
      ? 'Inbox'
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
    <div className="flex min-h-dvh overflow-x-clip bg-zinc-50 text-zinc-950 dark:bg-zinc-950 dark:text-zinc-50">
      {/* Desktop Left Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-zinc-200 bg-white lg:block dark:border-zinc-800 dark:bg-zinc-900">
        <div className="sticky top-0 h-screen">{sidebarNode}</div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-zinc-950/45 backdrop-blur-[1px] lg:hidden"
          onClick={handleCloseMobile}
          role="dialog"
          aria-modal="true"
          aria-label="Menu des projets et espaces"
        >
          <aside
            className="h-dvh w-72 max-w-[85vw] border-r border-zinc-200 bg-white shadow-xl pb-safe dark:border-zinc-800 dark:bg-zinc-900"
            onClick={(e) => e.stopPropagation()}
          >
            {sidebarNode}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar (Single Row) */}
        <header className="sticky top-0 z-20 flex h-13 items-center justify-between gap-2 border-b border-zinc-200 bg-white/95 px-2 backdrop-blur-xs sm:gap-4 sm:px-6 dark:border-zinc-800 dark:bg-zinc-900/95">
          <div className="flex min-w-0 items-center gap-1 sm:gap-3">
            <button
              type="button"
              onClick={handleOpenMobile}
              className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-md text-zinc-700 hover:bg-zinc-100 lg:hidden dark:text-zinc-200 dark:hover:bg-zinc-800"
              aria-label="Ouvrir la navigation et les projets"
            >
              <Menu className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={handleOpenMobile}
              className="flex min-h-[44px] min-w-0 items-center gap-1.5 rounded-md px-1.5 text-left text-xs text-zinc-500 transition-colors hover:bg-zinc-100 lg:pointer-events-none lg:min-h-0 lg:px-0 lg:hover:bg-transparent dark:text-zinc-400 dark:hover:bg-zinc-800"
              aria-label="Changer de projet ou d’espace"
            >
              <span className="hidden sm:inline">{db.workspace.name}</span>
              <span className="hidden sm:inline">/</span>
              <span className="truncate text-sm font-semibold text-zinc-950 lg:text-xs lg:font-medium lg:text-zinc-900 dark:text-zinc-50 dark:lg:text-zinc-100">
                {sectionLabel}
              </span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-400 lg:hidden" />
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <PWAInstallButton
              variant="header"
              onInstalled={() => notify('Monority Project Memory installée sur cet appareil.')}
            />

            <button
              type="button"
              onClick={() => setSection('search')}
              className="hidden items-center gap-2 rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs text-zinc-500 transition-colors hover:border-zinc-300 hover:text-zinc-800 sm:inline-flex dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-400 dark:hover:text-zinc-200"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Rechercher…</span>
              <kbd className="font-mono text-[10px] text-zinc-400">/</kbd>
            </button>

            <button
              type="button"
              onClick={() => handleToggleTheme(theme === 'light' ? 'dark' : 'light')}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 sm:min-h-[36px] sm:min-w-[36px] dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              aria-label="Basculer le thème clair/sombre"
              title="Basculer le thème clair/sombre"
            >
              {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {/* Project Secondary Navigation Tabs (Level 2) */}
        {section === 'project' && currentProject && (
          <div className="relative border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            <div
              className="no-scrollbar -mb-px flex touch-pan-x gap-1 overflow-x-auto px-3 sm:gap-5 sm:px-6"
              role="tablist"
              aria-label="Sections du projet"
            >
              {tabs.map((tab) => {
                const Icon = tab.icon;
                const active = projectTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    ref={(el) => {
                      tabRefs.current[tab.key] = el;
                    }}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleNavigateTab(tab.key)}
                    className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 py-2.5 text-xs font-medium transition-colors sm:min-h-0 sm:px-0 sm:py-3 ${
                      active
                        ? 'border-indigo-600 text-indigo-700 dark:border-indigo-400 dark:text-indigo-300'
                        : 'border-transparent text-zinc-600 hover:border-zinc-300 hover:text-zinc-950 dark:text-zinc-400 dark:hover:border-zinc-700 dark:hover:text-zinc-100'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{tab.label}</span>
                    {tab.count !== undefined && (
                      <span className="font-mono text-[11px] tabular-nums opacity-70">
                        {tab.count}
                      </span>
                    )}
                  </button>
                );
              })}
              <span className="w-4 shrink-0 sm:hidden" aria-hidden="true" />
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 right-0 bottom-0 w-8 bg-gradient-to-l from-white to-transparent sm:hidden dark:from-zinc-900"
            />
          </div>
        )}

        {/* Main Workspace Canvas */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-5 pb-24 sm:px-6 sm:py-7 lg:px-8 lg:pb-8">
          <ViewErrorBoundary resetKey={`${section}:${projectTab}:${currentProject?.id ?? 'none'}`}>
            <Suspense fallback={<ViewFallback />}>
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
                  onNotify={notify}
                />
              )}

              {section === 'project' && !currentProject && (
                <div className="rounded-lg border border-dashed border-zinc-300 bg-white px-6 py-16 text-center dark:border-zinc-700 dark:bg-zinc-900">
                  <h2 className="font-display text-lg font-semibold text-zinc-950 dark:text-zinc-50">
                    Aucun projet dans votre espace local
                  </h2>
                  <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">
                    Créez un premier projet pour commencer à structurer vos décisions, connaissances et documents.
                  </p>
                  <button
                    type="button"
                    onClick={handleOpenNewProject}
                    className="mt-5 inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700"
                  >
                    <Plus className="h-4 w-4" />
                    Nouveau projet
                  </button>
                </div>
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
            </Suspense>
          </ViewErrorBoundary>
        </main>
      </div>

      {/* Create Project Modal */}
      {showNewProjectModal && (
        <NewProjectModal onClose={handleCloseNewProject} onCreate={handleCreateProject} />
      )}

      {/* Slide-Over Source Provenance Viewer (lazy-loaded on demand) */}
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
        onSelectSection={setSection}
        onOpenMobileMenu={handleOpenMobile}
      />

      {/* Non-blocking Toast */}
      {toast && (
        <div
          role="status"
          className={`fixed right-4 bottom-18 left-4 z-50 flex items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-xs font-medium shadow-lg sm:left-auto lg:right-5 lg:bottom-5 ${
            toast.tone === 'error'
              ? 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-200'
              : 'border-zinc-200 bg-zinc-900 text-zinc-50 dark:border-zinc-700 dark:bg-zinc-100 dark:text-zinc-950'
          }`}
        >
          <span>{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="shrink-0 opacity-70 hover:opacity-100"
            aria-label="Fermer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
