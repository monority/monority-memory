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
import { Button } from '@monority/ui/button';
import { IconButton } from '@monority/ui/icon-button';
import { Kbd } from '@monority/ui/kbd';
import { Stack } from '@monority/ui/stack';
import { Text } from '@monority/ui/text';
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
      <div className="flex h-full flex-col bg-[var(--mr-bg-surface)] text-[var(--mr-text-primary)]">
        {/* Brand Header */}
        <div className="flex h-13 items-center justify-between px-4 border-b border-[var(--mr-border-subtle)]">
          {runtimeMode === 'local-app' ? (
            <Stack direction="horizontal" align="center" gap="sm">
              <MonomoryMark size={24} tokenThemed />
              <div className="leading-none">
                <Text.Strong size="sm" as="div">
                  monomory
                </Text.Strong>
                <Text size="xs" tone="muted" as="div">
                  Application locale
                </Text>
              </div>
            </Stack>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                onCloseMobile();
                onReturnToLanding();
              }}
              title="Retour à la page de présentation"
              className="h-auto px-1 py-1 text-left"
            >
              <Stack direction="horizontal" align="center" gap="sm">
                <MonomoryMark size={24} tokenThemed />
                <div className="leading-none">
                  <Text.Strong size="sm" as="div">
                    monomory
                  </Text.Strong>
                  <Text size="xs" tone="muted" as="div">
                    Retour au site
                  </Text>
                </div>
              </Stack>
            </Button>
          )}
          <IconButton
            label="Fermer le menu"
            size="sm"
            tone="neutral"
            onClick={onCloseMobile}
            className="lg:hidden"
          >
            <X className="h-4 w-4" />
          </IconButton>
        </div>

        {/* Workspace Navigation */}
        <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Navigation principale">
          <Stack gap="xs">
            <Button
              type="button"
              fullWidth
              size="sm"
              variant={section === 'inbox' ? 'subtle' : 'ghost'}
              tone={section === 'inbox' ? 'accent' : 'neutral'}
              onClick={() => {
                onSelectSection('inbox');
                onCloseMobile();
              }}
              iconLeading={<Inbox className="h-4 w-4 shrink-0" />}
              className="justify-between"
            >
              <span className="flex-1 text-left">Boîte de réception</span>
              {inboxCount > 0 && (
                <Text as="span" size="xs" tone="warning" className="font-mono tabular-nums">
                  {inboxCount}
                </Text>
              )}
            </Button>

            {showProposalsNav && (
              <Button
                type="button"
                fullWidth
                size="sm"
                variant={section === 'proposals' ? 'subtle' : 'ghost'}
                tone={section === 'proposals' ? 'accent' : 'neutral'}
                onClick={() => {
                  onSelectSection('proposals');
                  onCloseMobile();
                }}
                iconLeading={<Sparkles className="h-4 w-4 shrink-0" />}
                className="justify-between"
              >
                <span className="flex-1 text-left">Propositions IA</span>
                {pendingProposalsCount > 0 && (
                  <Text as="span" size="xs" tone="warning" className="font-mono tabular-nums">
                    {pendingProposalsCount}
                  </Text>
                )}
              </Button>
            )}

            <Button
              type="button"
              fullWidth
              size="sm"
              variant={section === 'search' ? 'subtle' : 'ghost'}
              tone={section === 'search' ? 'accent' : 'neutral'}
              onClick={() => {
                onSelectSection('search');
                onCloseMobile();
              }}
              iconLeading={<Search className="h-4 w-4 shrink-0" />}
              className="justify-between"
            >
              <span className="flex-1 text-left">Recherche</span>
              <Kbd size="sm">/</Kbd>
            </Button>

            <Button
              type="button"
              fullWidth
              size="sm"
              variant={section === 'pipeline' ? 'subtle' : 'ghost'}
              tone={section === 'pipeline' ? 'accent' : 'neutral'}
              onClick={() => {
                onSelectSection('pipeline');
                onCloseMobile();
              }}
              iconLeading={<Plug className="h-4 w-4 shrink-0" />}
              className="justify-start"
            >
              Pipeline MCP
            </Button>

            <Button
              type="button"
              fullWidth
              size="sm"
              variant={section === 'settings' ? 'subtle' : 'ghost'}
              tone={section === 'settings' ? 'accent' : 'neutral'}
              onClick={() => {
                onSelectSection('settings');
                onCloseMobile();
              }}
              iconLeading={<Settings className="h-4 w-4 shrink-0" />}
              className="justify-start"
            >
              Paramètres
            </Button>
          </Stack>

          {/* Projects List */}
          <div className="mt-6">
            <Stack direction="horizontal" align="center" justify="between" className="px-2">
              <Text size="xs" tone="muted" as="span">
                Projets
              </Text>
              <IconButton
                label="Nouveau projet"
                size="sm"
                tone="neutral"
                onClick={() => {
                  onCloseMobile();
                  onOpenNewProject();
                }}
              >
                <Plus className="h-4 w-4" />
              </IconButton>
            </Stack>

            <Stack gap="xs" className="mt-2">
              {activeProjects.length === 0 ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  fullWidth
                  iconLeading={<Plus className="h-3.5 w-3.5" />}
                  onClick={() => {
                    onCloseMobile();
                    onOpenNewProject();
                  }}
                >
                  Créer votre premier projet
                </Button>
              ) : (
                activeProjects.map((proj) => {
                  const selected = section === 'project' && currentProjectId === proj.id;
                  return (
                    <Button
                      key={proj.id}
                      type="button"
                      fullWidth
                      size="sm"
                      variant={selected ? 'subtle' : 'ghost'}
                      tone={selected ? 'accent' : 'neutral'}
                      onClick={() => onOpenProject(proj.id)}
                      iconLeading={<Folder className="h-4 w-4 shrink-0" />}
                      className="justify-start"
                    >
                      <span className="truncate">{proj.name}</span>
                    </Button>
                  );
                })
              )}
            </Stack>

            {archivedProjects.length > 0 && (
              <div className="mt-4">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  fullWidth
                  onClick={onToggleArchived}
                  iconLeading={<Archive className="h-3.5 w-3.5" />}
                  className="justify-between"
                >
                  <span className="flex-1 text-left">Archivés ({archivedProjects.length})</span>
                  <span>{showArchivedProjects ? '−' : '+'}</span>
                </Button>
                {showArchivedProjects && (
                  <Stack gap="xs" className="mt-1">
                    {archivedProjects.map((proj) => {
                      const selected = section === 'project' && currentProjectId === proj.id;
                      return (
                        <Button
                          key={proj.id}
                          type="button"
                          fullWidth
                          size="sm"
                          variant={selected ? 'muted' : 'ghost'}
                          onClick={() => onOpenProject(proj.id)}
                          iconLeading={<Archive className="h-3.5 w-3.5 shrink-0" />}
                          className="justify-start"
                        >
                          <span className="truncate">{proj.name}</span>
                        </Button>
                      );
                    })}
                  </Stack>
                )}
              </div>
            )}
          </div>
        </nav>

        {/* Footer link to Sync / Storage */}
        <div className="px-3 py-2 border-t border-[var(--mr-border-subtle)]">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            fullWidth
            onClick={() => {
              onSelectSection('settings');
              onCloseMobile();
            }}
            className="justify-start text-left"
          >
            <Text size="xs" tone="muted" as="span" className="truncate">
              {!isOnline
                ? 'Hors ligne · Mémoire locale active'
                : cloudUserEmail
                  ? `Cloud · ${cloudUserEmail}`
                  : runtimeMode === 'local-app'
                    ? 'Disque local · Temps réel MCP (SSE)'
                    : 'Aperçu navigateur · 100 % local'}
            </Text>
          </Button>
        </div>
      </div>
    );
  },
);

AppSidebar.displayName = 'AppSidebar';
