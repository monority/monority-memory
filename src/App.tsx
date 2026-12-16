import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  BookmarkCheck,
  BookOpen,
  ChevronDown,
  FileText,
  Folder,
  GitFork,
  HelpCircle,
  History,
  Inbox,
  Layers,
  LayoutDashboard,
  Menu,
  Moon,
  Plug,
  Plus,
  Search,
  Settings,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { DecisionsView } from './components/DecisionsView';
import { DocumentsView } from './components/DocumentsView';
import { HistoryView, SettingsView } from './components/HistorySettingsView';
import { InboxView } from './components/InboxView';
import { IntelligenceView } from './components/IntelligenceView';
import { KnowledgeView, QuestionsView } from './components/KnowledgeQuestionsView';
import { LandingView } from './components/LandingView';
import { MonomoryMark } from './components/MonomoryMark';
import { PipelineView } from './components/PipelineView';
import { ProposalsView } from './components/ProposalsView';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import type { ProjectTab } from './components/ResumeView';
import { ResumeView } from './components/ResumeView';
import { SearchView } from './components/SearchView';
import { SourcesView } from './components/SourcesView';
import type { SourceInspectionTarget } from './components/StatusText';
import { SourceViewerDrawer } from './components/StatusText';
import { cmdCreateProject, cmdRecordAIProposals } from './domain/store';
import type { AIProposalContent, AIProposalTaskType, MemoryDatabase, Source } from './domain/types';
import { useOnlineStatus } from './hooks/usePWA';
import { requestSourceExtraction } from './services/aiClient';
import type { CloudSession } from './services/syncClient';
import { loadDeviceMeta, pushWorkspaceToCloud, saveDeviceMeta } from './services/syncClient';
import { localRepository } from './storage/localRepository';

type WorkspaceSection = 'project' | 'inbox' | 'proposals' | 'search' | 'pipeline' | 'settings';

export default function App() {
  const [runtimeMode, setRuntimeMode] = useState<'local-app' | 'site-preview'>(() => {
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    return host === 'localhost' || host === '127.0.0.1' || host === '::1'
      ? 'local-app'
      : 'site-preview';
  });
  const [viewMode, setViewMode] = useState<'landing' | 'app'>(() => {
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
  });
  const [db, setDb] = useState<MemoryDatabase>(() => localRepository.load());
  const diskMtimeRef = useRef<number>(0);
  const diskSaveInFlightRef = useRef<boolean>(false);
  const [section, setSection] = useState<WorkspaceSection>(() => {
    const initial = localRepository.load();
    return initial.projects.some((p) => !p.deleted_at) ? 'project' : 'inbox';
  });
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(() => {
    const initial = localRepository.load();
    return initial.projects.find((p) => !p.deleted_at && p.status !== 'Archived')?.id ?? initial.projects[0]?.id ?? null;
  });
  const [projectTab, setProjectTab] = useState<ProjectTab>('resume');
  const [focusEntityId, setFocusEntityId] = useState<string | null>(null);
  const [showArchivedProjects, setShowArchivedProjects] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const tabRefs = useRef<Partial<Record<ProjectTab, HTMLButtonElement | null>>>({});

  // Create project modal
  const [showNewProjectModal, setShowNewProjectModal] = useState(false);
  const [newProjName, setNewProjName] = useState('');
  const [newProjObjective, setNewProjObjective] = useState('');
  const [newProjPhase, setNewProjPhase] = useState('Cadrage');

  // Slide-over source inspector
  const [inspectTarget, setInspectTarget] = useState<SourceInspectionTarget | null>(null);

  // Toast notification & Cloud session (held strictly in memory, never in localStorage)
  const [toast, setToast] = useState<{ message: string; tone: 'info' | 'error' } | null>(null);
  const [analyzingSourceId, setAnalyzingSourceId] = useState<string | null>(null);
  const [cloudSession, setCloudSession] = useState<CloudSession | null>(null);
  const [hasPendingCloudSync, setHasPendingCloudSync] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('monority_pending_sync_v1') === '1';
    } catch {
      return false;
    }
  });
  const isOnline = useOnlineStatus();

  const theme: 'light' | 'dark' = db.workspace.settings_json?.theme === 'dark' ? 'dark' : 'light';
  const aiEnabled: boolean = db.workspace.settings_json?.ai_enabled !== false;

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  const handleSetViewMode = useCallback((nextMode: 'landing' | 'app', targetSection?: 'project' | 'pipeline') => {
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
  }, []);

  const markPendingSync = useCallback((pending: boolean) => {
    setHasPendingCloudSync(pending);
    try {
      if (pending) window.localStorage.setItem('monority_pending_sync_v1', '1');
      else window.localStorage.removeItem('monority_pending_sync_v1');
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const persistToLocalDisk = useCallback((next: MemoryDatabase) => {
    diskSaveInFlightRef.current = true;
    void fetch('/api/local/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state: next }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { mtime_ms?: number } | null) => {
        if (data && typeof data.mtime_ms === 'number') {
          diskMtimeRef.current = data.mtime_ms;
        }
      })
      .catch(() => {
        // Offline or preview fallback — localStorage already persisted
      })
      .finally(() => {
        diskSaveInFlightRef.current = false;
      });
  }, []);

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

  const notify = useCallback((message: string, tone: 'info' | 'error' = 'info') => {
    setToast({ message, tone });
  }, []);

  // Detect server runtime mode (real local-app vs hosted site-preview) and hydrate from disk in local-app mode
  useEffect(() => {
    let cancelled = false;
    void fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then(async (health: { runtime_mode?: 'local-app' | 'site-preview' } | null) => {
        if (cancelled || !health?.runtime_mode) return;
        const mode = health.runtime_mode;
        setRuntimeMode(mode);
        const params = new URLSearchParams(window.location.search);
        if (mode === 'local-app' && params.get('site') !== '1') {
          setViewMode('app');
          try {
            const stateRes = await fetch('/api/local/state');
            if (!stateRes.ok || cancelled) return;
            const payload = (await stateRes.json()) as {
              state?: MemoryDatabase;
              mtime_ms?: number;
            };
            if (payload.state && !cancelled) {
              setDb(payload.state);
              localRepository.save(payload.state);
              if (typeof payload.mtime_ms === 'number') {
                diskMtimeRef.current = payload.mtime_ms;
              }
            }
          } catch {
            // Keep localStorage state if disk bridge unreachable
          }
        } else if (mode === 'site-preview' && params.get('app') !== '1' && !window.location.pathname.startsWith('/app')) {
          const saved = window.sessionStorage.getItem('monority_view_mode');
          if (!saved && !window.matchMedia?.('(display-mode: standalone)').matches) {
            setViewMode('landing');
          }
        }
      })
      .catch(() => {
        // Offline PWA startup — continue with localStorage
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // In real local-app mode, poll .monority/memory.json mtime so MCP agent pushes appear live
  useEffect(() => {
    if (runtimeMode !== 'local-app') return;
    const interval = window.setInterval(() => {
      if (document.visibilityState !== 'visible' || diskSaveInFlightRef.current) return;
      const since = diskMtimeRef.current;
      void fetch(`/api/local/state?since=${since}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((payload: { unchanged?: boolean; mtime_ms?: number; state?: MemoryDatabase } | null) => {
          if (!payload || payload.unchanged || !payload.state) return;
          if (typeof payload.mtime_ms === 'number' && payload.mtime_ms <= diskMtimeRef.current) return;
          if (typeof payload.mtime_ms === 'number') {
            diskMtimeRef.current = payload.mtime_ms;
          }
          setDb(payload.state);
          localRepository.save(payload.state);
          notify('Mémoire actualisée depuis le disque local (MCP).');
        })
        .catch(() => {
          // Ignore transient polling errors
        });
    }, 4000);
    return () => window.clearInterval(interval);
  }, [runtimeMode, notify]);

  // Automatically push queued offline changes to Neon when connectivity returns (never silently overwrites)
  useEffect(() => {
    if (!isOnline || !cloudSession || !hasPendingCloudSync) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const meta = loadDeviceMeta();
      try {
        const res = await pushWorkspaceToCloud({
          token: cloudSession.token,
          device_id: meta.device_id,
          device_label: meta.device_label,
          expected_revision: meta.last_synced_revision,
          state: db,
          summary: `Sync auto au retour en ligne (${db.projects.length} projet(s), ${db.decisions.length} décision(s))`,
          force: false,
        });
        if (cancelled) return;
        if (res.status === 'conflict') {
          notify(
            'Connexion rétablie : conflit de révision détecté dans le Cloud. Ouvrez Paramètres pour choisir la version.',
            'error',
          );
          return;
        }
        saveDeviceMeta({
          ...meta,
          last_synced_revision: res.workspace_revision,
          last_synced_at: res.synced_at,
        });
        markPendingSync(false);
        notify(`Synchronisation automatique effectuée vers Neon (rév. ${res.workspace_revision}).`);
      } catch {
        // Keep pending flag set for next reconnect or manual push
      }
    }, 1200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOnline, cloudSession, hasPendingCloudSync, db, markPendingSync, notify]);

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

  const handleAnalyzeSource = useCallback(
    async (source: Source, targetProjectId: string | null) => {
      setAnalyzingSourceId(source.id);
      try {
        const result = await requestSourceExtraction(db, source, targetProjectId);
        const items: Array<{
          task_type: AIProposalTaskType;
          content: AIProposalContent;
          source_refs: Array<{ source_id: string; chunk_id: string; quote: string }>;
        }> = [];

        for (const cand of result.candidates) {
          if (cand.kind === 'decision') {
            items.push({
              task_type: 'extract_decision',
              content: {
                kind: 'decision',
                question: cand.question,
                context: cand.context,
                choice: cand.choice,
                reasoning: cand.reasoning,
                alternatives: cand.alternatives,
                consequences: cand.consequences,
              },
              source_refs: cand.source_refs.map((r) => ({
                source_id: r.source_id,
                chunk_id: r.chunk_id,
                quote: r.quote,
              })),
            });
          } else if (cand.kind === 'knowledge_item') {
            items.push({
              task_type: 'extract_knowledge',
              content: {
                kind: 'knowledge_item',
                category: cand.category,
                title: cand.title,
                body: cand.body,
              },
              source_refs: cand.source_refs.map((r) => ({
                source_id: r.source_id,
                chunk_id: r.chunk_id,
                quote: r.quote,
              })),
            });
          } else if (cand.kind === 'open_question') {
            items.push({
              task_type: 'extract_open_question',
              content: {
                kind: 'open_question',
                question: cand.question,
                context: cand.context,
              },
              source_refs: cand.source_refs.map((r) => ({
                source_id: r.source_id,
                chunk_id: r.chunk_id,
                quote: r.quote,
              })),
            });
          }
        }

        if (!targetProjectId && result.suggested_projects.length > 0) {
          items.push({
            task_type: 'classify_source',
            content: {
              kind: 'classification',
              source_id: source.id,
              suggested_projects: result.suggested_projects,
            },
            source_refs: [],
          });
        }

        const defaultProjectForProposals =
          targetProjectId ?? result.suggested_projects[0]?.project_id ?? null;

        const rec = cmdRecordAIProposals(db, {
          source_id: source.id,
          project_id: defaultProjectForProposals,
          provider: result.provider,
          model: result.model,
          prompt_version: result.prompt_version,
          generated_at: result.generated_at,
          items,
        });

        if (!rec.ok) {
          notify(rec.error.message, 'error');
          return;
        }

        updateDb(rec.data.db);
        const totalRejected = result.rejected_unanchored_count + rec.data.rejected_unanchored;
        if (rec.data.proposals.length === 0) {
          notify(
            totalRejected > 0
              ? `Aucune proposition retenue (${totalRejected} extrait(s) non vérifiable(s) écarté(s)).`
              : 'Aucun élément structuré détecté dans cette source.',
          );
        } else {
          notify(
            `${rec.data.proposals.length} proposition(s) sourcée(s) prête(s) à valider${
              totalRejected > 0 ? ` (${totalRejected} non ancrée(s) écartée(s))` : ''
            }.`,
          );
          setSection('proposals');
        }
      } catch (err) {
        notify(
          err instanceof Error ? err.message : 'Erreur lors de l’analyse IA.',
          'error',
        );
      } finally {
        setAnalyzingSourceId(null);
      }
    },
    [db, updateDb, notify],
  );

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

  const handleOpenProject = (projectId: string, tab: ProjectTab = 'resume', focusId?: string) => {
    setSelectedProjectId(projectId);
    setProjectTab(tab);
    setFocusEntityId(focusId ?? null);
    setSection('project');
    setMobileMenuOpen(false);
  };

  const handleCreateProject = (e: React.FormEvent) => {
    e.preventDefault();
    const res = cmdCreateProject(db, {
      name: newProjName,
      objective: newProjObjective,
      phase: newProjPhase,
    });
    if (!res.ok) {
      notify(res.error.message, 'error');
      return;
    }
    updateDb(res.data.db);
    setNewProjName('');
    setNewProjObjective('');
    setNewProjPhase('Cadrage');
    setShowNewProjectModal(false);
    handleOpenProject(res.data.project.id, 'resume');
    notify(`Projet « ${res.data.project.name} » créé.`);
  };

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

  const sidebarContent = (
    <div className="flex h-full flex-col">
      {/* Brand Header */}
      <div className="flex h-13 items-center justify-between border-b border-zinc-200 px-4 dark:border-zinc-800">
        {runtimeMode === 'local-app' ? (
          <div className="flex items-center gap-2.5 text-left">
            <MonomoryMark className="h-6 w-6 shrink-0" />
            <div className="leading-none">
              <div className="font-display text-sm font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                monomory
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                App locale
              </div>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              handleSetViewMode('landing');
            }}
            className="flex items-center gap-2.5 text-left transition-opacity hover:opacity-80"
            title="Retour à la page de présentation"
          >
            <MonomoryMark className="h-6 w-6 shrink-0" />
            <div className="leading-none">
              <div className="font-display text-sm font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                monomory
              </div>
              <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                Retour au site
              </div>
            </div>
          </button>
        )}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 lg:hidden dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          aria-label="Fermer le menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Workspace Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Navigation principale">
        <div className="space-y-0.5">
          <button
            type="button"
            onClick={() => {
              setSection('inbox');
              setMobileMenuOpen(false);
            }}
            className={`flex w-full items-center justify-between rounded-md px-2.5 py-2 text-sm font-medium transition-colors ${
              section === 'inbox'
                ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800/70'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Inbox className="h-4 w-4 shrink-0" />
              <span>Inbox</span>
            </span>
            {inboxCount > 0 && (
              <span className="font-mono text-xs tabular-nums text-amber-700 dark:text-amber-400">
                {inboxCount}
              </span>
            )}
          </button>

          {(aiEnabled || db.ai_proposals.length > 0) && (
            <button
              type="button"
              onClick={() => {
                setSection('proposals');
                setMobileMenuOpen(false);
              }}
              className={`flex w-full items-center justify-between rounded-md px-2.5 py-2 text-sm font-medium transition-colors ${
                section === 'proposals'
                  ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                  : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800/70'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Sparkles className="h-4 w-4 shrink-0" />
                <span>Propositions IA</span>
              </span>
              {pendingProposalsCount > 0 && (
                <span className="font-mono text-xs tabular-nums text-amber-700 dark:text-amber-400">
                  {pendingProposalsCount}
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setSection('search');
              setMobileMenuOpen(false);
            }}
            className={`flex w-full items-center justify-between rounded-md px-2.5 py-2 text-sm font-medium transition-colors ${
              section === 'search'
                ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800/70'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Search className="h-4 w-4 shrink-0" />
              <span>Recherche</span>
            </span>
            <kbd className="font-mono text-[11px] text-zinc-400">/</kbd>
          </button>

          <button
            type="button"
            onClick={() => {
              setSection('pipeline');
              setMobileMenuOpen(false);
            }}
            className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors ${
              section === 'pipeline'
                ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800/70'
            }`}
          >
            <Plug className="h-4 w-4 shrink-0" />
            <span>Pipeline MCP</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSection('settings');
              setMobileMenuOpen(false);
            }}
            className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors ${
              section === 'settings'
                ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800/70'
            }`}
          >
            <Settings className="h-4 w-4 shrink-0" />
            <span>Paramètres</span>
          </button>
        </div>

        {/* Projects List */}
        <div className="mt-7">
          <div className="flex items-center justify-between px-2.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Projets
            </span>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setShowNewProjectModal(true);
              }}
              className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-sm text-zinc-500 transition-colors hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              title="Nouveau projet"
              aria-label="Nouveau projet"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-2 space-y-0.5">
            {activeProjects.length === 0 ? (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setShowNewProjectModal(true);
                }}
                className="w-full rounded-md border border-dashed border-zinc-300 px-3 py-2.5 text-left text-xs text-zinc-500 hover:border-indigo-400 hover:text-indigo-700 dark:border-zinc-700 dark:text-zinc-400"
              >
                + Créer votre premier projet
              </button>
            ) : (
              activeProjects.map((proj) => {
                const selected = section === 'project' && currentProject?.id === proj.id;
                return (
                  <button
                    key={proj.id}
                    type="button"
                    onClick={() => handleOpenProject(proj.id, 'resume')}
                    className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm transition-colors ${
                      selected
                        ? 'bg-indigo-50 font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                        : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800/70'
                    }`}
                  >
                    <Folder className="h-4 w-4 shrink-0 opacity-75" />
                    <span className="truncate">{proj.name}</span>
                  </button>
                );
              })
            )}
          </div>

          {archivedProjects.length > 0 && (
            <div className="mt-5">
              <button
                type="button"
                onClick={() => setShowArchivedProjects((v) => !v)}
                className="flex w-full items-center justify-between px-2.5 text-xs text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Archive className="h-3.5 w-3.5" />
                  Archivés ({archivedProjects.length})
                </span>
                <span>{showArchivedProjects ? '−' : '+'}</span>
              </button>
              {showArchivedProjects && (
                <div className="mt-1.5 space-y-0.5">
                  {archivedProjects.map((proj) => {
                    const selected = section === 'project' && currentProject?.id === proj.id;
                    return (
                      <button
                        key={proj.id}
                        type="button"
                        onClick={() => handleOpenProject(proj.id, 'resume')}
                        className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors ${
                          selected
                            ? 'bg-zinc-200 font-medium text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100'
                            : 'text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800/50'
                        }`}
                      >
                        <Archive className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{proj.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </nav>

      {/* Footer link to Sync / Storage */}
      <button
        type="button"
        onClick={() => {
          setSection('settings');
          setMobileMenuOpen(false);
        }}
        className="w-full border-t border-zinc-200 px-4 py-3 text-left text-[11px] text-zinc-500 transition-colors hover:bg-zinc-50 hover:text-zinc-900 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800/50 dark:hover:text-zinc-200"
      >
        {!isOnline
          ? 'Hors ligne · Mémoire locale active'
          : cloudSession
            ? `Cloud · ${cloudSession.user.email}`
            : runtimeMode === 'local-app'
              ? 'Disque local · .monority/memory.json'
              : 'Preview navigateur · 100 % local'}
      </button>
    </div>
  );

  const showProposalsNav = aiEnabled || db.ai_proposals.length > 0;

  if (viewMode === 'landing') {
    return (
      <LandingView
        db={db}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onOpenPreview={(target) => handleSetViewMode('app', target ?? 'project')}
      />
    );
  }

  return (
    <div className="flex min-h-dvh overflow-x-clip bg-zinc-50 text-zinc-950 dark:bg-zinc-950 dark:text-zinc-50">
      {/* Desktop Left Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-zinc-200 bg-white lg:block dark:border-zinc-800 dark:bg-zinc-900">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-zinc-950/45 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Menu des projets et espaces"
        >
          <aside
            className="h-dvh w-72 max-w-[85vw] border-r border-zinc-200 bg-white shadow-xl pb-safe dark:border-zinc-800 dark:bg-zinc-900"
            onClick={(e) => e.stopPropagation()}
          >
            {sidebarContent}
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
              onClick={() => setMobileMenuOpen(true)}
              className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-md text-zinc-700 hover:bg-zinc-100 lg:hidden dark:text-zinc-200 dark:hover:bg-zinc-800"
              aria-label="Ouvrir la navigation et les projets"
            >
              <Menu className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="flex min-h-[44px] min-w-0 items-center gap-1.5 rounded-md px-1.5 text-left text-xs text-zinc-500 transition-colors hover:bg-zinc-100 lg:pointer-events-none lg:min-h-0 lg:px-0 lg:hover:bg-transparent dark:text-zinc-400 dark:hover:bg-zinc-800"
              aria-label="Changer de projet ou d’espace"
            >
              <span className="hidden sm:inline">{db.workspace.name}</span>
              <span className="hidden sm:inline">/</span>
              <span className="truncate text-sm font-semibold text-zinc-950 lg:text-xs lg:font-medium lg:text-zinc-900 dark:text-zinc-50 dark:lg:text-zinc-100">
                {section === 'inbox'
                  ? 'Inbox'
                  : section === 'proposals'
                    ? 'Propositions IA'
                    : section === 'search'
                      ? 'Recherche'
                      : section === 'pipeline'
                        ? 'Pipeline MCP'
                        : section === 'settings'
                          ? 'Paramètres'
                          : currentProject?.name ?? 'Projets'}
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
                    onClick={() => {
                      setProjectTab(tab.key);
                      setFocusEntityId(null);
                    }}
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
            {/* Subtle edge fade hinting horizontal scroll on mobile */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 right-0 bottom-0 w-8 bg-gradient-to-l from-white to-transparent sm:hidden dark:from-zinc-900"
            />
          </div>
        )}

        {/* Main Workspace Canvas */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-5 pb-24 sm:px-6 sm:py-7 lg:px-8 lg:pb-8">
          {section === 'inbox' && (
            <InboxView
              db={db}
              aiEnabled={aiEnabled}
              analyzingSourceId={analyzingSourceId}
              onAnalyzeSource={handleAnalyzeSource}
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
                onClick={() => setShowNewProjectModal(true)}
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
                  onOpenProposals={() => setSection('proposals')}
                  onDbChange={updateDb}
                  onNavigateTab={(tab, focusId) => {
                    setProjectTab(tab);
                    setFocusEntityId(focusId ?? null);
                  }}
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
                  onNavigateTab={(tab, focusId) => {
                    setProjectTab(tab);
                    setFocusEntityId(focusId ?? null);
                  }}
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
                  onAnalyzeSource={handleAnalyzeSource}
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
                  onNavigateTab={(tab, focusId) => {
                    setProjectTab(tab);
                    setFocusEntityId(focusId ?? null);
                  }}
                  onNotify={notify}
                />
              )}
              {projectTab === 'history' && <HistoryView db={db} project={currentProject} />}
            </>
          )}
        </main>
      </div>

      {/* Create Project Modal */}
      {showNewProjectModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 p-4 backdrop-blur-[1px]"
          onClick={() => setShowNewProjectModal(false)}
        >
          <form
            onSubmit={handleCreateProject}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-lg border border-zinc-200 bg-white p-6 shadow-xl dark:border-zinc-800 dark:bg-zinc-900"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-zinc-950 dark:text-zinc-50">
                Nouveau projet
              </h2>
              <button
                type="button"
                onClick={() => setShowNewProjectModal(false)}
                className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Nom du projet *
              </label>
              <input
                type="text"
                required
                autoFocus
                value={newProjName}
                onChange={(e) => setNewProjName(e.target.value)}
                placeholder="Ex. Refonte facturation, Rénovation cuisine…"
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Objectif principal (optionnel)
              </label>
              <input
                type="text"
                value={newProjObjective}
                onChange={(e) => setNewProjObjective(e.target.value)}
                placeholder="Quel résultat concret visez-vous ?"
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Phase initiale
              </label>
              <input
                type="text"
                value={newProjPhase}
                onChange={(e) => setNewProjPhase(e.target.value)}
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNewProjectModal(false)}
                className="rounded-md px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="rounded-md bg-indigo-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
              >
                Créer le projet
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Slide-Over Source Provenance Viewer */}
      <SourceViewerDrawer
        db={db}
        target={inspectTarget}
        onClose={() => setInspectTarget(null)}
      />

      {/* Offline Connectivity Indicator (Only visible when offline) */}
      <OfflineIndicator
        isOnline={isOnline}
        hasPendingCloudSync={hasPendingCloudSync && Boolean(cloudSession)}
      />

      {/* Mobile Fixed Bottom Navigation Bar (Thumb Zone) */}
      <nav
        aria-label="Navigation mobile"
        className="fixed right-0 bottom-0 left-0 z-30 border-t border-zinc-200 bg-white/95 backdrop-blur-md lg:hidden pb-safe dark:border-zinc-800 dark:bg-zinc-900/95"
      >
        <div
          className={`grid h-14 items-center ${
            showProposalsNav ? 'grid-cols-5' : 'grid-cols-4'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              if (section === 'project') {
                setMobileMenuOpen(true);
              } else {
                setSection('project');
              }
            }}
            className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 px-1 transition-colors ${
              section === 'project'
                ? 'text-indigo-600 dark:text-indigo-400'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            <Folder className="h-5 w-5 shrink-0" />
            <span className="max-w-full truncate text-[10px] font-medium leading-none">
              Projets
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSection('inbox')}
            className={`relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 px-1 transition-colors ${
              section === 'inbox'
                ? 'text-indigo-600 dark:text-indigo-400'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            <span className="relative">
              <Inbox className="h-5 w-5 shrink-0" />
              {inboxCount > 0 && (
                <span className="absolute -top-1.5 -right-2.5 font-mono text-[10px] font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                  {inboxCount}
                </span>
              )}
            </span>
            <span className="max-w-full truncate text-[10px] font-medium leading-none">
              Inbox
            </span>
          </button>

          {showProposalsNav && (
            <button
              type="button"
              onClick={() => setSection('proposals')}
              className={`relative flex min-h-[44px] flex-col items-center justify-center gap-0.5 px-1 transition-colors ${
                section === 'proposals'
                  ? 'text-indigo-600 dark:text-indigo-400'
                  : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
              }`}
            >
              <span className="relative">
                <Sparkles className="h-5 w-5 shrink-0" />
                {pendingProposalsCount > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 font-mono text-[10px] font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                    {pendingProposalsCount}
                  </span>
                )}
              </span>
              <span className="max-w-full truncate text-[10px] font-medium leading-none">
                IA
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setSection('search')}
            className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 px-1 transition-colors ${
              section === 'search'
                ? 'text-indigo-600 dark:text-indigo-400'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            <Search className="h-5 w-5 shrink-0" />
            <span className="max-w-full truncate text-[10px] font-medium leading-none">
              Recherche
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSection('settings')}
            className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 px-1 transition-colors ${
              section === 'settings'
                ? 'text-indigo-600 dark:text-indigo-400'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            <Settings className="h-5 w-5 shrink-0" />
            <span className="max-w-full truncate text-[10px] font-medium leading-none">
              Réglages
            </span>
          </button>
        </div>
      </nav>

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
