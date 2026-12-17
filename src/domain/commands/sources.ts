import {
  anchorQuote,
  chunkSourceContent,
  createUuid,
  hashText,
  nowIso,
  validateTextImport,
} from '../invariants';
import type {
  DomainResult,
  ImportJob,
  MemoryDatabase,
  Provenance,
  Source,
  SourceKind,
} from '../types';
import { appendEvent, baseSyncMeta } from './helpers';

export function cmdImportSource(
  db: MemoryDatabase,
  input: {
    title: string;
    kind: SourceKind;
    content: string;
    file_name?: string | null;
    origin_ref?: string | null;
    project_ids?: string[];
  },
): DomainResult<{
  db: MemoryDatabase;
  source: Source;
  importJob: ImportJob;
  duplicateOf: Source | null;
}> {
  const ts = nowIso();
  const validation = validateTextImport(input.content, input.file_name);
  if (!validation.ok) {
    return {
      ok: false,
      error: { code: 'IMPORT_REJECTED', message: validation.message },
    };
  }

  const title = input.title.trim() || input.file_name || 'Source importée';
  const contentHash = hashText(input.content);
  const duplicateOf =
    db.sources.find((s) => !s.deleted_at && s.content_hash === contentHash) ?? null;

  const sourceId = createUuid();
  const source: Source = {
    id: sourceId,
    workspace_id: db.workspace.id,
    kind: input.kind,
    title,
    origin_ref: input.origin_ref?.trim() || input.file_name || null,
    content_hash: contentHash,
    original_content: input.content,
    mime_type: input.file_name?.endsWith('.json')
      ? 'application/json'
      : input.file_name?.endsWith('.md')
        ? 'text/markdown'
        : 'text/plain',
    byte_size: validation.byteSize,
    captured_at: ts,
    ...baseSyncMeta(ts),
  };

  const chunks = chunkSourceContent(sourceId, input.content);
  const uniqueProjectIds = Array.from(new Set(input.project_ids ?? [])).filter((pid) =>
    db.projects.some((p) => p.id === pid && !p.deleted_at),
  );
  const links = uniqueProjectIds.map((pid) => ({
    id: createUuid(),
    workspace_id: db.workspace.id,
    project_id: pid,
    source_id: sourceId,
    linked_at: ts,
    ...baseSyncMeta(ts),
  }));

  const importJob: ImportJob = {
    id: createUuid(),
    workspace_id: db.workspace.id,
    project_id: uniqueProjectIds[0] ?? null,
    source_id: sourceId,
    kind: input.kind,
    file_name: input.file_name ?? null,
    status: 'Completed',
    attempt: 1,
    error_json: null,
    result_json: {
      chunk_count: chunks.length,
      duplicate_of_source_id: duplicateOf?.id ?? null,
    },
    started_at: ts,
    finished_at: ts,
    ...baseSyncMeta(ts),
  };

  const evt = appendEvent(db, {
    project_id: uniqueProjectIds[0] ?? null,
    type: 'ImportCompleted',
    entity_type: 'source',
    entity_id: sourceId,
    payload: { title: source.title, chunk_count: chunks.length, project_ids: uniqueProjectIds },
    occurred_at: ts,
  });

  return {
    ok: true,
    data: {
      db: {
        ...db,
        sources: [source, ...db.sources],
        source_chunks: [...db.source_chunks, ...chunks],
        project_sources: [...links, ...db.project_sources],
        import_jobs: [importJob, ...db.import_jobs],
        events: [evt, ...db.events],
      },
      source,
      importJob,
      duplicateOf,
    },
  };
}

export function cmdToggleSourceProjectLink(
  db: MemoryDatabase,
  input: { source_id: string; project_id: string; linked: boolean },
): DomainResult<MemoryDatabase> {
  const source = db.sources.find((s) => s.id === input.source_id && !s.deleted_at);
  const project = db.projects.find((p) => p.id === input.project_id && !p.deleted_at);
  if (!source || !project) {
    return { ok: false, error: { code: 'NOT_FOUND', message: 'Source ou projet introuvable.' } };
  }
  const ts = nowIso();
  const activeLink = db.project_sources.find(
    (l) => l.source_id === input.source_id && l.project_id === input.project_id && !l.deleted_at,
  );
  if (input.linked && !activeLink) {
    const newLink = {
      id: createUuid(),
      workspace_id: db.workspace.id,
      project_id: input.project_id,
      source_id: input.source_id,
      linked_at: ts,
      ...baseSyncMeta(ts),
    };
    const evt = appendEvent(db, {
      project_id: input.project_id,
      type: 'SourceLinkedToProject',
      entity_type: 'source',
      entity_id: input.source_id,
      payload: { source_title: source.title, project_name: project.name },
      occurred_at: ts,
    });
    return {
      ok: true,
      data: {
        ...db,
        project_sources: [newLink, ...db.project_sources],
        events: [evt, ...db.events],
      },
    };
  }
  if (!input.linked && activeLink) {
    return {
      ok: true,
      data: {
        ...db,
        project_sources: db.project_sources.map((l) =>
          l.id === activeLink.id
            ? { ...l, deleted_at: ts, updated_at: ts, entity_revision: l.entity_revision + 1 }
            : l,
        ),
      },
    };
  }
  return { ok: true, data: db };
}

export function cmdPurgeSource(
  db: MemoryDatabase,
  input: { source_id: string; reason: 'user_request' | 'secret_cleanup' | 'gdpr' },
): DomainResult<MemoryDatabase> {
  const source = db.sources.find((s) => s.id === input.source_id);
  if (!source) {
    return { ok: false, error: { code: 'NOT_FOUND', message: 'Source introuvable.' } };
  }
  const ts = nowIso();
  const evt = appendEvent(db, {
    project_id: null,
    type: 'SourcePurged',
    entity_type: 'source',
    entity_id: source.id,
    payload: { source_id: source.id, reason: input.reason },
    occurred_at: ts,
  });
  return {
    ok: true,
    data: {
      ...db,
      sources: db.sources.filter((s) => s.id !== source.id),
      source_chunks: db.source_chunks.filter((c) => c.source_id !== source.id),
      project_sources: db.project_sources.filter((ps) => ps.source_id !== source.id),
      provenances: db.provenances.map((prov) =>
        prov.source_id === source.id
          ? {
              ...prov,
              source_id: null,
              source_chunk_id: null,
              quote: null,
              char_start: null,
              char_end: null,
              source_purged: true,
              updated_at: ts,
              entity_revision: prov.entity_revision + 1,
            }
          : prov,
      ),
      ai_proposal_source_refs: db.ai_proposal_source_refs.map((ref) =>
        ref.source_id === source.id
          ? {
              ...ref,
              source_id: null,
              source_chunk_id: null,
              quote: null,
              char_start: null,
              char_end: null,
              source_purged: true,
            }
          : ref,
      ),
      events: [evt, ...db.events],
    },
  };
}

export function cmdAddProvenance(
  db: MemoryDatabase,
  input: {
    target_type: Provenance['target_type'];
    target_id: string;
    source_id: string;
    quote: string;
    extraction_method?: 'manual' | 'import';
  },
): DomainResult<{ db: MemoryDatabase; provenance: Provenance }> {
  const source = db.sources.find((s) => s.id === input.source_id && !s.deleted_at);
  if (!source) {
    return {
      ok: false,
      error: { code: 'NOT_FOUND', message: 'Source justificative introuvable.' },
    };
  }
  const chunks = db.source_chunks.filter((c) => c.source_id === source.id);
  let matchedChunkId: string | null = null;
  let anchored: { char_start: number; char_end: number; exact_quote: string } | null = null;

  if (input.quote.trim().length > 0) {
    for (const chunk of chunks) {
      const hit = anchorQuote(chunk.content, input.quote);
      if (hit) {
        matchedChunkId = chunk.id;
        anchored = hit;
        break;
      }
    }
    if (!anchored) {
      const fullHit = anchorQuote(source.original_content, input.quote);
      if (!fullHit) {
        return {
          ok: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: "L'extrait cité n'a pas été retrouvé dans le texte exact de la source.",
          },
        };
      }
      anchored = fullHit;
    }
  }

  const ts = nowIso();
  const provenance: Provenance = {
    id: createUuid(),
    workspace_id: db.workspace.id,
    target_type: input.target_type,
    target_id: input.target_id,
    source_id: source.id,
    source_chunk_id: matchedChunkId,
    quote: anchored?.exact_quote ?? null,
    char_start: anchored?.char_start ?? null,
    char_end: anchored?.char_end ?? null,
    captured_at: ts,
    extraction_method: input.extraction_method ?? 'manual',
    provider: null,
    model: null,
    proposal_id: null,
    source_purged: false,
    ...baseSyncMeta(ts),
  };

  return {
    ok: true,
    data: {
      db: { ...db, provenances: [provenance, ...db.provenances] },
      provenance,
    },
  };
}
