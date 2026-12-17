import type {
  KnowledgeCategory,
  MemoryDatabase,
  Project,
  Source,
} from '../domain/types';

export interface ExtractVerifiedSourceRef {
  source_id: string;
  chunk_id: string;
  quote: string;
  char_start: number;
  char_end: number;
}

export type ExtractCandidate =
  | {
      kind: 'decision';
      question: string;
      context: string | null;
      choice: string;
      reasoning: string | null;
      alternatives: string[];
      consequences: string[];
      source_refs: ExtractVerifiedSourceRef[];
    }
  | {
      kind: 'knowledge_item';
      category: KnowledgeCategory;
      title: string;
      body: string;
      source_refs: ExtractVerifiedSourceRef[];
    }
  | {
      kind: 'open_question';
      question: string;
      context: string | null;
      source_refs: ExtractVerifiedSourceRef[];
    };

export interface ExtractSuggestedProject {
  project_id: string;
  project_name: string;
  confidence: number;
  rationale: string;
}

export interface ExtractApiResponse {
  provider: string;
  model: string;
  prompt_version: string;
  generated_at: string;
  latency_ms: number;
  candidates: ExtractCandidate[];
  suggested_projects: ExtractSuggestedProject[];
  rejected_unanchored_count: number;
}

export interface ResumeApiResponse {
  provider: string;
  model: string;
  prompt_version: string;
  generated_at: string;
  latency_ms: number;
  summary: string;
  established_highlights: string[];
  attention_points: string[];
  recommended_next_steps: string[];
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: { code?: string; message?: string };
  } & T;

  if (!res.ok) {
    if ((res.status === 404 || res.status === 405) && !data?.error?.message) {
      throw new Error(
        'L’assistance IA serveur est active uniquement dans l’application locale (npm run app). L’aperçu en ligne reste 100 % utilisable en mode local.',
      );
    }
    throw new Error(
      data?.error?.message || `Erreur serveur IA (${res.status}). Votre espace local reste entièrement utilisable.`,
    );
  }
  return data;
}

export async function requestSourceExtraction(
  db: MemoryDatabase,
  source: Source,
  targetProjectId?: string | null,
): Promise<ExtractApiResponse> {
  const chunks = db.source_chunks
    .filter((c) => c.source_id === source.id)
    .sort((a, b) => a.chunk_index - b.chunk_index)
    .map((c) => ({ id: c.id, content: c.content }));

  const projects = db.projects
    .filter((p) => !p.deleted_at && p.status !== 'Archived')
    .map((p) => ({ id: p.id, name: p.name, objective: p.objective }));

  return postJson<ExtractApiResponse>('/api/ai/extract', {
    source: {
      id: source.id,
      title: source.title,
      chunks,
    },
    projects,
    target_project_id: targetProjectId ?? null,
  });
}

export async function requestResumeSynthesis(
  db: MemoryDatabase,
  project: Project,
): Promise<ResumeApiResponse> {
  const validatedDecisions = db.decisions
    .filter((d) => d.project_id === project.id && !d.deleted_at && d.status === 'Validated')
    .map((d) => ({ question: d.question, choice: d.choice, reasoning: d.reasoning }));

  const confirmedKnowledge = db.knowledge_items
    .filter(
      (k) =>
        k.project_id === project.id &&
        !k.deleted_at &&
        k.status === 'Confirmed' &&
        k.category !== 'hypothesis' &&
        k.category !== 'risk',
    )
    .map((k) => ({ category: k.category, title: k.title, body: k.body }));

  const hypothesesAndRisks = db.knowledge_items
    .filter(
      (k) =>
        k.project_id === project.id &&
        !k.deleted_at &&
        k.status === 'Confirmed' &&
        (k.category === 'hypothesis' || k.category === 'risk'),
    )
    .map((k) => ({ category: k.category, title: k.title, body: k.body }));

  const openQuestions = db.open_questions
    .filter((q) => q.project_id === project.id && !q.deleted_at && q.status === 'Open')
    .map((q) => ({ question: q.question, context: q.context }));

  const proposedCount =
    db.decisions.filter((d) => d.project_id === project.id && !d.deleted_at && d.status === 'Proposed').length +
    db.knowledge_items.filter((k) => k.project_id === project.id && !k.deleted_at && k.status === 'Proposed').length +
    db.ai_proposals.filter((p) => p.project_id === project.id && !p.deleted_at && p.status === 'Proposed').length;

  return postJson<ResumeApiResponse>('/api/ai/resume', {
    project: {
      name: project.name,
      objective: project.objective,
      phase: project.phase,
      summary: project.summary,
    },
    validated_decisions: validatedDecisions,
    confirmed_knowledge: confirmedKnowledge,
    hypotheses_and_risks: hypothesesAndRisks,
    open_questions: openQuestions,
    proposed_count: proposedCount,
  });
}

// ---------------------------------------------------------------------------
// Phase 4 — Semantic Search (gemini-embedding-2)
// ---------------------------------------------------------------------------
export interface SemanticSearchHit {
  entity_type: 'source_chunk' | 'document_version' | 'decision' | 'knowledge_item' | 'open_question';
  entity_id: string;
  parent_id: string;
  project_ids: string[];
  title: string;
  snippet: string;
  similarity: number;
  status_label: string;
}

export interface SemanticSearchApiResponse {
  provider: string;
  model: string;
  latency_ms: number;
  indexed_count: number;
  hits: SemanticSearchHit[];
}

export async function requestSemanticSearch(
  db: MemoryDatabase,
  query: string,
  projectId?: string | null,
): Promise<SemanticSearchApiResponse> {
  const candidates: Array<{
    entity_type: SemanticSearchHit['entity_type'];
    entity_id: string;
    parent_id: string;
    project_ids: string[];
    title: string;
    text: string;
    status_label: string;
  }> = [];

  for (const d of db.decisions) {
    if (d.deleted_at || d.status === 'Rejected') continue;
    if (projectId && d.project_id !== projectId) continue;
    candidates.push({
      entity_type: 'decision',
      entity_id: d.id,
      parent_id: d.id,
      project_ids: [d.project_id],
      title: d.question,
      text: [d.choice, d.context ?? '', d.reasoning ?? ''].filter(Boolean).join(' — '),
      status_label: d.status,
    });
  }

  for (const k of db.knowledge_items) {
    if (k.deleted_at || k.status === 'Rejected') continue;
    if (projectId && k.project_id !== projectId) continue;
    candidates.push({
      entity_type: 'knowledge_item',
      entity_id: k.id,
      parent_id: k.id,
      project_ids: [k.project_id],
      title: k.title,
      text: k.body,
      status_label: k.status,
    });
  }

  for (const q of db.open_questions) {
    if (q.deleted_at || q.status === 'Dismissed') continue;
    if (projectId && q.project_id !== projectId) continue;
    candidates.push({
      entity_type: 'open_question',
      entity_id: q.id,
      parent_id: q.id,
      project_ids: [q.project_id],
      title: q.question,
      text: q.context ?? q.question,
      status_label: q.status,
    });
  }

  for (const doc of db.documents) {
    if (doc.deleted_at || !doc.current_version_id) continue;
    if (projectId && doc.project_id !== projectId) continue;
    const ver = db.document_versions.find((v) => v.id === doc.current_version_id && !v.deleted_at);
    if (!ver) continue;
    candidates.push({
      entity_type: 'document_version',
      entity_id: ver.id,
      parent_id: doc.id,
      project_ids: [doc.project_id],
      title: doc.title,
      text: ver.content.slice(0, 1400),
      status_label: `Document v${ver.version_number}`,
    });
  }

  for (const src of db.sources) {
    if (src.deleted_at) continue;
    const linkedProjects = db.project_sources
      .filter((ps) => ps.source_id === src.id && !ps.deleted_at)
      .map((ps) => ps.project_id);
    if (projectId && !linkedProjects.includes(projectId)) continue;
    const firstChunk = db.source_chunks
      .filter((c) => c.source_id === src.id)
      .sort((a, b) => a.chunk_index - b.chunk_index)[0];
    if (!firstChunk) continue;
    candidates.push({
      entity_type: 'source_chunk',
      entity_id: firstChunk.id,
      parent_id: src.id,
      project_ids: linkedProjects,
      title: src.title,
      text: firstChunk.content.slice(0, 1400),
      status_label: linkedProjects.length === 0 ? 'Source · Inbox' : 'Source',
    });
  }

  return postJson<SemanticSearchApiResponse>('/api/ai/semantic-search', {
    query,
    candidates: candidates.slice(0, 80),
  });
}

// ---------------------------------------------------------------------------
// Phase 4 — Coherence Audit (Contradictions, Obsolescence & Relations)
// ---------------------------------------------------------------------------
export type AuditEntityType = 'decision' | 'knowledge_item' | 'open_question' | 'document';

export interface AuditContradiction {
  id: string;
  severity: 'high' | 'medium';
  entity_a_type: AuditEntityType;
  entity_a_id: string;
  entity_b_type: AuditEntityType;
  entity_b_id: string;
  explanation: string;
  recommended_action: string;
}

export interface AuditObsolescenceAlert {
  id: string;
  entity_type: 'decision' | 'knowledge_item';
  entity_id: string;
  reason: string;
  suggested_action: 'mark_historical' | 'supersede_decision' | 'review';
}

export interface AuditSuggestedRelation {
  id: string;
  from_type: AuditEntityType;
  from_id: string;
  to_type: AuditEntityType;
  to_id: string;
  relation_type: import('../domain/types').RelationType;
  rationale: string;
}

export interface CoherenceAuditApiResponse {
  provider: string;
  model: string;
  prompt_version: string;
  generated_at: string;
  latency_ms: number;
  contradictions: AuditContradiction[];
  obsolescence_alerts: AuditObsolescenceAlert[];
  suggested_relations: AuditSuggestedRelation[];
}

export async function requestCoherenceAudit(
  db: MemoryDatabase,
  project: Project,
): Promise<CoherenceAuditApiResponse> {
  const entities: Array<{
    id: string;
    type: AuditEntityType;
    title: string;
    summary: string;
    status: string;
    updated_at: string;
  }> = [];

  for (const d of db.decisions) {
    if (d.project_id !== project.id || d.deleted_at || d.status === 'Rejected') continue;
    entities.push({
      id: d.id,
      type: 'decision',
      title: d.question,
      summary: `Choix : ${d.choice}${d.reasoning ? ` | Raisonnement : ${d.reasoning}` : ''}`,
      status: d.status,
      updated_at: d.updated_at,
    });
  }

  for (const k of db.knowledge_items) {
    if (k.project_id !== project.id || k.deleted_at || k.status === 'Rejected') continue;
    entities.push({
      id: k.id,
      type: 'knowledge_item',
      title: k.title,
      summary: `[${k.category}] ${k.body}`,
      status: k.status,
      updated_at: k.updated_at,
    });
  }

  for (const q of db.open_questions) {
    if (q.project_id !== project.id || q.deleted_at || q.status === 'Dismissed') continue;
    entities.push({
      id: q.id,
      type: 'open_question',
      title: q.question,
      summary: q.context ?? '',
      status: q.status,
      updated_at: q.updated_at,
    });
  }

  for (const doc of db.documents) {
    if (doc.project_id !== project.id || doc.deleted_at || !doc.current_version_id) continue;
    const ver = db.document_versions.find((v) => v.id === doc.current_version_id && !v.deleted_at);
    if (!ver) continue;
    entities.push({
      id: doc.id,
      type: 'document',
      title: doc.title,
      summary: ver.content.slice(0, 500),
      status: `v${ver.version_number} Active`,
      updated_at: ver.updated_at,
    });
  }

  const projectEntityIds = new Set(entities.map((e) => e.id));
  const existingRelations = db.relations
    .filter((r) => !r.deleted_at && projectEntityIds.has(r.from_id) && projectEntityIds.has(r.to_id))
    .map((r) => ({
      from_type: r.from_type,
      from_id: r.from_id,
      to_type: r.to_type,
      to_id: r.to_id,
      type: r.type,
    }));

  return postJson<CoherenceAuditApiResponse>('/api/ai/audit', {
    project: {
      name: project.name,
      objective: project.objective,
      phase: project.phase,
    },
    entities,
    existing_relations: existingRelations,
  });
}
