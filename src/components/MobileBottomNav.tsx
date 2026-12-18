import React from 'react';
import { Folder, Inbox, Search, Settings, Sparkles } from 'lucide-react';
import { Button } from '@monority/ui/button';
import { Text } from '@monority/ui/text';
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
      className="fixed right-0 bottom-0 left-0 z-30 backdrop-blur-md lg:hidden pb-safe bg-[var(--mr-bg-surface)] text-[var(--mr-text-primary)] border-t border-[var(--mr-border-subtle)]"
    >
      <div className={`grid h-14 items-center ${showProposalsNav ? 'grid-cols-5' : 'grid-cols-4'}`}>
        <Button
          type="button"
          variant={section === 'project' ? 'secondary' : 'ghost'}
          tone={section === 'project' ? 'accent' : 'neutral'}
          size="sm"
          onClick={() => {
            if (section === 'project') {
              onOpenMobileMenu();
            } else {
              onSelectSection('project');
            }
          }}
          className="h-full flex-col gap-0.5 rounded-none px-1"
        >
          <Folder className="h-4 w-4 shrink-0" />
          <span className="max-w-full truncate text-[10px] leading-none">Projets</span>
        </Button>

        <Button
          type="button"
          variant={section === 'inbox' ? 'secondary' : 'ghost'}
          tone={section === 'inbox' ? 'accent' : 'neutral'}
          size="sm"
          onClick={() => onSelectSection('inbox')}
          className="relative h-full flex-col gap-0.5 rounded-none px-1"
        >
          <span className="relative">
            <Inbox className="h-4 w-4 shrink-0" />
            {inboxCount > 0 && (
              <Text
                as="span"
                size="xs"
                tone="warning"
                className="absolute -top-1.5 -right-2.5 font-mono text-[10px] tabular-nums"
              >
                {inboxCount}
              </Text>
            )}
          </span>
          <span className="max-w-full truncate text-[10px] leading-none">Réception</span>
        </Button>

        {showProposalsNav && (
          <Button
            type="button"
            variant={section === 'proposals' ? 'secondary' : 'ghost'}
            tone={section === 'proposals' ? 'accent' : 'neutral'}
            size="sm"
            onClick={() => onSelectSection('proposals')}
            className="relative h-full flex-col gap-0.5 rounded-none px-1"
          >
            <span className="relative">
              <Sparkles className="h-4 w-4 shrink-0" />
              {pendingProposalsCount > 0 && (
                <Text
                  as="span"
                  size="xs"
                  tone="warning"
                  className="absolute -top-1.5 -right-2.5 font-mono text-[10px] tabular-nums"
                >
                  {pendingProposalsCount}
                </Text>
              )}
            </span>
            <span className="max-w-full truncate text-[10px] leading-none">IA</span>
          </Button>
        )}

        <Button
          type="button"
          variant={section === 'search' ? 'secondary' : 'ghost'}
          tone={section === 'search' ? 'accent' : 'neutral'}
          size="sm"
          onClick={() => onSelectSection('search')}
          className="h-full flex-col gap-0.5 rounded-none px-1"
        >
          <Search className="h-4 w-4 shrink-0" />
          <span className="max-w-full truncate text-[10px] leading-none">Recherche</span>
        </Button>

        <Button
          type="button"
          variant={section === 'settings' ? 'secondary' : 'ghost'}
          tone={section === 'settings' ? 'accent' : 'neutral'}
          size="sm"
          onClick={() => onSelectSection('settings')}
          className="h-full flex-col gap-0.5 rounded-none px-1"
        >
          <Settings className="h-4 w-4 shrink-0" />
          <span className="max-w-full truncate text-[10px] leading-none">Réglages</span>
        </Button>
      </div>
    </nav>
  );
});
