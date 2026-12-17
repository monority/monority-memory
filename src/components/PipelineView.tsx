import React, { useMemo, useState } from 'react';
import {
  Check,
  Container,
  Copy,
  FileCode2,
  FileText,
  FolderOpen,
  Play,
  Plug,
  RefreshCw,
  Sparkles,
  Terminal,
  Upload,
} from 'lucide-react';
import {
  buildAgentSnippets,
  buildCompactProjectBrief,
  computeStableFingerprint,
  estimateTokens,
  isDecisionAlreadyInProject,
  isQuestionAlreadyInProject,
  parseMultipleMarkdownDocuments,
  SAMPLE_MARKDOWN_ADR,
} from '../domain/lowTokenPipeline';
import { cmdCreateDecision, cmdCreateOpenQuestion } from '../domain/store';
import type { MemoryDatabase } from '../domain/types';
import { DockerMcpConfigSection } from './DockerMcpConfigSection';

type PipelineTab = 'brief' | 'markdown' | 'mcp' | 'config';

export function PipelineView({
  db,
  initialProjectId,
  onDbChange,
  onOpenProjectDecisions,
  onNotify,
}: {
  db: MemoryDatabase;
  initialProjectId: string | null;
  onDbChange: (next: MemoryDatabase) => void;
  onOpenProjectDecisions: (projectId: string) => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}) {
  const activeProjects = useMemo(
    () => db.projects.filter((p) => !p.deleted_at && p.status !== 'Archived'),
    [db.projects],
  );

  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    initialProjectId ?? activeProjects[0]?.id ?? '',
  );
  const [activeTab, setActiveTab] = useState<PipelineTab>('brief');
  const [configEnv, setConfigEnv] = useState<'local' | 'docker'>('docker');
  const [tokenBudget, setTokenBudget] = useState<number>(600);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Zero-token Markdown scanner state
  const [markdownFiles, setMarkdownFiles] = useState<Array<{ name: string; content: string }>>([]);
  const [pastedMarkdown, setPastedMarkdown] = useState<string>('');
  const [importStatus, setImportStatus] = useState<'Proposed' | 'Validated'>('Proposed');

  // Live MCP Tester state
  const [mcpTool, setMcpTool] = useState<'list_projects' | 'get_project_brief' | 'record_decision'>(
    'get_project_brief',
  );
  const [mcpQuestion, setMcpQuestion] = useState('Quel transport MCP privilégier en local ?');
  const [mcpChoice, setMcpChoice] = useState('Transport stdio en local via binaire dédié');
  const [mcpReasoning, setMcpReasoning] = useState(
    'Zéro latence réseau, aucun port exposé et compatibilité native avec Claude Code et Cursor.',
  );
  const [mcpLoading, setMcpLoading] = useState(false);
  const [mcpLastCall, setMcpLastCall] = useState<{
    requestJson: string;
    responseJson: string;
    requestTokens: number;
    responseTokens: number;
    mutated: boolean;
  } | null>(null);

  const selectedProject = useMemo(
    () =>
      activeProjects.find((p) => p.id === selectedProjectId) ?? activeProjects[0] ?? null,
    [activeProjects, selectedProjectId],
  );

  const brief = useMemo(() => {
    if (!selectedProject) return null;
    return buildCompactProjectBrief(db, selectedProject, tokenBudget);
  }, [db, selectedProject, tokenBudget]);

  const snippets = useMemo(() => buildAgentSnippets(selectedProject), [selectedProject]);

  const effectiveDocs = useMemo(() => {
    const list = [...markdownFiles];
    if (pastedMarkdown.trim()) {
      list.push({ name: 'extrait-colle.md', content: pastedMarkdown });
    }
    return list;
  }, [markdownFiles, pastedMarkdown]);

  const parsedMd = useMemo(
    () => parseMultipleMarkdownDocuments(effectiveDocs),
    [effectiveDocs],
  );

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1800);
      onNotify('Copié dans le presse-papiers.');
    } catch {
      onNotify('Impossible d’accéder au presse-papiers.', 'error');
    }
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const loaded: Array<{ name: string; content: string }> = [];
    for (let i = 0; i < fileList.length; i++) {
      const file = fileList[i];
      if (!/\.(md|markdown|txt)$/i.test(file.name)) continue;
      if (file.size > 512_000) continue;
      const content = await file.text();
      const displayName =
        (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
      loaded.push({ name: displayName, content });
    }
    if (loaded.length === 0) {
      onNotify('Aucun fichier Markdown (.md / .txt) valide détecté.', 'error');
    } else {
      setMarkdownFiles(loaded);
      onNotify(`${loaded.length} fichier(s) Markdown analysé(s) localement (0 token IA).`);
    }
    e.target.value = '';
  };

  const handleImportParsedMarkdown = () => {
    if (!selectedProject) {
      onNotify('Sélectionnez un projet cible avant d’importer.', 'error');
      return;
    }
    let nextDb = db;
    let addedDecisions = 0;
    let skippedDecisions = 0;
    let addedQuestions = 0;
    let skippedQuestions = 0;

    for (const d of parsedMd.decisions) {
      if (isDecisionAlreadyInProject(nextDb.decisions, selectedProject.id, d)) {
        skippedDecisions++;
        continue;
      }
      const res = cmdCreateDecision(nextDb, {
        project_id: selectedProject.id,
        question: d.question,
        choice: d.choice,
        context: d.context || `Extrait localement de ${d.source_file}`,
        reasoning: d.reasoning,
        alternatives: d.alternatives,
        consequences: d.consequences,
        status: importStatus,
      });
      if (res.ok) {
        nextDb = res.data.db;
        addedDecisions++;
      }
    }

    for (const q of parsedMd.open_questions) {
      if (isQuestionAlreadyInProject(nextDb.open_questions, selectedProject.id, q)) {
        skippedQuestions++;
        continue;
      }
      const res = cmdCreateOpenQuestion(nextDb, {
        project_id: selectedProject.id,
        question: q.question,
        context: q.context,
      });
      if (res.ok) {
        nextDb = res.data.db;
        addedQuestions++;
      }
    }

    if (addedDecisions === 0 && addedQuestions === 0) {
      onNotify(
        `Tout était déjà présent dans « ${selectedProject.name} » (${skippedDecisions + skippedQuestions} doublon(s) ignoré(s)).`,
      );
      return;
    }

    onDbChange(nextDb);
    onNotify(
      `Import 0 token terminé : ${addedDecisions} décision(s) et ${addedQuestions} question(s) ajoutée(s)${
        skippedDecisions + skippedQuestions > 0
          ? ` (${skippedDecisions + skippedQuestions} déjà existante(s))`
          : ''
      }.`,
    );
  };

  const runStaticPreviewMcpFallback = (
    rpcId: number,
    args: Record<string, unknown>,
  ): { responseData: Record<string, unknown>; nextDb?: MemoryDatabase } => {
    if (mcpTool === 'list_projects') {
      const items = activeProjects.map((p) => ({
        id: p.id,
        name: p.name,
        phase: p.phase ?? '',
        decisions: db.decisions.filter(
          (d) => d.project_id === p.id && !d.deleted_at && d.status === 'Validated',
        ).length,
        open_questions: db.open_questions.filter(
          (q) => q.project_id === p.id && !q.deleted_at && q.status === 'Open',
        ).length,
      }));
      const compactText =
        items.length === 0
          ? 'Aucun projet actif.'
          : items
              .map(
                (i) =>
                  `- ${i.name} (id: ${i.id}) | phase: ${i.phase || 'N/A'} | ${i.decisions} déc. validées, ${i.open_questions} quest.`,
              )
              .join('\n');
      return {
        responseData: {
          jsonrpc: '2.0',
          id: rpcId,
          result: {
            content: [{ type: 'text', text: compactText }],
            _meta: {
              estimated_tokens: estimateTokens(compactText),
              project_count: items.length,
              preview_mode: 'browser-sandbox',
            },
          },
        },
      };
    }

    if (mcpTool === 'get_project_brief') {
      if (!selectedProject) {
        return {
          responseData: {
            jsonrpc: '2.0',
            id: rpcId,
            result: {
              isError: true,
              content: [{ type: 'text', text: 'Aucun projet sélectionné.' }],
            },
          },
        };
      }
      const computed = buildCompactProjectBrief(db, selectedProject, tokenBudget);
      return {
        responseData: {
          jsonrpc: '2.0',
          id: rpcId,
          result: {
            content: [{ type: 'text', text: computed.brief_markdown }],
            _meta: {
              project_id: computed.project_id,
              brief_tokens: computed.brief_tokens,
              raw_corpus_tokens: computed.raw_corpus_tokens,
              tokens_saved: computed.tokens_saved,
              reduction_percent: computed.reduction_percent,
              preview_mode: 'browser-sandbox',
            },
          },
        },
      };
    }

    if (!selectedProject) {
      return {
        responseData: {
          jsonrpc: '2.0',
          id: rpcId,
          result: {
            isError: true,
            content: [{ type: 'text', text: 'Aucun projet sélectionné.' }],
          },
        },
      };
    }
    const q = String(args.question ?? '').trim();
    const c = String(args.choice ?? '').trim();
    const r = String(args.reasoning ?? '').trim();
    const fp = computeStableFingerprint(`decision|${q}|${c}`);
    const existing = db.decisions.find(
      (d) =>
        d.project_id === selectedProject.id &&
        !d.deleted_at &&
        computeStableFingerprint(`decision|${d.question}|${d.choice}`) === fp,
    );
    if (existing) {
      const msg = `Déjà enregistrée (${existing.status}, id: ${existing.id}) — aucun doublon créé.`;
      return {
        responseData: {
          jsonrpc: '2.0',
          id: rpcId,
          result: {
            content: [{ type: 'text', text: msg }],
            _meta: { deduplicated: true, decision_id: existing.id, preview_mode: 'browser-sandbox' },
          },
        },
      };
    }
    const res = cmdCreateDecision(db, {
      project_id: selectedProject.id,
      question: q,
      choice: c,
      reasoning: r,
      status: 'Proposed',
      actor: 'mcp:agent',
    });
    if (!res.ok) {
      return {
        responseData: {
          jsonrpc: '2.0',
          id: rpcId,
          result: { isError: true, content: [{ type: 'text', text: res.error.message }] },
        },
      };
    }
    const msg = `OK: décision proposée enregistrée dans "${selectedProject.name}" (id: ${res.data.decision.id}, en attente de validation humaine).`;
    return {
      nextDb: res.data.db,
      responseData: {
        jsonrpc: '2.0',
        id: rpcId,
        result: {
          content: [{ type: 'text', text: msg }],
          _meta: {
            decision_id: res.data.decision.id,
            status: res.data.decision.status,
            estimated_tokens: estimateTokens(msg),
            preview_mode: 'browser-sandbox',
          },
        },
      },
    };
  };

  const handleRunLiveMcpTest = async () => {
    setMcpLoading(true);
    try {
      const args: Record<string, unknown> =
        mcpTool === 'list_projects'
          ? {}
          : mcpTool === 'get_project_brief'
            ? { project_id: selectedProject?.id ?? '', max_tokens: tokenBudget }
            : {
                project_id: selectedProject?.id ?? '',
                question: mcpQuestion,
                choice: mcpChoice,
                reasoning: mcpReasoning,
              };

      const rpcId = Date.now();
      const rpcRequest = {
        jsonrpc: '2.0',
        id: rpcId,
        method: 'tools/call',
        params: {
          name: mcpTool,
          arguments: args,
        },
      };
      const requestJson = JSON.stringify(rpcRequest, null, 2);

      // 1. Sync current browser memory to the local server store when an Express backend is running
      let useStaticFallback = false;
      try {
        const syncRes = await fetch('/api/local/state', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ state: db }),
        });
        if (syncRes.status === 404 || syncRes.status === 405) {
          useStaticFallback = true;
        } else if (!syncRes.ok) {
          throw new Error('Impossible de synchroniser l’état local avec le pont MCP.');
        }
      } catch (err) {
        if (err instanceof TypeError) {
          useStaticFallback = true;
        } else {
          throw err;
        }
      }

      let responseData: {
        result?: { isError?: boolean; content?: Array<{ text?: string }> };
      };
      let mutated = false;

      if (useStaticFallback) {
        const fallback = runStaticPreviewMcpFallback(rpcId, args);
        responseData = fallback.responseData as typeof responseData;
        if (fallback.nextDb) {
          onDbChange(fallback.nextDb);
          mutated = true;
        }
      } else {
        const res = await fetch('/api/mcp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: requestJson,
        });
        if (res.status === 404 || res.status === 405) {
          const fallback = runStaticPreviewMcpFallback(rpcId, args);
          responseData = fallback.responseData as typeof responseData;
          if (fallback.nextDb) {
            onDbChange(fallback.nextDb);
            mutated = true;
          }
        } else {
          responseData = (await res.json()) as typeof responseData;
          if (mcpTool === 'record_decision' && !responseData?.result?.isError) {
            const pullRes = await fetch('/api/local/state');
            if (pullRes.ok) {
              const pulled = (await pullRes.json()) as { state?: MemoryDatabase };
              if (pulled.state) {
                onDbChange(pulled.state);
                mutated = true;
              }
            }
          }
        }
      }

      const responseJson = JSON.stringify(responseData, null, 2);
      const contentText = responseData?.result?.content?.[0]?.text ?? responseJson;

      setMcpLastCall({
        requestJson,
        responseJson,
        requestTokens: estimateTokens(JSON.stringify(args)),
        responseTokens: estimateTokens(String(contentText)),
        mutated,
      });

      if (mutated) {
        onNotify('Décision poussée par MCP et ajoutée en attente de validation.');
      }
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Erreur lors du test MCP.',
        'error',
      );
    } finally {
      setMcpLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-zinc-950 dark:text-zinc-50">
            Pipeline IA faible tokens & MCP
          </h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Alimentez vos projets à 0 token depuis vos docs Markdown, et branchez vos agents (Claude Code, Cursor) via MCP sans surconsommer de contexte.
          </p>
        </div>

        {activeProjects.length > 0 && (
          <div className="w-full sm:w-auto">
            <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              Projet cible
            </label>
            <select
              value={selectedProject?.id ?? ''}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-zinc-900 sm:w-64 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            >
              {activeProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Sub-navigation Segmented Control */}
      <div className="no-scrollbar flex max-w-full items-center gap-1 overflow-x-auto rounded-md border border-zinc-200 bg-white p-1 dark:border-zinc-800 dark:bg-zinc-900">
        {(
          [
            ['brief', 'Brief compact (Tokens)'],
            ['markdown', 'Scan Markdown (0 token)'],
            ['mcp', 'Testeur MCP en direct'],
            ['config', 'Config IA & Rust/Tauri'],
          ] as Array<[PipelineTab, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveTab(key)}
            className={`shrink-0 whitespace-nowrap rounded-sm px-3 py-1.5 text-xs font-medium transition-colors ${
              activeTab === key
                ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950'
                : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: Compact Brief & Token Budget */}
      {activeTab === 'brief' && (
        <section className="space-y-5 rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          {!brief ? (
            <p className="text-sm text-zinc-500">
              Créez un projet actif pour générer un brief compact.
            </p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-4 border-b border-zinc-100 pb-4 sm:grid-cols-4 dark:border-zinc-800">
                <div>
                  <div className="font-mono text-xl font-semibold tabular-nums text-indigo-600 dark:text-indigo-400">
                    ~{brief.brief_tokens}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    Tokens du brief MCP
                  </div>
                </div>
                <div>
                  <div className="font-mono text-xl font-semibold tabular-nums text-zinc-950 dark:text-zinc-50">
                    ~{brief.raw_corpus_tokens}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    Tokens docs & sources bruts
                  </div>
                </div>
                <div>
                  <div className="font-mono text-xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                    −{brief.reduction_percent} %
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    Réduction de contexte
                  </div>
                </div>
                <div>
                  <div className="font-mono text-xl font-semibold tabular-nums text-zinc-950 dark:text-zinc-50">
                    {brief.included_counts.decisions}/{brief.included_counts.knowledge}/{brief.included_counts.open_questions}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    Déc. / Faits / Questions
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                    Plafond budget tokens :
                  </label>
                  <input
                    type="range"
                    min={200}
                    max={1200}
                    step={50}
                    value={tokenBudget}
                    onChange={(e) => setTokenBudget(Number(e.target.value))}
                    className="w-36 accent-indigo-600"
                  />
                  <span className="font-mono text-xs font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                    {tokenBudget} tok
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => void handleCopy('brief', brief.brief_markdown)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700"
                >
                  {copiedKey === 'brief' ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  Copier le brief pour une IA
                </button>
              </div>

              <pre className="overflow-x-auto rounded-md border border-zinc-200 bg-zinc-50 p-4 font-mono text-xs leading-relaxed text-zinc-800 whitespace-pre-wrap dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
                {brief.brief_markdown}
              </pre>
            </>
          )}
        </section>
      )}

      {/* TAB 2: Zero-Token Markdown Pull Scanner */}
      {activeTab === 'markdown' && (
        <section className="space-y-5 rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                Extraction déterministe depuis vos docs Markdown (0 token IA)
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                Reconnaît automatiquement les fichiers ADR, les blocs <code className="font-mono">&lt;!-- monority:decision --&gt;</code>, les lignes <code className="font-mono">Décision : Question → Choix</code> et les questions <code className="font-mono">- [?]</code> avec déduplication par empreinte.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPastedMarkdown(SAMPLE_MARKDOWN_ADR)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
            >
              <FileText className="h-3.5 w-3.5" />
              Charger un exemple ADR
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-zinc-300 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100">
              <Upload className="h-3.5 w-3.5" />
              Choisir des fichiers .md
              <input
                type="file"
                multiple
                accept=".md,.markdown,.txt"
                onChange={(e) => void handleFilesSelected(e)}
                className="hidden"
              />
            </label>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-zinc-300 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100">
              <FolderOpen className="h-3.5 w-3.5" />
              Scanner un dossier docs/
              <input
                type="file"
                multiple
                {...({ webkitdirectory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
                onChange={(e) => void handleFilesSelected(e)}
                className="hidden"
              />
            </label>

            {markdownFiles.length > 0 && (
              <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                {markdownFiles.length} fichier(s) chargé(s)
              </span>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Ou collez directement un extrait Markdown / ADR :
            </label>
            <textarea
              rows={6}
              value={pastedMarkdown}
              onChange={(e) => setPastedMarkdown(e.target.value)}
              placeholder="Collez un ADR Markdown ou un bloc <!-- monority:decision -->..."
              className="mt-1 w-full rounded-md border border-zinc-300 bg-zinc-50 p-3 font-mono text-xs text-zinc-900 focus:border-indigo-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </div>

          {/* Parsed Preview */}
          {(parsedMd.decisions.length > 0 || parsedMd.open_questions.length > 0) && (
            <div className="space-y-4 border-t border-zinc-200 pt-4 dark:border-zinc-800">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Détecté sans IA :{' '}
                  <strong className="font-mono tabular-nums">{parsedMd.decisions.length}</strong>{' '}
                  décision(s) ·{' '}
                  <strong className="font-mono tabular-nums">
                    {parsedMd.open_questions.length}
                  </strong>{' '}
                  question(s) ·{' '}
                  <span className="font-mono text-emerald-700 dark:text-emerald-400">
                    0 token consommé
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={importStatus}
                    onChange={(e) =>
                      setImportStatus(e.target.value as 'Proposed' | 'Validated')
                    }
                    className="rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                  >
                    <option value="Proposed">Importer en Proposée (recommandé)</option>
                    <option value="Validated">Importer directement Validée</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleImportParsedMarkdown}
                    className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Importer dans le projet
                  </button>
                </div>
              </div>

              <ul className="divide-y divide-zinc-100 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
                {parsedMd.decisions.map((d) => {
                  const alreadyExists = selectedProject
                    ? isDecisionAlreadyInProject(db.decisions, selectedProject.id, d)
                    : false;
                  return (
                    <li key={d.fingerprint} className="px-4 py-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-zinc-500 dark:text-zinc-400">
                        <span className="font-mono">
                          Décision · {d.format.toUpperCase()} · {d.source_file}
                        </span>
                        <span
                          className={
                            alreadyExists
                              ? 'font-medium text-zinc-400'
                              : 'font-medium text-emerald-700 dark:text-emerald-400'
                          }
                        >
                          {alreadyExists ? 'Déjà enregistrée (ignorée)' : 'Nouvelle'}
                        </span>
                      </div>
                      <div className="mt-1 text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                        {d.question}
                      </div>
                      <div className="mt-0.5 text-zinc-700 dark:text-zinc-300">
                        <strong>Choix :</strong> {d.choice}
                      </div>
                      {d.reasoning && (
                        <div className="mt-0.5 text-zinc-500 dark:text-zinc-400">
                          {d.reasoning}
                        </div>
                      )}
                    </li>
                  );
                })}
                {parsedMd.open_questions.map((q) => {
                  const alreadyExists = selectedProject
                    ? isQuestionAlreadyInProject(db.open_questions, selectedProject.id, q)
                    : false;
                  return (
                    <li key={q.fingerprint} className="px-4 py-3 text-xs">
                      <div className="flex items-center justify-between gap-2 text-zinc-500 dark:text-zinc-400">
                        <span className="font-mono">Question ouverte · {q.source_file}</span>
                        <span>{alreadyExists ? 'Déjà ouverte' : 'Nouvelle'}</span>
                      </div>
                      <div className="mt-1 text-sm font-medium text-zinc-900 dark:text-zinc-100">
                        {q.question}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* TAB 3: Live MCP JSON-RPC 2.0 Tester */}
      {activeTab === 'mcp' && (
        <section className="space-y-5 rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <div>
            <div className="flex items-center gap-2">
              <Plug className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                Simulateur d’agent IA (protocole MCP JSON-RPC 2.0 réel)
              </h2>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
              Testez les appels exacts qu’un agent (Claude Code, Cursor, Windsurf) envoie à Monority. Toute décision poussée par un agent arrive automatiquement au statut <strong>Proposée</strong> pour validation humaine en 1 clic.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Outil MCP à exécuter
              </label>
              <select
                value={mcpTool}
                onChange={(e) =>
                  setMcpTool(
                    e.target.value as 'list_projects' | 'get_project_brief' | 'record_decision',
                  )
                }
                className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-950"
              >
                <option value="get_project_brief">get_project_brief (~350 tok)</option>
                <option value="list_projects">list_projects (~50 tok)</option>
                <option value="record_decision">record_decision (~80 tok)</option>
              </select>
            </div>

            <div className="flex items-end sm:col-span-2">
              <button
                type="button"
                disabled={mcpLoading}
                onClick={() => void handleRunLiveMcpTest()}
                className="inline-flex items-center gap-2 rounded-md bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {mcpLoading ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                Exécuter l’appel MCP
              </button>
            </div>
          </div>

          {mcpTool === 'record_decision' && (
            <div className="grid gap-3 rounded-md border border-zinc-200 bg-zinc-50 p-4 sm:grid-cols-2 dark:border-zinc-800 dark:bg-zinc-950">
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Question tranchée
                </label>
                <input
                  type="text"
                  value={mcpQuestion}
                  onChange={(e) => setMcpQuestion(e.target.value)}
                  className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Choix retenu
                </label>
                <input
                  type="text"
                  value={mcpChoice}
                  onChange={(e) => setMcpChoice(e.target.value)}
                  className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                  Raisonnement court
                </label>
                <input
                  type="text"
                  value={mcpReasoning}
                  onChange={(e) => setMcpReasoning(e.target.value)}
                  className="mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                />
              </div>
            </div>
          )}

          {mcpLastCall && (
            <div className="space-y-3 border-t border-zinc-200 pt-4 dark:border-zinc-800">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-600 dark:text-zinc-400">
                <span>
                  Coût mesuré :{' '}
                  <strong className="font-mono tabular-nums text-zinc-950 dark:text-zinc-50">
                    ~{mcpLastCall.requestTokens} tok
                  </strong>{' '}
                  en entrée ·{' '}
                  <strong className="font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
                    ~{mcpLastCall.responseTokens} tok
                  </strong>{' '}
                  en sortie
                </span>
                {mcpLastCall.mutated && selectedProject && (
                  <button
                    type="button"
                    onClick={() => onOpenProjectDecisions(selectedProject.id)}
                    className="font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                  >
                    Voir la proposition dans Décisions →
                  </button>
                )}
              </div>

              <div className="grid gap-3 lg:grid-cols-2">
                <div>
                  <div className="mb-1 text-[11px] font-medium text-zinc-500">
                    Requête JSON-RPC envoyée
                  </div>
                  <pre className="max-h-64 overflow-auto rounded-md border border-zinc-200 bg-zinc-50 p-3 font-mono text-[11px] text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
                    {mcpLastCall.requestJson}
                  </pre>
                </div>
                <div>
                  <div className="mb-1 text-[11px] font-medium text-zinc-500">
                    Réponse compacte du serveur MCP
                  </div>
                  <pre className="max-h-64 overflow-auto rounded-md border border-zinc-200 bg-zinc-50 p-3 font-mono text-[11px] text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
                    {mcpLastCall.responseJson}
                  </pre>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* TAB 4: Ready-to-paste Configs (Local Native + Docker Bridge) */}
      {activeTab === 'config' && (
        <div className="space-y-5">
          {/* Environment Mode Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900">
            <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Environnement de vos CLI / agents IA :
            </span>
            <div className="inline-flex rounded-md border border-zinc-200 bg-zinc-50 p-0.5 dark:border-zinc-800 dark:bg-zinc-950">
              <button
                type="button"
                onClick={() => setConfigEnv('docker')}
                className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                  configEnv === 'docker'
                    ? 'bg-white text-zinc-950 shadow-2xs dark:bg-zinc-800 dark:text-zinc-50'
                    : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                }`}
              >
                <Container className="h-3.5 w-3.5" />
                Conteneur Docker (Option A)
              </button>
              <button
                type="button"
                onClick={() => setConfigEnv('local')}
                className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                  configEnv === 'local'
                    ? 'bg-white text-zinc-950 shadow-2xs dark:bg-zinc-800 dark:text-zinc-50'
                    : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                }`}
              >
                <Terminal className="h-3.5 w-3.5" />
                Poste local natif
              </button>
            </div>
          </div>

          {configEnv === 'docker' ? (
            <DockerMcpConfigSection
              project={selectedProject}
              copiedKey={copiedKey}
              onCopy={(key, text) => void handleCopy(key, text)}
            />
          ) : (
            /* MCP JSON Config (Native Local) */
            <section className="rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Terminal className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                  <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                    1. Configuration serveur MCP local (Claude Code / Cursor / Windsurf)
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopy('mcpJson', snippets.mcpJson)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
                >
                  {copiedKey === 'mcpJson' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  Copier
                </button>
              </div>
              <pre className="mt-3 overflow-x-auto rounded-md border border-zinc-200 bg-zinc-50 p-3.5 font-mono text-xs text-zinc-800 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
                {snippets.mcpJson}
              </pre>
            </section>
          )}

          {/* CLAUDE.md / .cursorrules */}
          <section className="rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                  2. Règle ultra-courte pour CLAUDE.md ou .cursorrules (~95 tokens)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => void handleCopy('claudeMd', snippets.claudeMd)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
              >
                {copiedKey === 'claudeMd' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                Copier
              </button>
            </div>
            <pre className="mt-3 overflow-x-auto rounded-md border border-zinc-200 bg-zinc-50 p-3.5 font-mono text-xs leading-relaxed text-zinc-800 whitespace-pre-wrap dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
              {snippets.claudeMd}
            </pre>
          </section>

          {/* Zero-token Markdown Block Convention */}
          <section className="rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <FileCode2 className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                  3. Syntaxe Markdown 0 token (pour vos fichiers docs/ ou ADR)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => void handleCopy('mdTpl', snippets.markdownTemplate)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-700 dark:text-indigo-400"
              >
                {copiedKey === 'mdTpl' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                Copier
              </button>
            </div>
            <pre className="mt-3 overflow-x-auto rounded-md border border-zinc-200 bg-zinc-50 p-3.5 font-mono text-xs leading-relaxed text-zinc-800 whitespace-pre-wrap dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200">
              {snippets.markdownTemplate}
            </pre>
          </section>

          {/* Rust / Tauri Target Architecture Note */}
          <section className="rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
            <h2 className="font-display text-sm font-semibold text-zinc-950 dark:text-zinc-50">
              4. Empaquetage natif cible : Tauri v2 + moteur Rust
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
              Cette interface React et ces 4 outils MCP sont déjà alignés sur le contrat cible Rust/Tauri : un binaire natif (~15 Mo RAM) combinant <strong>rusqlite</strong> (SQLite WAL local), <strong>notify</strong> (file watcher temps réel sur vos dépôts à 0 token), et un serveur <strong>MCP stdio</strong> compilé nativement (&lt; 30 ms au démarrage). Le plan d’architecture détaillé est enregistré dans la documentation du projet.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
