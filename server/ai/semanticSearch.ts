import { AI_MODEL_EMBEDDING, AI_PROVIDER, getGeminiClient } from './shared';

export interface SemanticCandidateInput {
  entity_type: 'source_chunk' | 'document_version' | 'decision' | 'knowledge_item' | 'open_question';
  entity_id: string;
  parent_id: string;
  project_ids: string[];
  title: string;
  text: string;
  status_label: string;
}

export interface SemanticSearchHit {
  entity_type: SemanticCandidateInput['entity_type'];
  entity_id: string;
  parent_id: string;
  project_ids: string[];
  title: string;
  snippet: string;
  similarity: number;
  status_label: string;
}

export interface SemanticSearchResponsePayload {
  provider: string;
  model: string;
  latency_ms: number;
  indexed_count: number;
  hits: SemanticSearchHit[];
}

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

export async function runSemanticSearch(rawBody: unknown): Promise<SemanticSearchResponsePayload> {
  if (!rawBody || typeof rawBody !== 'object') {
    throw Object.assign(new Error('Corps de requête invalide.'), { statusCode: 400 });
  }
  const b = rawBody as Record<string, unknown>;
  const query = typeof b.query === 'string' ? b.query.trim() : '';
  if (query.length < 2 || query.length > 400) {
    throw Object.assign(
      new Error('La requête sémantique doit contenir entre 2 et 400 caractères.'),
      { statusCode: 400 },
    );
  }
  const rawCandidates = Array.isArray(b.candidates) ? b.candidates : [];
  const validTypes = new Set<SemanticCandidateInput['entity_type']>([
    'source_chunk',
    'document_version',
    'decision',
    'knowledge_item',
    'open_question',
  ]);

  const candidates: SemanticCandidateInput[] = rawCandidates
    .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
    .slice(0, 80)
    .map((c) => ({
      entity_type: validTypes.has(c.entity_type as SemanticCandidateInput['entity_type'])
        ? (c.entity_type as SemanticCandidateInput['entity_type'])
        : 'knowledge_item',
      entity_id: typeof c.entity_id === 'string' ? c.entity_id : '',
      parent_id: typeof c.parent_id === 'string' ? c.parent_id : '',
      project_ids: Array.isArray(c.project_ids)
        ? c.project_ids.filter((id): id is string => typeof id === 'string').slice(0, 10)
        : [],
      title: typeof c.title === 'string' ? c.title.trim().slice(0, 220) : '',
      text: typeof c.text === 'string' ? c.text.trim().slice(0, 1600) : '',
      status_label: typeof c.status_label === 'string' ? c.status_label.slice(0, 60) : '',
    }))
    .filter((c) => c.entity_id && c.parent_id && (c.title || c.text));

  const startedAt = Date.now();
  if (candidates.length === 0) {
    return {
      provider: AI_PROVIDER,
      model: AI_MODEL_EMBEDDING,
      latency_ms: 0,
      indexed_count: 0,
      hits: [],
    };
  }

  const ai = getGeminiClient();

  const queryRes = await ai.models.embedContent({
    model: AI_MODEL_EMBEDDING,
    contents: [query],
  });
  const queryVec = queryRes.embeddings?.[0]?.values;
  if (!queryVec || queryVec.length === 0) {
    throw new Error('Impossible de calculer le vecteur de recherche.');
  }

  const candidateVecs: Array<number[] | null> = [];
  const BATCH_SIZE = 32;
  for (let i = 0; i < candidates.length; i += BATCH_SIZE) {
    const slice = candidates.slice(i, i + BATCH_SIZE);
    const texts = slice.map((c) => `${c.title}\n${c.text}`.trim());
    const embRes = await ai.models.embedContent({
      model: AI_MODEL_EMBEDDING,
      contents: texts,
    });
    const list = embRes.embeddings ?? [];
    for (let j = 0; j < slice.length; j++) {
      candidateVecs.push(list[j]?.values ?? null);
    }
  }

  const scored: SemanticSearchHit[] = [];
  for (let i = 0; i < candidates.length; i++) {
    const vec = candidateVecs[i];
    if (!vec) continue;
    const sim = cosineSimilarity(queryVec, vec);
    if (sim < 0.35) continue;
    const c = candidates[i];
    const cleanText = c.text.replace(/\s+/g, ' ').trim();
    const snippet = cleanText.length > 200 ? `${cleanText.slice(0, 197)}…` : cleanText;
    scored.push({
      entity_type: c.entity_type,
      entity_id: c.entity_id,
      parent_id: c.parent_id,
      project_ids: c.project_ids,
      title: c.title,
      snippet,
      similarity: Math.round(sim * 1000) / 1000,
      status_label: c.status_label,
    });
  }

  scored.sort((a, b) => b.similarity - a.similarity);

  return {
    provider: AI_PROVIDER,
    model: AI_MODEL_EMBEDDING,
    latency_ms: Date.now() - startedAt,
    indexed_count: candidates.length,
    hits: scored.slice(0, 15),
  };
}
