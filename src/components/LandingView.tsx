import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Moon,
  Sun,
  Terminal,
} from 'lucide-react';
import { buildCompactProjectBrief } from '../domain/lowTokenPipeline';
import type { MemoryDatabase } from '../domain/types';

export function LandingView({
  db,
  theme,
  onToggleTheme,
  onOpenPreview,
}: {
  db: MemoryDatabase;
  theme: 'light' | 'dark';
  onToggleTheme: (next: 'light' | 'dark') => void;
  onOpenPreview: (targetSection?: 'project' | 'pipeline') => void;
}) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const featuredProject = useMemo(
    () => db.projects.find((p) => !p.deleted_at && p.status !== 'Archived') ?? db.projects[0] ?? null,
    [db.projects],
  );

  const liveBrief = useMemo(
    () => (featuredProject ? buildCompactProjectBrief(db, featuredProject, 550) : null),
    [db, featuredProject],
  );

  const localCommands = `npm install
npm run dev`;

  const mcpStdioCommand = `{
  "mcpServers": {
    "monority-memory": {
      "command": "npx",
      "args": ["tsx", "scripts/monority-mcp.ts"]
    }
  }
}`;

  const handleCopy = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  return (
    <div className="min-h-dvh bg-zinc-50 text-zinc-950 dark:bg-zinc-950 dark:text-zinc-50">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-zinc-50/90 backdrop-blur-md dark:border-zinc-800/80 dark:bg-zinc-950/90">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Single clean text wordmark */}
          <a
            href="#top"
            className="font-display text-sm font-semibold tracking-tight text-zinc-950 whitespace-nowrap shrink-0 dark:text-zinc-50"
          >
            memory.monority
          </a>

          {/* Zone 2: 4 concise single-line nav links */}
          <nav
            className="hidden items-center gap-7 text-xs font-medium text-zinc-600 md:flex dark:text-zinc-400"
            aria-label="Navigation de présentation"
          >
            <a
              href="#principe"
              className="whitespace-nowrap shrink-0 transition-colors hover:text-zinc-950 hover:underline underline-offset-4 dark:hover:text-zinc-50"
            >
              Principe
            </a>
            <a
              href="#pipeline"
              className="whitespace-nowrap shrink-0 transition-colors hover:text-zinc-950 hover:underline underline-offset-4 dark:hover:text-zinc-50"
            >
              Tokens & MCP
            </a>
            <a
              href="#architecture"
              className="whitespace-nowrap shrink-0 transition-colors hover:text-zinc-950 hover:underline underline-offset-4 dark:hover:text-zinc-50"
            >
              Local & Rust
            </a>
            <a
              href="#installation"
              className="whitespace-nowrap shrink-0 transition-colors hover:text-zinc-950 hover:underline underline-offset-4 dark:hover:text-zinc-50"
            >
              Lancer en local
            </a>
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="flex shrink-0 items-center">
            <button
              type="button"
              onClick={() => onOpenPreview('project')}
              className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-zinc-950 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
            >
              Ouvrir la preview
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        {/* Hero Section — Proposition + Live Specimen */}
        <section className="grid gap-10 py-14 sm:py-20 lg:grid-cols-12 lg:items-stretch lg:gap-12">
          <div className="flex flex-col justify-between lg:col-span-7">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                <span>Local-first</span>
                <span aria-hidden="true">·</span>
                <span>SQLite & MCP</span>
                <span aria-hidden="true">·</span>
                <span>0 token sur vos docs Markdown</span>
              </div>

              <h1 className="mt-5 font-display text-[clamp(2.15rem,4vw,3.4rem)] font-semibold leading-[1.08] tracking-tight text-zinc-950 dark:text-zinc-50">
                La mémoire structurée de vos projets, conçue pour vos IA locales.
              </h1>

              <p className="mt-5 max-w-2xl text-base leading-relaxed text-zinc-600 dark:text-zinc-400">
                Conservez vos décisions actées, leurs sources exactes et vos questions ouvertes dans un espace local souverain. Vos agents (Claude Code, Cursor, Windsurf) lisent un brief compact d’environ 350 tokens au lieu de relire tout le dépôt, et proposent de nouvelles décisions au fil de l’eau sans jamais rien écraser sans votre validation.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-5">
                <button
                  type="button"
                  onClick={() => onOpenPreview('project')}
                  className="inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-md bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-indigo-700"
                >
                  Essayer la preview interactive
                  <ArrowRight className="h-4 w-4" />
                </button>
                <a
                  href="#installation"
                  className="inline-flex min-h-[44px] items-center text-sm font-medium text-zinc-700 underline-offset-4 transition-colors hover:text-zinc-950 hover:underline dark:text-zinc-300 dark:hover:text-zinc-50"
                >
                  Tester en local sur votre machine
                </a>
              </div>
            </div>

            <div className="mt-10 grid grid-cols-3 gap-6 border-t border-zinc-200 pt-6 dark:border-zinc-800">
              <div>
                <div className="font-mono text-xl font-semibold tabular-nums text-zinc-950 dark:text-zinc-50">
                  0 tok
                </div>
                <div className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  Scan ADR & Markdown
                </div>
              </div>
              <div>
                <div className="font-mono text-xl font-semibold tabular-nums text-zinc-950 dark:text-zinc-50">
                  ~80 tok
                </div>
                <div className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  Push décision via MCP
                </div>
              </div>
              <div>
                <div className="font-mono text-xl font-semibold tabular-nums text-zinc-950 dark:text-zinc-50">
                  100 %
                </div>
                <div className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  Local & hors ligne
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Live Brief Specimen computed from workspace */}
          <div className="flex flex-col justify-between rounded-lg border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900 lg:col-span-5">
            <div>
              <div className="flex items-center justify-between gap-3 border-b border-zinc-100 pb-3.5 text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                <span className="font-mono font-medium text-zinc-900 dark:text-zinc-100">
                  get_project_brief
                </span>
                {liveBrief && (
                  <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    ~{liveBrief.brief_tokens} tok (−{liveBrief.reduction_percent} %)
                  </span>
                )}
              </div>

              <pre className="mt-4 max-h-72 overflow-auto font-mono text-[11.5px] leading-relaxed text-zinc-700 whitespace-pre-wrap dark:text-zinc-300">
                {liveBrief?.brief_markdown ??
                  '# Brief Projet\nObjectif : Mémoire structurée locale\n## Décisions validées\n- Stockage local => SQLite WAL\n- Capture docs => Parseur Markdown 0 token'}
              </pre>
            </div>

            <div className="mt-5 flex items-center justify-between gap-3 border-t border-zinc-100 pt-4 text-xs dark:border-zinc-800">
              <span className="text-zinc-500 dark:text-zinc-400">
                Sortie réelle du serveur MCP
              </span>
              <button
                type="button"
                onClick={() => onOpenPreview('pipeline')}
                className="inline-flex items-center gap-1 font-medium text-indigo-600 transition-colors hover:text-indigo-700 dark:text-indigo-400"
              >
                Tester le MCP
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </section>

        {/* Section 2: Mechanism / Core Capabilities (Asymmetric Editorial Numbered Grid) */}
        <section id="principe" className="border-t border-zinc-200 py-16 dark:border-zinc-800">
          <div className="max-w-2xl">
            <h2 className="font-display text-2xl font-semibold tracking-tight text-zinc-950 sm:text-3xl dark:text-zinc-50">
              Une mémoire projet qui respecte vos décisions et votre budget de tokens.
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              Quatre briques simples pour ne plus perdre le fil entre plusieurs sessions IA, dépôts Git et semaines de pause.
            </p>
          </div>

          <div className="mt-10 grid gap-5 md:grid-cols-12">
            <article className="rounded-lg border border-zinc-200 bg-white p-6 md:col-span-7 dark:border-zinc-800 dark:bg-zinc-900">
              <h3 className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50">
                01. Extraction Markdown déterministe à 0 token
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Scannez un fichier ou tout un dossier <code className="font-mono text-xs">docs/</code>. Les ADR standard, blocs balisés et questions <code className="font-mono text-xs">- [?]</code> sont extraits localement et dédupliqués par empreinte sans jamais appeler de modèle IA.
              </p>
            </article>

            <article className="rounded-lg border border-zinc-200 bg-white p-6 md:col-span-5 dark:border-zinc-800 dark:bg-zinc-900">
              <h3 className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50">
                02. Quatre outils MCP minimalistes
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Un schéma ultra-court (<code className="font-mono text-xs">list_projects</code>, <code className="font-mono text-xs">get_project_brief</code>, <code className="font-mono text-xs">record_decision</code>, <code className="font-mono text-xs">record_open_question</code>) pour limiter le coût fixe dans vos agents.
              </p>
            </article>

            <article className="rounded-lg border border-zinc-200 bg-white p-6 md:col-span-5 dark:border-zinc-800 dark:bg-zinc-900">
              <h3 className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50">
                03. Validation humaine obligatoire
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Chaque décision poussée par un agent arrive en statut <strong>Proposée</strong>. Rien n’entre dans la mémoire établie ni ne remplace un choix existant sans votre clic.
              </p>
            </article>

            <article className="rounded-lg border border-zinc-200 bg-white p-6 md:col-span-7 dark:border-zinc-800 dark:bg-zinc-900">
              <h3 className="font-display text-base font-semibold text-zinc-950 dark:text-zinc-50">
                04. Historique immuable & reprise en deux minutes
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Chaque décision validée conserve ses révisions, ses liens de remplacement et ses extraits sources vérifiés. Figez des snapshots datés et exportez tout votre espace en JSON ouvert ou Markdown.
              </p>
            </article>
          </div>
        </section>

        {/* Section 3: Token Economics Comparison */}
        <section id="pipeline" className="border-t border-zinc-200 py-16 dark:border-zinc-800">
          <div className="grid gap-8 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <h2 className="font-display text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                Pensé pour réduire votre facture de contexte.
              </h2>
              <p className="mt-2.5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Au lieu de réinjecter vos anciens chats ou des dizaines de fichiers Markdown à chaque nouvelle conversation, l’agent ne charge que l’état établi du projet.
              </p>
            </div>

            <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white lg:col-span-7 dark:border-zinc-800 dark:bg-zinc-900">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                    <th className="px-4 py-3 font-medium">Étape du workflow</th>
                    <th className="px-4 py-3 font-medium">Approche classique</th>
                    <th className="px-4 py-3 font-medium text-indigo-700 dark:text-indigo-400">
                      Monority MCP + Local
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  <tr>
                    <td className="px-4 py-3.5 font-medium text-zinc-900 dark:text-zinc-100">
                      Reprise de contexte en début de session
                    </td>
                    <td className="px-4 py-3.5 font-mono tabular-nums text-zinc-500">
                      10 000–25 000 tok
                    </td>
                    <td className="px-4 py-3.5 font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                      ~350–600 tok
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3.5 font-medium text-zinc-900 dark:text-zinc-100">
                      Synchronisation des ADR / docs Markdown
                    </td>
                    <td className="px-4 py-3.5 text-zinc-500">
                      Re-lecture LLM coûteuse
                    </td>
                    <td className="px-4 py-3.5 font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                      0 token (déterministe)
                    </td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3.5 font-medium text-zinc-900 dark:text-zinc-100">
                      Enregistrement d’une décision actée
                    </td>
                    <td className="px-4 py-3.5 text-zinc-500">
                      Analyse post-transcript
                    </td>
                    <td className="px-4 py-3.5 font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                      ~80 tok (push direct)
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Section 4: Local Launch & Rust / Tauri Target */}
        <section id="architecture" className="border-t border-zinc-200 py-16 dark:border-zinc-800">
          <div className="grid gap-8 lg:grid-cols-12">
            <div id="installation" className="space-y-4 lg:col-span-7">
              <h2 className="font-display text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
                Lancer en local sur votre machine
              </h2>
              <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                Cette page héberge la preview web complète. Pour l’utiliser en 100 % local avec vos agents IA (sans base distante ni compte), lancez le dépôt localement puis déclarez le serveur MCP stdio :
              </p>

              <div className="rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
                <div className="flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                  <span className="inline-flex items-center gap-1.5 font-medium text-zinc-800 dark:text-zinc-200">
                    <Terminal className="h-3.5 w-3.5" />
                    1. Démarrer l’interface et le pont local (port 3000)
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopy('local', localCommands)}
                    className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
                  >
                    {copiedId === 'local' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    Copier
                  </button>
                </div>
                <pre className="mt-2.5 overflow-x-auto rounded-md bg-zinc-50 p-3 font-mono text-xs text-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
                  {localCommands}
                </pre>
              </div>

              <div className="rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
                <div className="flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                  <span className="font-medium text-zinc-800 dark:text-zinc-200">
                    2. Brancher Claude Code, Cursor ou Windsurf (MCP stdio)
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopy('mcp', mcpStdioCommand)}
                    className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
                  >
                    {copiedId === 'mcp' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    Copier
                  </button>
                </div>
                <pre className="mt-2.5 overflow-x-auto rounded-md bg-zinc-50 p-3 font-mono text-xs text-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
                  {mcpStdioCommand}
                </pre>
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-lg border border-zinc-200 bg-white p-6 lg:col-span-5 dark:border-zinc-800 dark:bg-zinc-900">
              <div>
                <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  Architecture desktop cible
                </div>
                <h3 className="mt-1.5 font-display text-lg font-semibold text-zinc-950 dark:text-zinc-50">
                  Prêt pour Tauri v2 & Rust
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                  L’interface React, le format d’export ouvert JSON v1, le parseur Markdown 0 token et le contrat des 4 outils MCP sont conçus pour s’empaqueter directement dans un binaire natif Rust/Tauri :
                </p>
                <ul className="mt-4 space-y-2 text-xs text-zinc-700 dark:text-zinc-300">
                  <li>
                    <strong className="font-mono text-zinc-950 dark:text-zinc-100">rusqlite (WAL)</strong> — Base SQLite locale unique, lecture/écriture concurrente.
                  </li>
                  <li>
                    <strong className="font-mono text-zinc-950 dark:text-zinc-100">notify + sha2</strong> — Surveillance temps réel de vos dossiers Markdown à 0 token.
                  </li>
                  <li>
                    <strong className="font-mono text-zinc-950 dark:text-zinc-100">monority-mcp</strong> — Binaire stdio natif (&lt; 30 ms au démarrage, ~15 Mo RAM).
                  </li>
                </ul>
              </div>

              <div className="mt-6 border-t border-zinc-100 pt-5 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => onOpenPreview('project')}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md bg-zinc-950 px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
                >
                  Explorer la preview complète maintenant
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-zinc-200 py-8 dark:border-zinc-800">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 text-xs text-zinc-500 sm:px-6 lg:px-8 dark:text-zinc-400">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-display font-semibold text-zinc-900 dark:text-zinc-100">
              Monority Project Memory
            </span>
            <span aria-hidden="true">·</span>
            <span>Local-first · PWA hors ligne · Format ouvert v1</span>
          </div>

          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => onToggleTheme(theme === 'light' ? 'dark' : 'light')}
              className="inline-flex min-h-[36px] items-center gap-1.5 text-xs text-zinc-600 transition-colors hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
            >
              {theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
              {theme === 'light' ? 'Mode sombre' : 'Mode clair'}
            </button>
            <button
              type="button"
              onClick={() => onOpenPreview('project')}
              className="font-medium text-zinc-900 underline-offset-4 hover:underline dark:text-zinc-100"
            >
              Ouvrir la preview
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
