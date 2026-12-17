import React, { useMemo, useRef, useState } from 'react';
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
import { Button } from '@monority/ui/button';
import { Card } from '@monority/ui/card';
import { Code } from '@monority/ui/code';
import { Divider } from '@monority/ui/divider';
import { Input } from '@monority/ui/input';
import { PreCode } from '@monority/ui/pre-code';
import { SegmentedControl } from '@monority/ui/segmented-control';
import { Select } from '@monority/ui/select';
import { Slider } from '@monority/ui/slider';
import { Text } from '@monority/ui/text';
import { Textarea } from '@monority/ui/textarea';
import { Title } from '@monority/ui/title';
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
import { AiAutoConnectPanel } from './AiAutoConnectPanel';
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
  const [configEnv, setConfigEnv] = useState<'local' | 'docker'>('local');
  const [tokenBudget, setTokenBudget] = useState<number>(600);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const mdFilesInputRef = useRef<HTMLInputElement | null>(null);
  const mdDirInputRef = useRef<HTMLInputElement | null>(null);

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
    const msg = `OK : décision proposée enregistrée dans « ${selectedProject.name} » (id : ${res.data.decision.id}, en attente de validation humaine).`;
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
          <Title as="h1" size="lg">
            Pipeline IA sobre & MCP
          </Title>
          <Text as="p" size="sm" tone="muted" className="mt-1">
            Alimentez vos projets à 0 token depuis vos documents Markdown, et branchez vos agents (Claude Code, Cursor) via MCP sans surconsommer de contexte.
          </Text>
        </div>

        {activeProjects.length > 0 && (
          <div className="w-full sm:w-64">
            <Select
              label="Projet cible"
              size="sm"
              value={selectedProject?.id ?? ''}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              options={activeProjects.map((p) => ({ value: p.id, label: p.name }))}
            />
          </div>
        )}
      </div>

      {/* Sub-navigation Segmented Control */}
      <div className="no-scrollbar max-w-full overflow-x-auto">
        <SegmentedControl
          size="sm"
          value={activeTab}
          onChange={(v) => setActiveTab(v as PipelineTab)}
          options={[
            { value: 'brief', label: 'Brief compact (Tokens)' },
            { value: 'markdown', label: 'Scan Markdown (0 token)' },
            { value: 'mcp', label: 'Testeur MCP en direct' },
            { value: 'config', label: 'Configuration IA & Rust/Tauri' },
          ]}
        />
      </div>

      {/* TAB 1: Compact Brief & Token Budget */}
      {activeTab === 'brief' && (
        <Card padding="md" className="space-y-5">
          {!brief ? (
            <Text size="sm" tone="muted">
              Créez un projet actif pour générer un brief compact.
            </Text>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-4 pb-4 sm:grid-cols-4 border-b border-[var(--mr-border-subtle)]">
                <div>
                  <div className="font-mono text-xl font-semibold tabular-nums text-[var(--mr-accent-text)]">
                    ~{brief.brief_tokens}
                  </div>
                  <Text size="xs" tone="muted">Tokens du brief MCP</Text>
                </div>
                <div>
                  <div className="font-mono text-xl font-semibold tabular-nums text-[var(--mr-text-primary)]">
                    ~{brief.raw_corpus_tokens}
                  </div>
                  <Text size="xs" tone="muted">Tokens documents & sources bruts</Text>
                </div>
                <div>
                  <div className="font-mono text-xl font-semibold tabular-nums text-[var(--mr-success-text)]">
                    −{brief.reduction_percent} %
                  </div>
                  <Text size="xs" tone="muted">Réduction de contexte</Text>
                </div>
                <div>
                  <div className="font-mono text-xl font-semibold tabular-nums text-[var(--mr-text-primary)]">
                    {brief.included_counts.decisions}/{brief.included_counts.knowledge}/{brief.included_counts.open_questions}
                  </div>
                  <Text size="xs" tone="muted">Déc. / Faits / Questions</Text>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <Text size="xs" tone="muted">
                    Plafond budget tokens :
                  </Text>
                  <Slider
                    id="token-budget-range"
                    aria-label="Plafond budget tokens"
                    size="sm"
                    tone="accent"
                    min={200}
                    max={1200}
                    step={50}
                    value={tokenBudget}
                    onChange={(e) => setTokenBudget(Number(e.target.value))}
                    className="w-36"
                  />
                  <Text size="xs" className="font-mono font-semibold tabular-nums">
                    {tokenBudget} tok
                  </Text>
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  onClick={() => void handleCopy('brief', brief.brief_markdown)}
                  iconLeading={
                    copiedKey === 'brief' ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )
                  }
                >
                  Copier le brief pour une IA
                </Button>
              </div>

              <PreCode size="sm" language="markdown" wrap>
                {brief.brief_markdown}
              </PreCode>
            </>
          )}
        </Card>
      )}

      {/* TAB 2: Zero-Token Markdown Pull Scanner */}
      {activeTab === 'markdown' && (
        <Card padding="md" className="space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <Title as="h2" size="sm">
                Extraction déterministe depuis vos documents Markdown (0 token IA)
              </Title>
              <Text as="p" size="xs" tone="muted" className="mt-1 leading-relaxed">
                Reconnaît automatiquement les fichiers ADR, les blocs <Code>&lt;!-- monority:decision --&gt;</Code>, les lignes <Code>Décision : Question → Choix</Code> et les questions <Code>- [?]</Code> avec déduplication par empreinte.
              </Text>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setPastedMarkdown(SAMPLE_MARKDOWN_ADR)}
              iconLeading={<FileText className="h-3.5 w-3.5" />}
            >
              Charger un exemple ADR
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={mdFilesInputRef}
              type="file"
              multiple
              accept=".md,.markdown,.txt"
              onChange={(e) => void handleFilesSelected(e)}
              className="hidden"
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => mdFilesInputRef.current?.click()}
              iconLeading={<Upload className="h-3.5 w-3.5" />}
            >
              Choisir des fichiers .md
            </Button>

            <input
              ref={mdDirInputRef}
              type="file"
              multiple
              {...({ webkitdirectory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
              onChange={(e) => void handleFilesSelected(e)}
              className="hidden"
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => mdDirInputRef.current?.click()}
              iconLeading={<FolderOpen className="h-3.5 w-3.5" />}
            >
              Scanner un dossier docs/
            </Button>

            {markdownFiles.length > 0 && (
              <span className="font-mono text-xs text-[var(--mr-text-secondary)]">
                {markdownFiles.length} fichier(s) chargé(s)
              </span>
            )}
          </div>

          <Textarea
            label="Ou collez directement un extrait Markdown / ADR :"
            size="sm"
            rows={6}
            value={pastedMarkdown}
            onChange={(e) => setPastedMarkdown(e.target.value)}
            placeholder="Collez un ADR Markdown ou un bloc <!-- monority:decision -->…"
            className="font-mono text-xs"
          />

          {/* Parsed Preview */}
          {(parsedMd.decisions.length > 0 || parsedMd.open_questions.length > 0) && (
            <div className="space-y-4 pt-4 border-t border-[var(--mr-border-subtle)]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs font-medium text-[var(--mr-text-primary)]">
                  Détecté sans IA :{' '}
                  <strong className="font-mono tabular-nums">{parsedMd.decisions.length}</strong>{' '}
                  décision(s) ·{' '}
                  <strong className="font-mono tabular-nums">
                    {parsedMd.open_questions.length}
                  </strong>{' '}
                  question(s) ·{' '}
                  <span className="font-mono text-[var(--mr-success-text)]">
                    0 token consommé
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="w-60">
                    <Select
                      aria-label="Statut d’importation"
                      size="sm"
                      value={importStatus}
                      onChange={(e) =>
                        setImportStatus(e.target.value as 'Proposed' | 'Validated')
                      }
                      options={[
                        { value: 'Proposed', label: 'Importer en Proposée (recommandé)' },
                        { value: 'Validated', label: 'Importer directement Validée' },
                      ]}
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    onClick={handleImportParsedMarkdown}
                    iconLeading={<Check className="h-3.5 w-3.5" />}
                  >
                    Importer dans le projet
                  </Button>
                </div>
              </div>

              <Card padding="none" variant="sunken">
                <ul className="divide-y divide-[var(--mr-border-subtle)]">
                  {parsedMd.decisions.map((d) => {
                    const alreadyExists = selectedProject
                      ? isDecisionAlreadyInProject(db.decisions, selectedProject.id, d)
                      : false;
                    return (
                      <li key={d.fingerprint} className="px-4 py-3 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[var(--mr-text-secondary)]">
                          <span className="font-mono">
                            Décision · {d.format.toUpperCase()} · {d.source_file}
                          </span>
                          <span
                            className={
                              alreadyExists
                                ? 'font-medium text-[var(--mr-text-tertiary)]'
                                : 'font-medium text-[var(--mr-success-text)]'
                            }
                          >
                            {alreadyExists ? 'Déjà enregistrée (ignorée)' : 'Nouvelle'}
                          </span>
                        </div>
                        <div className="mt-1 text-sm font-semibold text-[var(--mr-text-primary)]">
                          {d.question}
                        </div>
                        <div className="mt-0.5 text-[var(--mr-text-primary)]">
                          <strong>Choix :</strong> {d.choice}
                        </div>
                        {d.reasoning && (
                          <Text as="div" size="xs" tone="muted" className="mt-0.5">
                            {d.reasoning}
                          </Text>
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
                        <div className="flex items-center justify-between gap-2 text-[var(--mr-text-secondary)]">
                          <span className="font-mono">Question ouverte · {q.source_file}</span>
                          <span>{alreadyExists ? 'Déjà ouverte' : 'Nouvelle'}</span>
                        </div>
                        <div className="mt-1 text-sm font-medium text-[var(--mr-text-primary)]">
                          {q.question}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            </div>
          )}
        </Card>
      )}

      {/* TAB 3: Live MCP JSON-RPC 2.0 Tester */}
      {activeTab === 'mcp' && (
        <Card padding="md" className="space-y-5">
          <div>
            <div className="flex items-center gap-2">
              <Plug className="h-4 w-4 text-[var(--mr-accent-text)]" />
              <Title as="h2" size="sm">
                Simulateur d’agent IA (protocole MCP JSON-RPC 2.0 réel)
              </Title>
            </div>
            <Text as="p" size="xs" tone="muted" className="mt-1 leading-relaxed">
              Testez les appels exacts qu’un agent (Claude Code, Cursor, Windsurf) envoie à monomory. Toute décision poussée par un agent arrive automatiquement au statut <Text.Strong>Proposée</Text.Strong> pour validation humaine en 1 clic.
            </Text>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <Select
              label="Outil MCP à exécuter"
              size="sm"
              value={mcpTool}
              onChange={(e) =>
                setMcpTool(
                  e.target.value as 'list_projects' | 'get_project_brief' | 'record_decision',
                )
              }
              options={[
                { value: 'get_project_brief', label: 'get_project_brief (~350 tok)' },
                { value: 'list_projects', label: 'list_projects (~50 tok)' },
                { value: 'record_decision', label: 'record_decision (~80 tok)' },
              ]}
            />

            <div className="flex items-end sm:col-span-2">
              <Button
                type="button"
                size="sm"
                variant="primary"
                disabled={mcpLoading}
                onClick={() => void handleRunLiveMcpTest()}
                iconLeading={
                  mcpLoading ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )
                }
              >
                Exécuter l’appel MCP
              </Button>
            </div>
          </div>

          {mcpTool === 'record_decision' && (
            <Card padding="sm" variant="sunken" className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Question tranchée"
                size="sm"
                value={mcpQuestion}
                onChange={(e) => setMcpQuestion(e.target.value)}
              />
              <Input
                label="Choix retenu"
                size="sm"
                value={mcpChoice}
                onChange={(e) => setMcpChoice(e.target.value)}
              />
              <div className="sm:col-span-2">
                <Input
                  label="Raisonnement court"
                  size="sm"
                  value={mcpReasoning}
                  onChange={(e) => setMcpReasoning(e.target.value)}
                />
              </div>
            </Card>
          )}

          {mcpLastCall && (
            <div className="space-y-3 pt-4 border-t border-[var(--mr-border-subtle)]">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--mr-text-secondary)]">
                <span>
                  Coût mesuré :{' '}
                  <strong className="font-mono tabular-nums text-[var(--mr-text-primary)]">
                    ~{mcpLastCall.requestTokens} tok
                  </strong>{' '}
                  en entrée ·{' '}
                  <strong className="font-mono tabular-nums text-[var(--mr-accent-text)]">
                    ~{mcpLastCall.responseTokens} tok
                  </strong>{' '}
                  en sortie
                </span>
                {mcpLastCall.mutated && selectedProject && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => onOpenProjectDecisions(selectedProject.id)}
                  >
                    Voir la proposition dans Décisions →
                  </Button>
                )}
              </div>

              <div className="grid gap-3 lg:grid-cols-2">
                <div className="space-y-1">
                  <Text size="xs" tone="muted" className="font-medium">
                    Requête JSON-RPC envoyée
                  </Text>
                  <PreCode size="sm" language="json" className="max-h-64 overflow-auto">
                    {mcpLastCall.requestJson}
                  </PreCode>
                </div>
                <div className="space-y-1">
                  <Text size="xs" tone="muted" className="font-medium">
                    Réponse compacte du serveur MCP
                  </Text>
                  <PreCode size="sm" language="json" className="max-h-64 overflow-auto">
                    {mcpLastCall.responseJson}
                  </PreCode>
                </div>
              </div>
            </div>
          )}
        </Card>
      )}

      {/* TAB 4: Ready-to-paste Configs (Local Native + Docker Bridge) */}
      {activeTab === 'config' && (
        <div className="space-y-5">
          {/* Environment Mode Switcher */}
          <Card padding="sm" className="flex flex-wrap items-center justify-between gap-3">
            <Text size="xs" className="font-medium">
              Environnement de vos CLI / agents IA :
            </Text>
            <SegmentedControl
              size="sm"
              value={configEnv}
              onChange={(v) => setConfigEnv(v as 'local' | 'docker')}
              options={[
                {
                  value: 'docker',
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      <Container className="h-3.5 w-3.5" />
                      Conteneur Docker (Option A)
                    </span>
                  ),
                },
                {
                  value: 'local',
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      <Terminal className="h-3.5 w-3.5" />
                      Poste local natif
                    </span>
                  ),
                },
              ]}
            />
          </Card>

          {configEnv === 'docker' ? (
            <DockerMcpConfigSection
              project={selectedProject}
              copiedKey={copiedKey}
              onCopy={(key, text) => void handleCopy(key, text)}
            />
          ) : (
            <div className="space-y-5">
              <AiAutoConnectPanel onNotify={onNotify} />

              <Card padding="md" className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Terminal className="h-4 w-4 text-[var(--mr-accent-text)]" />
                    <Title as="h2" size="sm">
                      Configuration manuelle MCP local (copier-coller)
                    </Title>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => void handleCopy('mcpJson', snippets.mcpJson)}
                    iconLeading={
                      copiedKey === 'mcpJson' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />
                    }
                  >
                    Copier
                  </Button>
                </div>
                <PreCode size="sm" language="json">
                  {snippets.mcpJson}
                </PreCode>
              </Card>
            </div>
          )}

          {/* CLAUDE.md / .cursorrules */}
          <Card padding="md" className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[var(--mr-accent-text)]" />
                <Title as="h2" size="sm">
                  2. Règle ultra-courte pour CLAUDE.md ou .cursorrules (~95 tokens)
                </Title>
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => void handleCopy('claudeMd', snippets.claudeMd)}
                iconLeading={
                  copiedKey === 'claudeMd' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />
                }
              >
                Copier
              </Button>
            </div>
            <PreCode size="sm" language="markdown" wrap>
              {snippets.claudeMd}
            </PreCode>
          </Card>

          {/* Zero-token Markdown Block Convention */}
          <Card padding="md" className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <FileCode2 className="h-4 w-4 text-[var(--mr-accent-text)]" />
                <Title as="h2" size="sm">
                  3. Syntaxe Markdown 0 token (pour vos fichiers docs/ ou ADR)
                </Title>
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => void handleCopy('mdTpl', snippets.markdownTemplate)}
                iconLeading={
                  copiedKey === 'mdTpl' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />
                }
              >
                Copier
              </Button>
            </div>
            <PreCode size="sm" language="markdown" wrap>
              {snippets.markdownTemplate}
            </PreCode>
          </Card>

          {/* Rust / Tauri Target Architecture Note */}
          <Card padding="md">
            <Title as="h2" size="sm">
              4. Empaquetage natif cible : Tauri v2 + moteur Rust
            </Title>
            <Divider className="my-3" />
            <Text as="p" size="xs" tone="muted" className="leading-relaxed">
              Cette interface React et ces 4 outils MCP sont déjà alignés sur le contrat cible Rust/Tauri : un binaire natif (~15 Mo RAM) combinant <Text.Strong>rusqlite</Text.Strong> (SQLite WAL local), <Text.Strong>notify</Text.Strong> (surveillance de fichiers temps réel sur vos dépôts à 0 token), et un serveur <Text.Strong>MCP stdio</Text.Strong> compilé nativement (&lt; 30 ms au démarrage). Le plan d’architecture détaillé est enregistré dans la documentation du projet.
            </Text>
          </Card>
        </div>
      )}
    </div>
  );
}
