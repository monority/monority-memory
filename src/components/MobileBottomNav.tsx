import React from 'react';
import { Folder, Inbox, Search, Settings, Sparkles } from 'lucide-react';
import type { WorkspaceSection } from './AppSidebar';

interface MobileBottomNavProps {
  section: WorkspaceSection;
  showProposalsNav: boolean;
  inboxCount: number;
  pendingProposalsCount: number;
  onSelectSection: (section: WorkspaceSection) => void;
  onOpenMobileMenu: () => void;
}

export const MobileBottomNav = React.memo(function MobileBottomNav({
  section,
  showProposalsNav,
  inboxCount,
  pendingProposalsCount,
  onSelectSection,
  onOpenMobileMenu,
}: MobileBottomNavProps) {
  return (
    <nav
      aria-label="Navigation mobile"
      className="fixed right-0 bottom-0 left-0 z-30 border-t border-zinc-200 bg-white/95 backdrop-blur-md lg:hidden pb-safe dark:border-zinc-800 dark:bg-zinc-900/95"
    >
      <div className={`grid h-14 items-center ${showProposalsNav ? 'grid-cols-5' : 'grid-cols-4'}`}>
        <button
          type="button"
          onClick={() => {
            if (section === 'project') {
              onOpenMobileMenu();
            } else {
              onSelectSection('project');
            }
          }}
          className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 px-1 transition-colors ${
            section === 'project'
              ? 'text-indigo-600 dark:text-indigo-400'
              : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
          }`}
        >
          <Folder className="h-5 w-5 shrink-0" />
          <span className="max-w-full truncate text-[10px] font-medium leading-none">Projets</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectSection('inbox')}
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
          <span className="max-w-full truncate text-[10px] font-medium leading-none">Inbox</span>
        </button>

        {showProposalsNav && (
          <button
            type="button"
            onClick={() => onSelectSection('proposals')}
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
            <span className="max-w-full truncate text-[10px] font-medium leading-none">IA</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => onSelectSection('search')}
          className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 px-1 transition-colors ${
            section === 'search'
              ? 'text-indigo-600 dark:text-indigo-400'
              : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
          }`}
        >
          <Search className="h-5 w-5 shrink-0" />
          <span className="max-w-full truncate text-[10px] font-medium leading-none">Recherche</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectSection('settings')}
          className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 px-1 transition-colors ${
            section === 'settings'
              ? 'text-indigo-600 dark:text-indigo-400'
              : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
          }`}
        >
          <Settings className="h-5 w-5 shrink-0" />
          <span className="max-w-full truncate text-[10px] font-medium leading-none">Réglages</span>
        </button>
      </div>
    </nav>
  );
});
