import React, { useMemo, useState } from 'react';
import { ArrowRight, Check, Copy, Moon, Sun } from 'lucide-react';
import { buildCompactProjectBrief } from '../domain/lowTokenPipeline';
import type { MemoryDatabase } from '../domain/types';
import { MonomoryMark } from './MonomoryMark';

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
    () => (featuredProject ? buildCompactProjectBrief(db, featuredProject, 500) : null),
    [db, featuredProject],
  );

  const localCmd = `npm install
npm run app   # Vraie app locale → http://localhost:3300 (.monority/memory.json)
npm run site  # Site vitrine + preview → http://localhost:3301`;
  const mcpConfig = `{
  "mcpServers": {
    "monomory": {
      "command": "npm",
      "args": ["run", "mcp"]
    }
  }
}`;

  const handleCopy = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1600);
    } catch {
      // Ignore clipboard restriction
    }
  };

  return (
    <div className="min-h-dvh bg-zinc-50 text-zinc-950 dark:bg-zinc-950 dark:text-zinc-50">
      {/* Minimal 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-zinc-50/90 backdrop-blur-md dark:border-zinc-800/80 dark:bg-zinc-950/90">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-8 px-4 sm:px-6">
          <a
            href="#top"
            className="inline-flex shrink-0 items-center gap-2.5 whitespace-nowrap font-display text-sm font-semibold tracking-tight text-zinc-950 dark:text-zinc-50"
          >
            <MonomoryMark className="h-6 w-6 shrink-0" />
            <span>monomory</span>
          </a>

          <nav
            className="hidden items-center gap-7 text-xs font-medium text-zinc-500 md:flex dark:text-zinc-400"
            aria-label="Navigation"
          >
            <a
              href="#tokens"
              className="shrink-0 whitespace-nowrap transition-colors hover:text-zinc-950 dark:hover:text-zinc-50"
            >
              Tokens
            </a>
            <a
              href="#mcp"
              className="shrink-0 whitespace-nowrap transition-colors hover:text-zinc-950 dark:hover:text-zinc-50"
            >
              MCP
            </a>
            <a
              href="#local"
              className="shrink-0 whitespace-nowrap transition-colors hover:text-zinc-950 dark:hover:text-zinc-50"
            >
              Local & Rust
            </a>
          </nav>

          <button
            type="button"
            onClick={() => onOpenPreview('project')}
            className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md bg-zinc-950 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
          >
            Ouvrir la preview
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      <main id="top" className="mx-auto max-w-5xl px-4 sm:px-6">
        {/* Hero — Straight to the point */}
        <section className="py-14 sm:py-20">
          <div className="flex items-center gap-3.5">
            <MonomoryMark className="h-11 w-11 shrink-0 sm:h-12 sm:w-12" />
            <h1 className="font-display text-[clamp(2.4rem,5vw,3.75rem)] font-semibold leading-none tracking-tight text-zinc-950 dark:text-zinc-50">
              monomory
            </h1>
          </div>

          <p className="mt-5 max-w-2xl text-lg leading-snug text-zinc-700 sm:text-xl dark:text-zinc-300">
            Mémoire projet locale pour vos IA. Décisions tracées, scan Markdown à 0 token, pont MCP minimal.
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => onOpenPreview('project')}
              className="inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-md bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-indigo-700"
            >
              Ouvrir la preview
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onOpenPreview('pipeline')}
              className="inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-md border border-zinc-300 bg-white px-4 py-2.5 text-sm font-medium text-zinc-900 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
            >
              Tester le MCP
            </button>
          </div>

          {/* Hard Metrics Strip */}
          <div className="mt-12 grid grid-cols-3 gap-4 border-y border-zinc-200 py-5 dark:border-zinc-800">
            <div>
              <div className="font-mono text-2xl font-semibold tabular-nums text-zinc-950 dark:text-zinc-50">
                0 tok
              </div>
              <div className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                Scan docs & ADR
              </div>
            </div>
            <div>
              <div className="font-mono text-2xl font-semibold tabular-nums text-zinc-950 dark:text-zinc-50">
                ~{liveBrief?.brief_tokens ?? 350} tok
              </div>
              <div className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                Brief MCP complet
              </div>
            </div>
            <div>
              <div className="font-mono text-2xl font-semibold tabular-nums text-zinc-950 dark:text-zinc-50">
                ~80 tok
              </div>
              <div className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                Push décision IA
              </div>
            </div>
          </div>

          {/* Live MCP Brief Output Specimen */}
          <div className="mt-8 rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-center justify-between gap-4 border-b border-zinc-200 px-4 py-2.5 font-mono text-xs dark:border-zinc-800">
              <span className="text-zinc-900 dark:text-zinc-100">
                mcp → get_project_brief
              </span>
              {liveBrief && (
                <span className="tabular-nums text-emerald-700 dark:text-emerald-400">
                  ~{liveBrief.brief_tokens} tok (−{liveBrief.reduction_percent} % vs docs bruts)
                </span>
              )}
            </div>
            <pre className="max-h-60 overflow-auto p-4 font-mono text-xs leading-relaxed text-zinc-700 whitespace-pre-wrap dark:text-zinc-300">
              {liveBrief?.brief_markdown ??
                '# Brief Projet\n- Décisions validées actives\n- Contraintes & questions ouvertes'}
            </pre>
          </div>
        </section>

        {/* Direct Token Benchmark Table */}
        <section id="tokens" className="border-t border-zinc-200 py-12 dark:border-zinc-800">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-lg font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
              Budget tokens
            </h2>
            <span className="text-xs text-zinc-500 dark:text-zinc-400">
              Validation humaine obligatoire · zéro écrasement silencieux
            </span>
          </div>

          <div className="mt-5 overflow-x-auto rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-200 text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                  <th className="px-4 py-3 font-medium">Action</th>
                  <th className="px-4 py-3 font-medium">Sans monomory</th>
                  <th className="px-4 py-3 font-medium text-indigo-700 dark:text-indigo-400">
                    Avec monomory
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                <tr>
                  <td className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">
                    Contexte début de session
                  </td>
                  <td className="px-4 py-3 font-mono tabular-nums text-zinc-500">15 000+ tok</td>
                  <td className="px-4 py-3 font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                    ~350 tok
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">
                    Extraction depuis docs / ADR
                  </td>
                  <td className="px-4 py-3 text-zinc-500">Re-parsing LLM</td>
                  <td className="px-4 py-3 font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                    0 tok (déterministe)
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">
                    Enregistrer une décision
                  </td>
                  <td className="px-4 py-3 text-zinc-500">Copier-coller manuel</td>
                  <td className="px-4 py-3 font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                    ~80 tok (MCP)
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* MCP + Local Launch & Rust Target — Side-by-side */}
        <section id="mcp" className="border-t border-zinc-200 py-12 dark:border-zinc-800">
          <div id="local" className="grid gap-6 lg:grid-cols-2">
            {/* Local Run + MCP Config */}
            <div className="space-y-4 rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                  Lancer en local (localhost:3300)
                </h2>
                <button
                  type="button"
                  onClick={() => void handleCopy('cmd', localCmd)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
                >
                  {copiedId === 'cmd' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  Copier
                </button>
              </div>
              <pre className="overflow-x-auto rounded-md bg-zinc-50 p-3 font-mono text-xs text-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
                {localCmd}
              </pre>

              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  MCP stdio (Claude Code / Cursor / Windsurf)
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopy('mcp', mcpConfig)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
                >
                  {copiedId === 'mcp' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  Copier
                </button>
              </div>
              <pre className="overflow-x-auto rounded-md bg-zinc-50 p-3 font-mono text-xs text-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
                {mcpConfig}
              </pre>
            </div>

            {/* 4 MCP Tools + Rust/Tauri Target */}
            <div className="flex flex-col justify-between rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="space-y-4">
                <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                  4 outils MCP · Cible native Rust / Tauri
                </h2>

                <ul className="space-y-2 font-mono text-xs text-zinc-700 dark:text-zinc-300">
                  <li>
                    <span className="font-semibold text-zinc-950 dark:text-zinc-50">list_projects</span> — IDs & compteurs
                  </li>
                  <li>
                    <span className="font-semibold text-zinc-950 dark:text-zinc-50">get_project_brief</span> — contexte compact plafonné
                  </li>
                  <li>
                    <span className="font-semibold text-zinc-950 dark:text-zinc-50">record_decision</span> — proposition idempotente
                  </li>
                  <li>
                    <span className="font-semibold text-zinc-950 dark:text-zinc-50">record_open_question</span> — point à trancher
                  </li>
                </ul>

                <div className="border-t border-zinc-100 pt-3.5 text-xs leading-relaxed text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
                  Même contrat prêt pour un binaire natif <strong className="text-zinc-900 dark:text-zinc-100">Tauri v2 + Rust</strong> :{' '}
                  <span className="font-mono">rusqlite (WAL)</span>,{' '}
                  <span className="font-mono">notify + sha2</span> (watcher 0 token),{' '}
                  <span className="font-mono">~15 Mo RAM</span>.
                </div>
              </div>

              <div className="mt-5 pt-2">
                <button
                  type="button"
                  onClick={() => onOpenPreview('project')}
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-md bg-zinc-950 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
                >
                  Ouvrir la preview interactive
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-zinc-200 py-7 dark:border-zinc-800">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 text-xs text-zinc-500 sm:px-6 dark:text-zinc-400">
          <div className="flex flex-wrap items-center gap-2">
            <MonomoryMark className="h-4 w-4 shrink-0" />
            <span className="font-display font-semibold text-zinc-900 dark:text-zinc-100">
              monomory
            </span>
            <span aria-hidden="true">·</span>
            <span>Local-first · Hors ligne · JSON v1</span>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <a
              href="https://monority.dev"
              target="_blank"
              rel="noopener noreferrer"
              className="transition-colors hover:text-zinc-950 hover:underline underline-offset-4 dark:hover:text-zinc-100"
            >
              monority.dev
            </a>
            <a
              href="https://design.monority.dev"
              target="_blank"
              rel="noopener noreferrer"
              className="transition-colors hover:text-zinc-950 hover:underline underline-offset-4 dark:hover:text-zinc-100"
            >
              design.monority.dev
            </a>
            <a
              href="https://companion.monority.dev"
              target="_blank"
              rel="noopener noreferrer"
              className="transition-colors hover:text-zinc-950 hover:underline underline-offset-4 dark:hover:text-zinc-100"
            >
              companion.monority.dev
            </a>
            <a
              href="https://github.com/monority"
              target="_blank"
              rel="noopener noreferrer"
              className="transition-colors hover:text-zinc-950 hover:underline underline-offset-4 dark:hover:text-zinc-100"
            >
              GitHub
            </a>
            <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">
              |
            </span>
            <button
              type="button"
              onClick={() => onToggleTheme(theme === 'light' ? 'dark' : 'light')}
              className="inline-flex min-h-[36px] items-center gap-1.5 text-xs text-zinc-600 transition-colors hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100"
            >
              {theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
              {theme === 'light' ? 'Sombre' : 'Clair'}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
