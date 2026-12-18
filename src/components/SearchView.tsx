import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookmarkCheck,
  BookOpen,
  FileText,
  HelpCircle,
  Loader2,
  Search,
  Sparkles,
} from 'lucide-react';
import { Button } from '@monority/ui/button';
import { Callout } from '@monority/ui/callout';
import { Card } from '@monority/ui/card';
import { Code } from '@monority/ui/code';
import { EmptyState } from '@monority/ui/empty-state';
import { Input } from '@monority/ui/input';
import { SegmentedControl } from '@monority/ui/segmented-control';
import { Select } from '@monority/ui/select';
import { Skeleton } from '@monority/ui/skeleton';
import { Text } from '@monority/ui/text';
import { Title } from '@monority/ui/title';
import { searchMemory } from '../domain/store';
import type { MemoryDatabase, SearchHit } from '../domain/types';
import type { SemanticSearchApiResponse, SemanticSearchHit } from '../services/aiClient';
import { requestSemanticSearch } from '../services/aiClient';
import type { ProjectTab } from './ResumeView';
import type { SourceInspectionTarget } from './StatusText';

const ENTITY_LABELS: Record<SearchHit['entity_type'], string> = {
  decision: 'Décision',
  knowledge_item: 'Connaissance',
  open_question: 'Question ouverte',
  document_version: 'Document',
  source_chunk: 'Source',
};

const ENTITY_ICONS: Record<SearchHit['entity_type'], React.ComponentType<{ className?: string }>> = {
  decision: BookmarkCheck,
  knowledge_item: BookOpen,
  open_question: HelpCircle,
  document_version: FileText,
  source_chunk: Sparkles,
};

type SearchMode = 'lexical' | 'semantic';

export function SearchView({
  db,
  aiEnabled,
  initialProjectId,
  onOpenProjectTab,
  onInspectSource,
}: {
  db: MemoryDatabase;
  aiEnabled: boolean;
  initialProjectId?: string | null;
  onOpenProjectTab: (projectId: string, tab: ProjectTab, focusEntityId?: string) => void;
  onInspectSource: (target: SourceInspectionTarget) => void;
}) {
  const [mode, setMode] = useState<SearchMode>('lexical');
  const [query, setQuery] = useState('');
  const [scopeProjectId, setScopeProjectId] = useState<string>(initialProjectId ?? 'all');

  const [semanticLoading, setSemanticLoading] = useState(false);
  const [semanticError, setSemanticError] = useState<string | null>(null);
  const [semanticResult, setSemanticResult] = useState<SemanticSearchApiResponse | null>(null);
  const [lastSemanticQuery, setLastSemanticQuery] = useState('');

  const lexicalHits = useMemo(() => {
    if (mode !== 'lexical' || query.trim().length < 2) return [];
    return searchMemory(db, query, scopeProjectId === 'all' ? null : scopeProjectId);
  }, [db, mode, query, scopeProjectId]);

  const handleRunSemanticSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = query.trim();
    if (clean.length < 2) return;
    if (!aiEnabled) {
      setSemanticError('L’assistance IA est désactivée dans les Paramètres. Utilisez la recherche lexicale locale.');
      return;
    }
    setSemanticLoading(true);
    setSemanticError(null);
    try {
      const res = await requestSemanticSearch(
        db,
        clean,
        scopeProjectId === 'all' ? null : scopeProjectId,
      );
      setSemanticResult(res);
      setLastSemanticQuery(clean);
    } catch (err) {
      setSemanticError(
        err instanceof Error ? err.message : 'Erreur lors de la recherche sémantique.',
      );
    } finally {
      setSemanticLoading(false);
    }
  };

  const handleOpenHit = (hit: SearchHit | SemanticSearchHit) => {
    if (hit.entity_type === 'source_chunk') {
      const chunk = db.source_chunks.find((c) => c.id === hit.entity_id);
      onInspectSource({
        sourceId: hit.parent_id,
        sourceChunkId: chunk?.id ?? null,
        quote: mode === 'lexical' ? (query.trim().split(/\s+/)[0] ?? null) : null,
      });
      return;
    }
    const targetProjectId = hit.project_ids[0];
    if (!targetProjectId) return;
    if (hit.entity_type === 'decision') {
      onOpenProjectTab(targetProjectId, 'decisions', hit.parent_id);
    } else if (hit.entity_type === 'knowledge_item') {
      onOpenProjectTab(targetProjectId, 'knowledge', hit.parent_id);
    } else if (hit.entity_type === 'open_question') {
      onOpenProjectTab(targetProjectId, 'questions', hit.parent_id);
    } else if (hit.entity_type === 'document_version') {
      onOpenProjectTab(targetProjectId, 'documents', hit.parent_id);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Title as="h1" size="lg">
            Recherche mémoire
          </Title>
          <Text as="p" size="sm" tone="muted" className="mt-1">
            Interrogez instantanément votre base locale par mots-clés ou lancez une recherche par sens pour retrouver une idée même formulée autrement.
          </Text>
        </div>

        <SegmentedControl
          size="sm"
          value={mode}
          onChange={(val) => {
            const next = val as SearchMode;
            setMode(next);
            if (next === 'semantic') setSemanticError(null);
          }}
          options={[
            { value: 'lexical', label: 'Lexicale locale' },
            {
              value: 'semantic',
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5" />
                  Sémantique (IA)
                </span>
              ),
            },
          ]}
        />
      </div>

      {/* Search Bar & Project Scope */}
      <form
        onSubmit={(e) => {
          if (mode === 'semantic') {
            void handleRunSemanticSearch(e);
          } else {
            e.preventDefault();
          }
        }}
        className="flex flex-col gap-3 sm:flex-row sm:items-start"
      >
        <div className="flex-1">
          <Input
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            iconLeading={<Search className="h-4 w-4" />}
            clearable
            onClear={() => setQuery('')}
            placeholder={
              mode === 'semantic'
                ? 'Posez une question ou décrivez un concept (ex. « comment éviter de perdre le contexte hors ligne ? »)…'
                : 'Rechercher par mot-clé (ex. SQLite, Velux, isolation, chiffrement…)'
            }
          />
        </div>
        <div className="sm:w-56">
          <Select
            aria-label="Portée de la recherche"
            value={scopeProjectId}
            onChange={(e) => setScopeProjectId(e.target.value)}
            options={[
              { value: 'all', label: 'Tout l’espace local' },
              ...db.projects
                .filter((p) => !p.deleted_at)
                .map((p) => ({ value: p.id, label: p.name })),
            ]}
          />
        </div>
        {mode === 'semantic' && (
          <Button
            type="submit"
            variant="primary"
            disabled={semanticLoading || query.trim().length < 2 || !aiEnabled}
            iconLeading={
              semanticLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )
            }
          >
            {semanticLoading ? 'Analyse…' : 'Rechercher par sens'}
          </Button>
        )}
      </form>

      {/* LEXICAL MODE RESULTS */}
      {mode === 'lexical' && (
        <>
          {query.trim().length < 2 ? (
            <Card padding="md">
              <Text size="sm" tone="muted">
                Saisissez au moins 2 caractères pour interroger localement (hors ligne) les décisions, connaissances, questions ouvertes, documents et sources.
              </Text>
            </Card>
          ) : lexicalHits.length === 0 ? (
            <EmptyState
              variant="card"
              title={`Aucun résultat exact pour « ${query} »`}
              description="Essayez un autre terme, élargissez la portée, ou basculez sur la recherche sémantique (IA) pour chercher par concept."
              action={
                aiEnabled ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="subtle"
                    tone="accent"
                    onClick={() => {
                      setMode('semantic');
                      void handleRunSemanticSearch();
                    }}
                    iconLeading={<Sparkles className="h-3.5 w-3.5" />}
                  >
                    Essayer en recherche sémantique
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="space-y-2">
              <div className="font-mono text-xs tabular-nums text-[var(--mr-text-secondary)]">
                {lexicalHits.length} résultat{lexicalHits.length > 1 ? 's' : ''} local{lexicalHits.length > 1 ? 'aux' : ''}
              </div>
              <Card padding="none">
                <ul className="divide-y divide-[var(--mr-border-subtle)]">
                  {lexicalHits.map((hit) => {
                    const Icon = ENTITY_ICONS[hit.entity_type];
                    const projectNames = hit.project_ids
                      .map((pid) => db.projects.find((p) => p.id === pid)?.name)
                      .filter(Boolean);
                    return (
                      <li key={`${hit.entity_type}-${hit.entity_id}`}>
                        <Button variant="ghost"
                          type="button"
                          onClick={() => handleOpenHit(hit)}
                          className="group flex w-full items-start justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-[var(--mr-bg-sunken)]"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--mr-text-secondary)]">
                              <span className="inline-flex items-center gap-1 font-medium text-[var(--mr-text-primary)]">
                                <Icon className="h-3.5 w-3.5" />
                                {ENTITY_LABELS[hit.entity_type]}
                              </span>
                              <span>·</span>
                              <span>{hit.status_label}</span>
                              {projectNames.length > 0 && (
                                <>
                                  <span>·</span>
                                  <span>{projectNames.join(', ')}</span>
                                </>
                              )}
                            </div>
                            <div className="mt-1 text-sm font-semibold text-[var(--mr-text-primary)] group-hover:text-[var(--mr-accent-text)]">
                              {hit.title}
                            </div>
                            <Text as="p" size="xs" tone="muted" className="mt-1 leading-relaxed">
                              {hit.snippet}
                            </Text>
                          </div>
                          <ArrowRight className="mt-2 h-4 w-4 shrink-0 text-[var(--mr-text-tertiary)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--mr-accent-text)]" />
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            </div>
          )}
        </>
      )}

      {/* SEMANTIC MODE RESULTS */}
      {mode === 'semantic' && (
        <div className="space-y-4">
          {!aiEnabled && (
            <Callout
              tone="warning"
              size="sm"
              icon={<AlertCircle className="h-4 w-4" />}
              description={
                <>
                  L’assistance IA est actuellement désactivée (mode 100 % hors ligne). Réactivez-la dans <strong>Paramètres</strong> pour utiliser la recherche sémantique.
                </>
              }
            />
          )}

          {semanticError && (
            <Callout
              tone="danger"
              size="sm"
              icon={<AlertCircle className="h-4 w-4" />}
              description={semanticError}
            />
          )}

          {semanticLoading ? (
            <Card padding="md" className="space-y-3">
              <div className="flex items-center gap-2 text-xs text-[var(--mr-text-secondary)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--mr-accent-text)]" />
                Calcul des vecteurs sémantiques sur vos décisions, connaissances, documents et sources…
              </div>
              <div className="space-y-2.5 pt-2">
                <Skeleton height={52} />
                <Skeleton height={52} />
                <Skeleton height={52} />
              </div>
            </Card>
          ) : !semanticResult ? (
            <Card padding="md">
              <Text size="sm" tone="muted">
                La recherche sémantique compare le sens de votre requête à toutes vos entités locales grâce au modèle <Code>gemini-embedding-2</Code>. Idéal pour retrouver une décision sans vous souvenir des mots exacts.
              </Text>
            </Card>
          ) : semanticResult.hits.length === 0 ? (
            <EmptyState
              variant="card"
              title={`Aucune correspondance sémantique forte pour « ${lastSemanticQuery} »`}
              description={`${semanticResult.indexed_count} élément(s) analysé(s). Reformulez votre question ou élargissez la portée à tout l’espace.`}
            />
          ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums text-[var(--mr-text-secondary)]">
                <span>
                  {semanticResult.hits.length} correspondance{semanticResult.hits.length > 1 ? 's' : ''} sur {semanticResult.indexed_count} éléments
                </span>
                <span>·</span>
                <span>{semanticResult.model}</span>
                <span>·</span>
                <span>{semanticResult.latency_ms} ms</span>
              </div>
              <Card padding="none">
                <ul className="divide-y divide-[var(--mr-border-subtle)]">
                  {semanticResult.hits.map((hit) => {
                    const Icon = ENTITY_ICONS[hit.entity_type];
                    const pct = Math.round(hit.similarity * 100);
                    const projectNames = hit.project_ids
                      .map((pid) => db.projects.find((p) => p.id === pid)?.name)
                      .filter(Boolean);
                    return (
                      <li key={`${hit.entity_type}-${hit.entity_id}`}>
                        <Button variant="ghost"
                          type="button"
                          onClick={() => handleOpenHit(hit)}
                          className="group flex w-full items-start justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-[var(--mr-bg-sunken)]"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--mr-text-secondary)]">
                              <span className="font-mono font-semibold tabular-nums text-[var(--mr-accent-text)]">
                                {pct} % proximité
                              </span>
                              <span>·</span>
                              <span className="inline-flex items-center gap-1 font-medium text-[var(--mr-text-primary)]">
                                <Icon className="h-3.5 w-3.5" />
                                {ENTITY_LABELS[hit.entity_type]}
                              </span>
                              <span>·</span>
                              <span>{hit.status_label}</span>
                              {projectNames.length > 0 && (
                                <>
                                  <span>·</span>
                                  <span>{projectNames.join(', ')}</span>
                                </>
                              )}
                            </div>
                            <div className="mt-1 text-sm font-semibold text-[var(--mr-text-primary)] group-hover:text-[var(--mr-accent-text)]">
                              {hit.title}
                            </div>
                            <Text as="p" size="xs" tone="muted" className="mt-1 leading-relaxed">
                              {hit.snippet}
                            </Text>
                          </div>
                          <ArrowRight className="mt-2 h-4 w-4 shrink-0 text-[var(--mr-text-tertiary)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--mr-accent-text)]" />
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
