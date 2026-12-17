import { normalizeForSearch } from '../invariants';
import type { MemoryDatabase, SearchHit } from '../types';
import { KNOWLEDGE_CATEGORY_LABELS } from '../types';

function makeSnippet(text: string, normTerms: string[]): string {
  const norm = normalizeForSearch(text);
  let bestPos = 0;
  for (const t of normTerms) {
    const idx = norm.indexOf(t);
    if (idx !== -1) {
      bestPos = idx;
      break;
    }
  }
  const start = Math.max(0, bestPos - 48);
  const end = Math.min(text.length, bestPos + 140);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < text.length ? '…' : '';
  return `${prefix}${text.slice(start, end).trim()}${suffix}`;
}

export function searchMemory(
  db: MemoryDatabase,
  query: string,
  projectId?: string | null,
): SearchHit[] {
  const terms = normalizeForSearch(query)
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
  if (terms.length === 0) return [];

  const hits: SearchHit[] = [];

  const scoreText = (title: string, body: string): number => {
    const nt = normalizeForSearch(title);
    const nb = normalizeForSearch(body);
    let score = 0;
    for (const term of terms) {
      const inTitle = nt.includes(term);
      const inBody = nb.includes(term);
      if (!inTitle && !inBody) return 0;
      if (inTitle) score += 3;
      if (inBody) score += 1;
    }
    return score;
  };

  // 1. Decisions (exclude soft-deleted & Rejected)
  for (const d of db.decisions) {
    if (d.deleted_at || d.status === 'Rejected') continue;
    if (projectId && d.project_id !== projectId) continue;
    const body = [d.choice, d.context ?? '', d.reasoning ?? ''].join(' ');
    const score = scoreText(d.question, body);
    if (score > 0) {
      hits.push({
        entity_type: 'decision',
        entity_id: d.id,
        parent_id: d.id,
        project_ids: [d.project_id],
        title: d.question,
        snippet: makeSnippet(`${d.choice} — ${d.reasoning ?? d.context ?? ''}`, terms),
        score: score + (d.status === 'Validated' ? 2 : 0),
        status_label: d.status === 'Validated' ? 'Validée' : d.status === 'Superseded' ? 'Remplacée' : 'Proposée',
      });
    }
  }

  // 2. Knowledge items
  for (const k of db.knowledge_items) {
    if (k.deleted_at || k.status === 'Rejected') continue;
    if (projectId && k.project_id !== projectId) continue;
    const score = scoreText(k.title, k.body);
    if (score > 0) {
      hits.push({
        entity_type: 'knowledge_item',
        entity_id: k.id,
        parent_id: k.id,
        project_ids: [k.project_id],
        title: k.title,
        snippet: makeSnippet(k.body, terms),
        score: score + (k.status === 'Confirmed' ? 2 : 0),
        status_label: KNOWLEDGE_CATEGORY_LABELS[k.category],
      });
    }
  }

  // 3. Open questions
  for (const q of db.open_questions) {
    if (q.deleted_at || q.status === 'Dismissed') continue;
    if (projectId && q.project_id !== projectId) continue;
    const score = scoreText(q.question, q.context ?? '');
    if (score > 0) {
      hits.push({
        entity_type: 'open_question',
        entity_id: q.id,
        parent_id: q.id,
        project_ids: [q.project_id],
        title: q.question,
        snippet: makeSnippet(q.context || q.question, terms),
        score: score + 1,
        status_label: q.status === 'Open' ? 'Ouverte' : q.status === 'Answered' ? 'Résolue' : 'Différée',
      });
    }
  }

  // 4. Document versions (Active & Draft)
  for (const ver of db.document_versions) {
    if (ver.deleted_at || (ver.status !== 'Active' && ver.status !== 'Draft')) continue;
    const doc = db.documents.find((d) => d.id === ver.document_id && !d.deleted_at);
    if (!doc) continue;
    if (projectId && doc.project_id !== projectId) continue;
    const score = scoreText(doc.title, ver.content);
    if (score > 0) {
      hits.push({
        entity_type: 'document_version',
        entity_id: ver.id,
        parent_id: doc.id,
        project_ids: [doc.project_id],
        title: `${doc.title} (v${ver.version_number})`,
        snippet: makeSnippet(ver.content, terms),
        score: score + (ver.status === 'Active' ? 1.5 : 0),
        status_label: ver.status === 'Active' ? 'Document actif' : 'Brouillon',
      });
    }
  }

  // 5. Source chunks (joined with multi-project ProjectSource)
  for (const src of db.sources) {
    if (src.deleted_at) continue;
    const linkedProjects = db.project_sources
      .filter((ps) => ps.source_id === src.id && !ps.deleted_at)
      .map((ps) => ps.project_id);
    if (projectId && !linkedProjects.includes(projectId)) continue;
    const chunks = db.source_chunks.filter((c) => c.source_id === src.id);
    for (const chunk of chunks) {
      const score = scoreText(src.title, chunk.content);
      if (score > 0) {
        hits.push({
          entity_type: 'source_chunk',
          entity_id: chunk.id,
          parent_id: src.id,
          project_ids: linkedProjects,
          title: src.title,
          snippet: makeSnippet(chunk.content, terms),
          score,
          status_label: linkedProjects.length === 0 ? 'Source · Inbox' : 'Source',
        });
        break;
      }
    }
  }

  return hits.sort((a, b) => b.score - a.score);
}
