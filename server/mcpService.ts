import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildCompactProjectBrief,
  computeStableFingerprint,
  estimateTokens,
} from '../src/domain/lowTokenPipeline';
import { createSeedDatabase } from '../src/domain/seed';
import { cmdCreateDecision, cmdCreateOpenQuestion } from '../src/domain/store';
import type { MemoryDatabase, Project } from '../src/domain/types';

export interface McpJsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

export interface McpJsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string };
}

const DATA_BASE_DIR = path.resolve(process.cwd(), '.monority');
const DEFAULT_DATA_FILE = path.join(DATA_BASE_DIR, 'memory.json');

let writeSequence = 0;
let asyncWriteChain: Promise<unknown> = Promise.resolve();

export function getLocalDataBaseDir(): string {
  return DATA_BASE_DIR;
}

function resolveSafeDataFile(customPath?: string): string {
  if (!customPath) return DEFAULT_DATA_FILE;
  const resolved = path.resolve(process.cwd(), customPath);
  if (!resolved.startsWith(DATA_BASE_DIR + path.sep) && resolved !== DEFAULT_DATA_FILE) {
    throw new Error('Chemin de stockage local non autorisé (hors dossier .monority/).');
  }
  return resolved;
}

export function getLocalStoreMtimeMs(customPath?: string): number {
  const target = resolveSafeDataFile(customPath);
  try {
    if (fs.existsSync(target)) {
      return Math.floor(fs.statSync(target).mtimeMs);
    }
  } catch {
    // Ignore stat errors
  }
  return 0;
}

export function loadLocalMemoryStore(customPath?: string): MemoryDatabase {
  const target = resolveSafeDataFile(customPath);
  try {
    if (fs.existsSync(target)) {
      const raw = fs.readFileSync(target, 'utf8');
      const parsed = JSON.parse(raw) as Partial<MemoryDatabase>;
      if (parsed && parsed.workspace && Array.isArray(parsed.projects)) {
        return parsed as MemoryDatabase;
      }
    }
  } catch {
    // Fallback to clean seed if corrupted
  }
  const seeded = createSeedDatabase();
  saveLocalMemoryStore(seeded, customPath);
  return seeded;
}

export function saveLocalMemoryStore(db: MemoryDatabase, customPath?: string): number {
  const target = resolveSafeDataFile(customPath);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  writeSequence += 1;
  const tmpFile = `${target}.${process.pid}.${writeSequence}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db), 'utf8');
  fs.renameSync(tmpFile, target);
  return getLocalStoreMtimeMs(customPath);
}

/**
 * Non-blocking serialized atomic write for Express HTTP saves.
 * Compact JSON eliminates ~40% serialization/disk overhead vs pretty-printing.
 */
export function saveLocalMemoryStoreAsync(
  db: MemoryDatabase,
  customPath?: string,
): Promise<number> {
  const target = resolveSafeDataFile(customPath);
  const serialized = JSON.stringify(db);

  const task = asyncWriteChain.then(async () => {
    await fs.promises.mkdir(path.dirname(target), { recursive: true });
    writeSequence += 1;
    const tmpFile = `${target}.${process.pid}.${writeSequence}.tmp`;
    await fs.promises.writeFile(tmpFile, serialized, 'utf8');
    await fs.promises.rename(tmpFile, target);
    const stat = await fs.promises.stat(target);
    return Math.floor(stat.mtimeMs);
  });

  // Keep the queue alive even if one write rejects
  asyncWriteChain = task.catch(() => undefined);
  return task;
}

/**
 * Constant-time optional Bearer token check for HTTP /api/mcp.
 * When MONORITY_MCP_TOKEN is unset, allows local single-user access.
 */
export function verifyMcpBearerAuth(authHeader: string | undefined): boolean {
  const expected = process.env.MONORITY_MCP_TOKEN?.trim();
  if (!expected) return true;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const provided = authHeader.slice('Bearer '.length).trim();
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Ultra-compact MCP tool definitions to keep tool-schema token tax minimal (< 320 tokens total).
 */
export const MCP_TOOLS = [
  {
    name: 'list_projects',
    description: 'List active projects with IDs, phase, and counts (compact).',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'get_project_brief',
    description:
      'Get compact project memory (objective, validated decisions, key constraints, open questions) within a strict token budget.',
    inputSchema: {
      type: 'object',
      properties: {
        project_id: { type: 'string', description: 'Project ID or exact project name.' },
        max_tokens: {
          type: 'number',
          description: 'Max token budget for the brief (default 600, range 150-1500).',
        },
      },
      required: ['project_id'],
      additionalProperties: false,
    },
  },
  {
    name: 'record_decision',
    description:
      'Propose a newly decided choice for human validation (idempotent, ~80 tokens). Never overwrites existing validated decisions.',
    inputSchema: {
      type: 'object',
      properties: {
        project_id: { type: 'string', description: 'Project ID or exact project name.' },
        question: { type: 'string', description: 'Short question settled (1 line).' },
        choice: { type: 'string', description: 'Chosen option (1-2 lines).' },
        reasoning: { type: 'string', description: 'Concise why (1-2 sentences).' },
        alternatives: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional discarded alternatives.',
        },
      },
      required: ['project_id', 'question', 'choice'],
      additionalProperties: false,
    },
  },
  {
    name: 'record_open_question',
    description: 'Log an unresolved blocking question for a project (idempotent).',
    inputSchema: {
      type: 'object',
      properties: {
        project_id: { type: 'string', description: 'Project ID or exact project name.' },
        question: { type: 'string', description: 'Clear open question to settle later.' },
        context: { type: 'string', description: 'Optional 1-line context.' },
      },
      required: ['project_id', 'question'],
      additionalProperties: false,
    },
  },
] as const;

function findProject(db: MemoryDatabase, projectIdOrName: string): Project | null {
  const needle = projectIdOrName.trim();
  if (!needle) return null;
  const byId = db.projects.find((p) => !p.deleted_at && p.id === needle);
  if (byId) return byId;
  const lower = needle.toLowerCase();
  return db.projects.find((p) => !p.deleted_at && p.name.toLowerCase() === lower) ?? null;
}

function clampString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export function handleMcpJsonRpc(
  reqBody: McpJsonRpcRequest,
  options?: { customDataFile?: string },
): { response: McpJsonRpcResponse | null; dbMutated: boolean; db?: MemoryDatabase } {
  const id = reqBody.id ?? null;
  const method = typeof reqBody.method === 'string' ? reqBody.method : '';

  if (method === 'notifications/initialized') {
    return { response: null, dbMutated: false };
  }

  if (method === 'initialize') {
    return {
      dbMutated: false,
      response: {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2025-03-26',
          capabilities: { tools: {} },
          serverInfo: {
            name: 'monority-project-memory',
            version: '1.0.0',
          },
        },
      },
    };
  }

  if (method === 'tools/list') {
    return {
      dbMutated: false,
      response: {
        jsonrpc: '2.0',
        id,
        result: { tools: MCP_TOOLS },
      },
    };
  }

  if (method === 'tools/call') {
    const params = reqBody.params ?? {};
    const toolName = typeof params.name === 'string' ? params.name : '';
    const args =
      params.arguments && typeof params.arguments === 'object'
        ? (params.arguments as Record<string, unknown>)
        : {};

    const db = loadLocalMemoryStore(options?.customDataFile);

    if (toolName === 'list_projects') {
      const items = db.projects
        .filter((p) => !p.deleted_at && p.status !== 'Archived')
        .map((p) => ({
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
        dbMutated: false,
        response: {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: compactText }],
            _meta: {
              estimated_tokens: estimateTokens(compactText),
              project_count: items.length,
            },
          },
        },
      };
    }

    if (toolName === 'get_project_brief') {
      const pid = clampString(args.project_id, 200);
      const project = findProject(db, pid);
      if (!project) {
        return {
          dbMutated: false,
          response: {
            jsonrpc: '2.0',
            id,
            result: {
              isError: true,
              content: [{ type: 'text', text: `Projet introuvable : "${pid}". Appelez list_projects.` }],
            },
          },
        };
      }
      const rawBudget = typeof args.max_tokens === 'number' ? args.max_tokens : 600;
      const budget = Math.max(150, Math.min(1500, Math.round(rawBudget)));
      const brief = buildCompactProjectBrief(db, project, budget);

      return {
        dbMutated: false,
        response: {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: brief.brief_markdown }],
            _meta: {
              project_id: brief.project_id,
              brief_tokens: brief.brief_tokens,
              raw_corpus_tokens: brief.raw_corpus_tokens,
              tokens_saved: brief.tokens_saved,
              reduction_percent: brief.reduction_percent,
            },
          },
        },
      };
    }

    if (toolName === 'record_decision') {
      const pid = clampString(args.project_id, 200);
      const question = clampString(args.question, 400);
      const choice = clampString(args.choice, 800);
      const reasoning = clampString(args.reasoning, 1200);
      const alternatives = Array.isArray(args.alternatives)
        ? args.alternatives
            .filter((x): x is string => typeof x === 'string')
            .map((x) => x.trim().slice(0, 240))
            .filter(Boolean)
            .slice(0, 8)
        : [];

      const project = findProject(db, pid);
      if (!project) {
        return {
          dbMutated: false,
          response: {
            jsonrpc: '2.0',
            id,
            result: {
              isError: true,
              content: [{ type: 'text', text: `Projet introuvable : "${pid}".` }],
            },
          },
        };
      }
      if (!question || !choice) {
        return {
          dbMutated: false,
          response: {
            jsonrpc: '2.0',
            id,
            result: {
              isError: true,
              content: [{ type: 'text', text: 'Les champs question et choice sont obligatoires.' }],
            },
          },
        };
      }

      // Idempotency guard: prevent duplicate pushes from repeated agent retries
      const fp = computeStableFingerprint(`decision|${question}|${choice}`);
      const existing = db.decisions.find(
        (d) =>
          d.project_id === project.id &&
          !d.deleted_at &&
          computeStableFingerprint(`decision|${d.question}|${d.choice}`) === fp,
      );
      if (existing) {
        const msg = `Déjà enregistrée (${existing.status}, id: ${existing.id}) — aucun doublon créé.`;
        return {
          dbMutated: false,
          response: {
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: msg }],
              _meta: { deduplicated: true, decision_id: existing.id, estimated_tokens: estimateTokens(msg) },
            },
          },
        };
      }

      // Enforces human-in-the-loop invariant: MCP agents always create status='Proposed'
      const res = cmdCreateDecision(db, {
        project_id: project.id,
        question,
        choice,
        reasoning,
        alternatives,
        status: 'Proposed',
        actor: 'mcp:agent',
      });
      if (!res.ok) {
        return {
          dbMutated: false,
          response: {
            jsonrpc: '2.0',
            id,
            result: {
              isError: true,
              content: [{ type: 'text', text: res.error.message }],
            },
          },
        };
      }

      saveLocalMemoryStore(res.data.db, options?.customDataFile);
      const msg = `OK: décision proposée enregistrée dans "${project.name}" (id: ${res.data.decision.id}, en attente de validation humaine).`;
      return {
        dbMutated: true,
        db: res.data.db,
        response: {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: msg }],
            _meta: {
              decision_id: res.data.decision.id,
              status: res.data.decision.status,
              estimated_tokens: estimateTokens(msg),
            },
          },
        },
      };
    }

    if (toolName === 'record_open_question') {
      const pid = clampString(args.project_id, 200);
      const question = clampString(args.question, 400);
      const context = clampString(args.context, 800);

      const project = findProject(db, pid);
      if (!project) {
        return {
          dbMutated: false,
          response: {
            jsonrpc: '2.0',
            id,
            result: {
              isError: true,
              content: [{ type: 'text', text: `Projet introuvable : "${pid}".` }],
            },
          },
        };
      }

      const fp = computeStableFingerprint(`question|${question}`);
      const existing = db.open_questions.find(
        (q) =>
          q.project_id === project.id &&
          !q.deleted_at &&
          computeStableFingerprint(`question|${q.question}`) === fp,
      );
      if (existing) {
        const msg = `Question déjà ouverte (id: ${existing.id}) — aucun doublon créé.`;
        return {
          dbMutated: false,
          response: {
            jsonrpc: '2.0',
            id,
            result: {
              content: [{ type: 'text', text: msg }],
              _meta: { deduplicated: true, question_id: existing.id, estimated_tokens: estimateTokens(msg) },
            },
          },
        };
      }

      const res = cmdCreateOpenQuestion(db, {
        project_id: project.id,
        question,
        context,
      });
      if (!res.ok) {
        return {
          dbMutated: false,
          response: {
            jsonrpc: '2.0',
            id,
            result: {
              isError: true,
              content: [{ type: 'text', text: res.error.message }],
            },
          },
        };
      }

      saveLocalMemoryStore(res.data.db, options?.customDataFile);
      const msg = `OK: question ouverte ajoutée à "${project.name}" (id: ${res.data.question.id}).`;
      return {
        dbMutated: true,
        db: res.data.db,
        response: {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: msg }],
            _meta: { question_id: res.data.question.id, estimated_tokens: estimateTokens(msg) },
          },
        },
      };
    }

    return {
      dbMutated: false,
      response: {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Outil MCP inconnu : ${toolName}` },
      },
    };
  }

  return {
    dbMutated: false,
    response: {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Méthode MCP non supportée : ${method}` },
    },
  };
}
