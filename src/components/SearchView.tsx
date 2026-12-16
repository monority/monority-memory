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
          <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            Recherche mémoire
          </h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Interrogez instantanément votre base locale par mots-clés ou lancez une recherche par sens (embeddings) pour retrouver une idée même formulée autrement.
          </p>
        </div>

        {/* Mode Switcher (Interactive segmented tabs) */}
        <div
          className="inline-flex shrink-0 items-center rounded-lg border border-zinc-200 bg-zinc-100 p-1 dark:border-zinc-800 dark:bg-zinc-900"
          role="tablist"
          aria-label="Mode de recherche"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'lexical'}
            onClick={() => setMode('lexical')}
            className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'lexical'
                ? 'bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            Lexicale locale
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'semantic'}
            onClick={() => {
              setMode('semantic');
              setSemanticError(null);
            }}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'semantic'
                ? 'bg-white text-indigo-700 shadow-xs dark:bg-zinc-800 dark:text-indigo-300'
                : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Sémantique (IA)
          </button>
        </div>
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
        className="flex flex-col gap-3 sm:flex-row"
      >
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              mode === 'semantic'
                ? 'Posez une question ou décrivez un concept (ex. « comment éviter de perdre le contexte hors ligne ? »)…'
                : 'Rechercher par mot-clé (ex. SQLite, Velux, isolation, chiffrement…)'
            }
            className="w-full rounded-lg border border-zinc-300 bg-white py-2.5 pr-4 pl-10 text-sm text-zinc-950 focus:border-indigo-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-50"
          />
        </div>
        <select
          value={scopeProjectId}
          onChange={(e) => setScopeProjectId(e.target.value)}
          className="rounded-lg border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-900 focus:border-indigo-500 focus:outline-none sm:w-56 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
        >
          <option value="all">Tout l’espace local</option>
          {db.projects
            .filter((p) => !p.deleted_at)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
        </select>
        {mode === 'semantic' && (
          <button
            type="submit"
            disabled={semanticLoading || query.trim().length < 2 || !aiEnabled}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-indigo-600 px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-indigo-700 disabled:opacity-50"
          >
            {semanticLoading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            {semanticLoading ? 'Analyse…' : 'Rechercher par sens'}
          </button>
        )}
      </form>

      {/* LEXICAL MODE RESULTS */}
      {mode === 'lexical' && (
        <>
          {query.trim().length < 2 ? (
            <div className="rounded-lg border border-zinc-200 bg-white p-6 text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
              Saisissez au moins 2 caractères pour interroger localement (hors ligne) les décisions, connaissances, questions ouvertes, documents et sources.
            </div>
          ) : lexicalHits.length === 0 ? (
            <div className="rounded-lg border border-zinc-200 bg-white p-8 text-center dark:border-zinc-800 dark:bg-zinc-900">
              <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                Aucun résultat exact pour « {query} »
              </p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Essayez un autre terme, élargissez la portée, ou basculez sur la recherche sémantique (IA) pour chercher par concept.
              </p>
              {aiEnabled && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('semantic');
                    void handleRunSemanticSearch();
                  }}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50/70 px-3.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100/70 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Essayer en recherche sémantique
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              <div className="font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                {lexicalHits.length} résultat{lexicalHits.length > 1 ? 's' : ''} local{lexicalHits.length > 1 ? 'aux' : ''}
              </div>
              <ul className="divide-y divide-zinc-200 rounded-lg border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
                {lexicalHits.map((hit) => {
                  const Icon = ENTITY_ICONS[hit.entity_type];
                  const projectNames = hit.project_ids
                    .map((pid) => db.projects.find((p) => p.id === pid)?.name)
                    .filter(Boolean);
                  return (
                    <li key={`${hit.entity_type}-${hit.entity_id}`}>
                      <button
                        type="button"
                        onClick={() => handleOpenHit(hit)}
                        className="group flex w-full items-start justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                            <span className="inline-flex items-center gap-1 font-medium text-zinc-700 dark:text-zinc-300">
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
                          <div className="mt-1 text-sm font-semibold text-zinc-950 group-hover:text-indigo-700 dark:text-zinc-50 dark:group-hover:text-indigo-300">
                            {hit.title}
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                            {hit.snippet}
                          </p>
                        </div>
                        <ArrowRight className="mt-2 h-4 w-4 shrink-0 text-zinc-400 transition-transform group-hover:translate-x-0.5 group-hover:text-indigo-600 dark:group-hover:text-indigo-400" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </>
      )}

      {/* SEMANTIC MODE RESULTS */}
      {mode === 'semantic' && (
        <div className="space-y-4">
          {!aiEnabled && (
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/50 px-4 py-3 text-xs text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/20 dark:text-amber-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                L’assistance IA est actuellement désactivée (mode 100 % hors ligne). Réactivez-la dans <strong>Paramètres</strong> pour utiliser la recherche sémantique par embeddings.
              </span>
            </div>
          )}

          {semanticError && (
            <div className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50/60 px-4 py-3 text-xs text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/30 dark:text-rose-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{semanticError}</span>
            </div>
          )}

          {semanticLoading ? (
            <div className="space-y-3 rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
                Calcul des vecteurs sémantiques sur vos décisions, connaissances, documents et sources…
              </div>
              <div className="space-y-2.5 pt-2">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-14 animate-pulse rounded-md bg-zinc-100 dark:bg-zinc-800/70" />
                ))}
              </div>
            </div>
          ) : !semanticResult ? (
            <div className="rounded-lg border border-zinc-200 bg-white p-6 text-sm text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
              La recherche sémantique compare le sens de votre requête à toutes vos entités locales grâce au modèle d’embeddings <span className="font-mono text-xs text-zinc-800 dark:text-zinc-200">gemini-embedding-2</span>. Idéal pour retrouver une décision sans vous souvenir des mots exacts.
            </div>
          ) : semanticResult.hits.length === 0 ? (
            <div className="rounded-lg border border-zinc-200 bg-white p-8 text-center dark:border-zinc-800 dark:bg-zinc-900">
              <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                Aucune correspondance sémantique forte pour « {lastSemanticQuery} »
              </p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                {semanticResult.indexed_count} élément(s) analysé(s). Reformulez votre question ou élargissez la portée à tout l’espace.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                <span>
                  {semanticResult.hits.length} correspondance{semanticResult.hits.length > 1 ? 's' : ''} sur {semanticResult.indexed_count} éléments
                </span>
                <span>·</span>
                <span>{semanticResult.model}</span>
                <span>·</span>
                <span>{semanticResult.latency_ms} ms</span>
              </div>
              <ul className="divide-y divide-zinc-200 rounded-lg border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
                {semanticResult.hits.map((hit) => {
                  const Icon = ENTITY_ICONS[hit.entity_type];
                  const pct = Math.round(hit.similarity * 100);
                  const projectNames = hit.project_ids
                    .map((pid) => db.projects.find((p) => p.id === pid)?.name)
                    .filter(Boolean);
                  return (
                    <li key={`${hit.entity_type}-${hit.entity_id}`}>
                      <button
                        type="button"
                        onClick={() => handleOpenHit(hit)}
                        className="group flex w-full items-start justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                            <span className="font-mono font-semibold tabular-nums text-indigo-700 dark:text-indigo-300">
                              {pct} % proximité
                            </span>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1 font-medium text-zinc-700 dark:text-zinc-300">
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
                          <div className="mt-1 text-sm font-semibold text-zinc-950 group-hover:text-indigo-700 dark:text-zinc-50 dark:group-hover:text-indigo-300">
                            {hit.title}
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                            {hit.snippet}
                          </p>
                        </div>
                        <ArrowRight className="mt-2 h-4 w-4 shrink-0 text-zinc-400 transition-transform group-hover:translate-x-0.5 group-hover:text-indigo-600 dark:group-hover:text-indigo-400" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
