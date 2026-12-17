import React from 'react';
import {
  Archive,
  Folder,
  Inbox,
  Plug,
  Plus,
  Search,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import type { Project } from '../domain/types';
import { MonomoryMark } from './MonomoryMark';

export type WorkspaceSection = 'project' | 'inbox' | 'proposals' | 'search' | 'pipeline' | 'settings';

export interface AppSidebarProps {
  runtimeMode: 'local-app' | 'site-preview';
  section: WorkspaceSection;
  currentProjectId: string | null;
  activeProjects: Project[];
  archivedProjects: Project[];
  showArchivedProjects: boolean;
  inboxCount: number;
  pendingProposalsCount: number;
  showProposalsNav: boolean;
  isOnline: boolean;
  cloudUserEmail: string | null;
  onSelectSection: (section: WorkspaceSection) => void;
  onOpenProject: (projectId: string) => void;
  onToggleArchived: () => void;
  onOpenNewProject: () => void;
  onCloseMobile: () => void;
  onReturnToLanding: () => void;
}

export const AppSidebar: React.FC<AppSidebarProps> = React.memo(
  ({
    runtimeMode,
    section,
    currentProjectId,
    activeProjects,
    archivedProjects,
    showArchivedProjects,
    inboxCount,
    pendingProposalsCount,
    showProposalsNav,
    isOnline,
    cloudUserEmail,
    onSelectSection,
    onOpenProject,
    onToggleArchived,
    onOpenNewProject,
    onCloseMobile,
    onReturnToLanding,
  }) => {
    return (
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
                onCloseMobile();
                onReturnToLanding();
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
            onClick={onCloseMobile}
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
                onSelectSection('inbox');
                onCloseMobile();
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

            {showProposalsNav && (
              <button
                type="button"
                onClick={() => {
                  onSelectSection('proposals');
                  onCloseMobile();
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
                onSelectSection('search');
                onCloseMobile();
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
                onSelectSection('pipeline');
                onCloseMobile();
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
                onSelectSection('settings');
                onCloseMobile();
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
                  onCloseMobile();
                  onOpenNewProject();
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
                    onCloseMobile();
                    onOpenNewProject();
                  }}
                  className="w-full rounded-md border border-dashed border-zinc-300 px-3 py-2.5 text-left text-xs text-zinc-500 hover:border-indigo-400 hover:text-indigo-700 dark:border-zinc-700 dark:text-zinc-400"
                >
                  + Créer votre premier projet
                </button>
              ) : (
                activeProjects.map((proj) => {
                  const selected = section === 'project' && currentProjectId === proj.id;
                  return (
                    <button
                      key={proj.id}
                      type="button"
                      onClick={() => onOpenProject(proj.id)}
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
                  onClick={onToggleArchived}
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
                      const selected = section === 'project' && currentProjectId === proj.id;
                      return (
                        <button
                          key={proj.id}
                          type="button"
                          onClick={() => onOpenProject(proj.id)}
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
            onSelectSection('settings');
            onCloseMobile();
          }}
          className="w-full border-t border-zinc-200 px-4 py-3 text-left text-[11px] text-zinc-500 transition-colors hover:bg-zinc-50 hover:text-zinc-900 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800/50 dark:hover:text-zinc-200"
        >
          {!isOnline
            ? 'Hors ligne · Mémoire locale active'
            : cloudUserEmail
              ? `Cloud · ${cloudUserEmail}`
              : runtimeMode === 'local-app'
                ? 'Disque local · Temps réel MCP (SSE)'
                : 'Preview navigateur · 100 % local'}
        </button>
      </div>
    );
  },
);

AppSidebar.displayName = 'AppSidebar';
