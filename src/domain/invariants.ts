import type {
  DecisionStatus,
  DocumentVersionStatus,
  KnowledgeStatus,
  OpenQuestionStatus,
  ProjectStatus,
  Relation,
  SourceChunk,
} from './types';

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024; // 5 MiB
export const MAX_JSON_DEPTH = 32;

export function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function nowIso(): string {
  return new Date().toISOString();
}

/**
 * Deterministic 64-bit FNV-1a hex digest (synchronous, offline-safe, consistent across environments).
 */
export function hashText(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

export function normalizeForSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/**
 * Deterministic quote anchoring (docs/architecture/04-ai-architecture.md).
 * Computes exact (char_start, char_end) in chunkText or returns null if unverified.
 */
export function anchorQuote(
  chunkText: string,
  quote: string,
): { char_start: number; char_end: number; exact_quote: string } | null {
  const trimmed = quote.trim();
  if (!trimmed) return null;

  const exactIdx = chunkText.indexOf(trimmed);
  if (exactIdx !== -1) {
    return {
      char_start: exactIdx,
      char_end: exactIdx + trimmed.length,
      exact_quote: chunkText.slice(exactIdx, exactIdx + trimmed.length),
    };
  }

  // Whitespace-normalized fallback that maps back to original indices
  const chars: string[] = [];
  const indexMap: number[] = [];
  let prevSpace = false;
  for (let i = 0; i < chunkText.length; i++) {
    const isSpace = /\s/.test(chunkText[i]);
    if (isSpace) {
      if (!prevSpace && chars.length > 0) {
        chars.push(' ');
        indexMap.push(i);
      }
      prevSpace = true;
    } else {
      chars.push(chunkText[i]);
      indexMap.push(i);
      prevSpace = false;
    }
  }
  const normChunk = chars.join('');
  const normQuote = trimmed.replace(/\s+/g, ' ');
  const normIdx = normChunk.indexOf(normQuote);
  if (normIdx === -1) return null;

  const start = indexMap[normIdx];
  const endPos = indexMap[normIdx + normQuote.length - 1] + 1;
  return {
    char_start: start,
    char_end: endPos,
    exact_quote: chunkText.slice(start, endPos),
  };
}

/**
 * Validate UTF-8 text import (rejects binary/NUL bytes, excessive size, deep JSON).
 */
export function validateTextImport(
  content: string,
  fileName?: string | null,
): { ok: true; byteSize: number } | { ok: false; message: string } {
  const byteSize = new TextEncoder().encode(content).length;
  if (byteSize === 0 || content.trim().length === 0) {
    return { ok: false, message: 'Le contenu importé est vide.' };
  }
  if (byteSize > MAX_IMPORT_BYTES) {
    return {
      ok: false,
      message: `Fichier trop volumineux (${(byteSize / 1024 / 1024).toFixed(1)} Mo, limite 5 Mo).`,
    };
  }
  if (content.includes('\u0000')) {
    return { ok: false, message: 'Fichier binaire non supporté détecté (octets NUL).' };
  }
  if (fileName) {
    const lower = fileName.toLowerCase();
    const supported = ['.md', '.txt', '.json', '.markdown'];
    if (lower.includes('.') && !supported.some((ext) => lower.endsWith(ext))) {
      return {
        ok: false,
        message: `Format non supporté (${fileName}). Formats acceptés : .md, .txt, .json.`,
      };
    }
    if (lower.endsWith('.json')) {
      try {
        const parsed = JSON.parse(content);
        if (measureJsonDepth(parsed) > MAX_JSON_DEPTH) {
          return { ok: false, message: 'Structure JSON trop profonde (limite de sécurité atteinte).' };
        }
      } catch {
        return { ok: false, message: 'Fichier JSON invalide : syntaxe illisible.' };
      }
    }
  }
  return { ok: true, byteSize };
}

function measureJsonDepth(value: unknown, current = 0): number {
  if (current > MAX_JSON_DEPTH) return current;
  if (value === null || typeof value !== 'object') return current;
  if (Array.isArray(value)) {
    let max = current + 1;
    for (const item of value) {
      const d = measureJsonDepth(item, current + 1);
      if (d > max) max = d;
      if (max > MAX_JSON_DEPTH) return max;
    }
    return max;
  }
  let max = current + 1;
  for (const val of Object.values(value)) {
    const d = measureJsonDepth(val, current + 1);
    if (d > max) max = d;
    if (max > MAX_JSON_DEPTH) return max;
  }
  return max;
}

/**
 * Deterministic source chunking preserving exact char_start / char_end offsets.
 */
export function chunkSourceContent(sourceId: string, content: string): SourceChunk[] {
  const chunks: SourceChunk[] = [];
  const re = /[^\n]+(?:\n(?!\n)[^\n]+)*/g;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = re.exec(content)) !== null) {
    const text = match[0];
    const start = match.index;
    const end = start + text.length;
    if (text.trim().length === 0) continue;
    chunks.push({
      id: createUuid(),
      source_id: sourceId,
      chunk_index: idx++,
      content: text,
      char_start: start,
      char_end: end,
      token_count: Math.max(1, Math.ceil(text.trim().split(/\s+/).length * 1.3)),
      content_hash: hashText(text),
    });
  }

  if (chunks.length === 0 && content.length > 0) {
    chunks.push({
      id: createUuid(),
      source_id: sourceId,
      chunk_index: 0,
      content,
      char_start: 0,
      char_end: content.length,
      token_count: Math.max(1, Math.ceil(content.length / 4)),
      content_hash: hashText(content),
    });
  }

  return chunks;
}

// ---------------------------------------------------------------------------
// State transition matrices (docs/product/03-workflows.md)
// ---------------------------------------------------------------------------
const PROJECT_TRANSITIONS: Record<ProjectStatus, ProjectStatus[]> = {
  Active: ['Paused', 'Archived'],
  Paused: ['Active', 'Archived'],
  Archived: ['Active'],
};

const DECISION_TRANSITIONS: Record<DecisionStatus, DecisionStatus[]> = {
  Proposed: ['Validated', 'Rejected'],
  Validated: ['Superseded', 'Archived'],
  Superseded: ['Archived'],
  Rejected: [],
  Archived: [],
};

const KNOWLEDGE_TRANSITIONS: Record<KnowledgeStatus, KnowledgeStatus[]> = {
  Proposed: ['Confirmed', 'Rejected'],
  Confirmed: ['Superseded', 'Historical', 'Archived'],
  Superseded: ['Archived'],
  Historical: ['Archived'],
  Rejected: [],
  Archived: [],
};

const QUESTION_TRANSITIONS: Record<OpenQuestionStatus, OpenQuestionStatus[]> = {
  Open: ['Answered', 'Deferred', 'Dismissed'],
  Deferred: ['Open'],
  Answered: ['Open'],
  Dismissed: ['Open'],
};

const DOC_VERSION_TRANSITIONS: Record<DocumentVersionStatus, DocumentVersionStatus[]> = {
  Draft: ['Active', 'Archived'],
  Active: ['Superseded', 'Archived'],
  Superseded: ['Archived'],
  Archived: [],
};

export function canTransitionProject(from: ProjectStatus, to: ProjectStatus): boolean {
  return from === to || PROJECT_TRANSITIONS[from].includes(to);
}

export function canTransitionDecision(from: DecisionStatus, to: DecisionStatus): boolean {
  return DECISION_TRANSITIONS[from].includes(to);
}

export function canTransitionKnowledge(from: KnowledgeStatus, to: KnowledgeStatus): boolean {
  return KNOWLEDGE_TRANSITIONS[from].includes(to);
}

export function canTransitionQuestion(from: OpenQuestionStatus, to: OpenQuestionStatus): boolean {
  return QUESTION_TRANSITIONS[from].includes(to);
}

export function canTransitionDocVersion(
  from: DocumentVersionStatus,
  to: DocumentVersionStatus,
): boolean {
  return DOC_VERSION_TRANSITIONS[from].includes(to);
}

/**
 * Checks whether adding a `supersedes` edge (fromId -> toId) would introduce a cycle in the DAG.
 */
export function wouldCreateSupersedesCycle(
  relations: Relation[],
  fromId: string,
  toId: string,
): boolean {
  if (fromId === toId) return true;
  const activeEdges = relations.filter((r) => r.type === 'supersedes' && r.deleted_at === null);
  const visited = new Set<string>();
  const stack = [toId];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (cur === fromId) return true;
    if (visited.has(cur)) continue;
    visited.add(cur);
    for (const edge of activeEdges) {
      if (edge.from_id === cur) {
        stack.push(edge.to_id);
      }
    }
  }
  return false;
}

export function isHumanActor(actor: string): boolean {
  return actor.startsWith('user:');
}
