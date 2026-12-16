import {
  anchorQuote,
  canTransitionDecision,
  canTransitionKnowledge,
  canTransitionProject,
  canTransitionQuestion,
  chunkSourceContent,
  createUuid,
  hashText,
  isHumanActor,
  normalizeForSearch,
  nowIso,
  validateTextImport,
  wouldCreateSupersedesCycle,
} from './invariants';
import type {
  AIProposal,
  AIProposalContent,
  AIProposalSourceRef,
  AIProposalStatus,
  AIProposalTaskType,
  Decision,
  DecisionStatus,
  Document,
  DocumentVersion,
  DomainEvent,
  DomainResult,
  ExportV1,
  ImportJob,
  KnowledgeCategory,
  KnowledgeItem,
  KnowledgeStatus,
  MemoryDatabase,
  OpenQuestion,
  OpenQuestionStatus,
  Project,
  ProjectStatus,
  Provenance,
  Relation,
  RelationType,
  SearchHit,
  Snapshot,
  Source,
  SourceKind,
} from './types';
import { KNOWLEDGE_CATEGORY_LABELS, RELATION_TYPE_LABELS } from './types';

const HUMAN_ACTOR = 'user:local';

function baseSyncMeta(ts: string) {
  return {
    created_at: ts,
    updated_at: ts,
    deleted_at: null,
    entity_revision: 1,
    aggregate_revision: 1,
    origin_device_id: null,
  };
}

function appendEvent(
  db: MemoryDatabase,
  params: {
    project_id: string | null;
    type: string;
    entity_type?: DomainEvent['entity_type'];
    entity_id?: string | null;
    payload?: Record<string, unknown>;
    occurred_at?: string;
  },
): DomainEvent {
  const evt: DomainEvent = {
    id: createUuid(),
    workspace_id: db.workspace.id,
    project_id: params.project_id,
    type: params.type,
    entity_type: params.entity_type ?? null,
    entity_id: params.entity_id ?? null,
    payload_json: { schema_version: 1, ...(params.payload ?? {}) },
    occurred_at: params.occurred_at ?? nowIso(),
    origin_device_id: null,
  };
  return evt;
}

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------
export function cmdCreateProject(
  db: MemoryDatabase,
  input: { name: string; description?: string; objective?: string; phase?: string },
): DomainResult<{ db: MemoryDatabase; project: Project }> {
  const name = input.name.trim();
  if (!name) {
    return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'Le nom du projet est obligatoire.' } };
  }
  const ts = nowIso();
  const project: Project = {
    id: createUuid(),
    workspace_id: db.workspace.id,
    name,
    description: input.description?.trim() || null,
    objective: input.objective?.trim() || null,
    status: 'Active',
    phase: input.phase?.trim() || 'Cadrage',
    summary: null,
    ...baseSyncMeta(ts),
  };
  const evt = appendEvent(db, {
    project_id: project.id,
    type: 'ProjectCreated',
    entity_type: 'project',
    entity_id: project.id,
    payload: { name: project.name, objective: project.objective },
    occurred_at: ts,
  });
  return {
    ok: true,
    data: {
      db: { ...db, projects: [project, ...db.projects], events: [evt, ...db.events] },
      project,
    },
  };
}

export function cmdUpdateProject(
  db: MemoryDatabase,
  input: {
    project_id: string;
    name?: string;
    description?: string | null;
    objective?: string | null;
    phase?: string | null;
    summary?: string | null;
    status?: ProjectStatus;
  },
): DomainResult<{ db: MemoryDatabase; project: Project }> {
  const existing = db.projects.find((p) => p.id === input.project_id && !p.deleted_at);
  if (!existing) {
    return { ok: false, error: { code: 'NOT_FOUND', message: 'Projet introuvable.' } };
  }
  const nextStatus = input.status ?? existing.status;
  if (!canTransitionProject(existing.status, nextStatus)) {
    return {
      ok: false,
      error: {
        code: 'INVARIANT_VIOLATION',
        message: `Transition de statut projet interdite (${existing.status} → ${nextStatus}).`,
      },
    };
  }
  if (existing.status === 'Archived' && nextStatus === 'Archived') {
    return {
      ok: false,
      error: {
        code: 'INVARIANT_VIOLATION',
        message: 'Un projet archivé est en lecture seule. Désarchivez-le avant de le modifier.',
      },
    };
  }
  const nextName = input.name !== undefined ? input.name.trim() : existing.name;
  if (!nextName) {
    return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'Le nom du projet ne peut pas être vide.' } };
  }
  const ts = nowIso();
  const updated: Project = {
    ...existing,
    name: nextName,
    description: input.description !== undefined ? input.description : existing.description,
    objective: input.objective !== undefined ? input.objective : existing.objective,
    phase: input.phase !== undefined ? input.phase : existing.phase,
    summary: input.summary !== undefined ? input.summary : existing.summary,
    status: nextStatus,
    updated_at: ts,
    entity_revision: existing.entity_revision + 1,
    aggregate_revision: existing.aggregate_revision + 1,
  };
  const newEvents: DomainEvent[] = [];
  if (existing.phase !== updated.phase) {
    newEvents.push(
      appendEvent(db, {
        project_id: updated.id,
        type: 'ProjectPhaseChanged',
        entity_type: 'project',
        entity_id: updated.id,
        payload: { previous_phase: existing.phase, new_phase: updated.phase },
        occurred_at: ts,
      }),
    );
  }
  if (existing.status !== updated.status && (updated.status === 'Archived' || existing.status === 'Archived')) {
    newEvents.push(
      appendEvent(db, {
        project_id: updated.id,
        type: updated.status === 'Archived' ? 'ProjectArchived' : 'ProjectUnarchived',
        entity_type: 'project',
        entity_id: updated.id,
        occurred_at: ts,
      }),
    );
  }
  return {
    ok: true,
    data: {
      db: {
        ...db,
        projects: db.projects.map((p) => (p.id === updated.id ? updated : p)),
        events: [...newEvents, ...db.events],
      },
      project: updated,
    },
  };
}

// ---------------------------------------------------------------------------
// Sources, Multi-Project Linking & Physical Purge
// ---------------------------------------------------------------------------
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
    const failedJob: ImportJob = {
      id: createUuid(),
      workspace_id: db.workspace.id,
      project_id: input.project_ids?.[0] ?? null,
      source_id: null,
      kind: input.kind,
      file_name: input.file_name ?? null,
      status: 'Failed',
      attempt: 1,
      error_json: { code: 'IMPORT_REJECTED', message: validation.message },
      result_json: null,
      started_at: ts,
      finished_at: ts,
      ...baseSyncMeta(ts),
    };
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

// ---------------------------------------------------------------------------
// Provenance (Deterministic Anchoring)
// ---------------------------------------------------------------------------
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
    return { ok: false, error: { code: 'NOT_FOUND', message: 'Source justificative introuvable.' } };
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

// ---------------------------------------------------------------------------
// Decisions (Revision History + Supersede Composite)
// ---------------------------------------------------------------------------
export function cmdCreateDecision(
  db: MemoryDatabase,
  input: {
    project_id: string;
    question: string;
    context?: string;
    choice: string;
    reasoning?: string;
    alternatives?: string[];
    consequences?: string[];
    status?: 'Proposed' | 'Validated';
    actor?: string;
    source_id?: string | null;
    quote?: string;
  },
): DomainResult<{ db: MemoryDatabase; decision: Decision }> {
  const actor = input.actor ?? HUMAN_ACTOR;
  const status = input.status ?? 'Proposed';
  if (status === 'Validated' && !isHumanActor(actor)) {
    return {
      ok: false,
      error: { code: 'INVARIANT_VIOLATION', message: 'Seul un utilisateur humain peut valider une décision.' },
    };
  }
  const question = input.question.trim();
  const choice = input.choice.trim();
  if (!question || !choice) {
    return {
      ok: false,
      error: { code: 'VALIDATION_ERROR', message: 'La question et le choix retenu sont obligatoires.' },
    };
  }
  const project = db.projects.find((p) => p.id === input.project_id && !p.deleted_at);
  if (!project || project.status === 'Archived') {
    return {
      ok: false,
      error: { code: 'INVARIANT_VIOLATION', message: 'Projet introuvable ou archivé (lecture seule).' },
    };
  }

  const ts = nowIso();
  const decision: Decision = {
    id: createUuid(),
    project_id: project.id,
    question,
    context: input.context?.trim() || null,
    choice,
    reasoning: input.reasoning?.trim() || null,
    alternatives: (input.alternatives ?? []).map((s) => s.trim()).filter(Boolean),
    consequences: (input.consequences ?? []).map((s) => s.trim()).filter(Boolean),
    status,
    validated_at: status === 'Validated' ? ts : null,
    validated_by: status === 'Validated' ? actor : null,
    ...baseSyncMeta(ts),
  };

  const revision = {
    id: createUuid(),
    decision_id: decision.id,
    revision_number: 1,
    snapshot_json: {
      question: decision.question,
      context: decision.context,
      choice: decision.choice,
      reasoning: decision.reasoning,
      alternatives: decision.alternatives,
      consequences: decision.consequences,
      status: decision.status,
    },
    change_reason: status === 'Validated' ? 'Création et validation humaine' : 'Création initiale',
    changed_by: actor,
    created_at: ts,
    origin_device_id: null,
  };

  const evt = appendEvent(db, {
    project_id: project.id,
    type: status === 'Validated' ? 'DecisionValidated' : 'DecisionCreated',
    entity_type: 'decision',
    entity_id: decision.id,
    payload: { decision_id: decision.id, question: decision.question, revision_number: 1, actor },
    occurred_at: ts,
  });

  let nextDb: MemoryDatabase = {
    ...db,
    decisions: [decision, ...db.decisions],
    decision_revisions: [revision, ...db.decision_revisions],
    events: [evt, ...db.events],
  };

  if (input.source_id) {
    const provRes = cmdAddProvenance(nextDb, {
      target_type: 'decision',
      target_id: decision.id,
      source_id: input.source_id,
      quote: input.quote ?? '',
    });
    if (!provRes.ok) return provRes;
    nextDb = provRes.data.db;
  }

  return { ok: true, data: { db: nextDb, decision } };
}

export function cmdValidateDecision(
  db: MemoryDatabase,
  input: { decision_id: string; actor?: string },
): DomainResult<MemoryDatabase> {
  const actor = input.actor ?? HUMAN_ACTOR;
  if (!isHumanActor(actor)) {
    return {
      ok: false,
      error: { code: 'INVARIANT_VIOLATION', message: 'Validation réservée à un acteur humain.' },
    };
  }
  const existing = db.decisions.find((d) => d.id === input.decision_id && !d.deleted_at);
  if (!existing) {
    return { ok: false, error: { code: 'NOT_FOUND', message: 'Décision introuvable.' } };
  }
  if (!canTransitionDecision(existing.status, 'Validated')) {
    return {
      ok: false,
      error: { code: 'INVARIANT_VIOLATION', message: `Impossible de valider depuis le statut ${existing.status}.` },
    };
  }
  const ts = nowIso();
  const nextRevNum = existing.entity_revision + 1;
  const updated: Decision = {
    ...existing,
    status: 'Validated',
    validated_at: ts,
    validated_by: actor,
    updated_at: ts,
    entity_revision: nextRevNum,
    aggregate_revision: existing.aggregate_revision + 1,
  };
  const rev = {
    id: createUuid(),
    decision_id: updated.id,
    revision_number: nextRevNum,
    snapshot_json: {
      question: updated.question,
      context: updated.context,
      choice: updated.choice,
      reasoning: updated.reasoning,
      alternatives: updated.alternatives,
      consequences: updated.consequences,
      status: updated.status,
    },
    change_reason: 'Validation explicite',
    changed_by: actor,
    created_at: ts,
    origin_device_id: null,
  };
  const evt = appendEvent(db, {
    project_id: updated.project_id,
    type: 'DecisionValidated',
    entity_type: 'decision',
    entity_id: updated.id,
    payload: { decision_id: updated.id, question: updated.question, revision_number: nextRevNum, actor },
    occurred_at: ts,
  });
  return {
    ok: true,
    data: {
      ...db,
      decisions: db.decisions.map((d) => (d.id === updated.id ? updated : d)),
      decision_revisions: [rev, ...db.decision_revisions],
      events: [evt, ...db.events],
    },
  };
}

export function cmdUpdateDecision(
  db: MemoryDatabase,
  input: {
    decision_id: string;
    question: string;
    context: string | null;
    choice: string;
    reasoning: string | null;
    alternatives: string[];
    consequences: string[];
    change_reason: string;
  },
): DomainResult<MemoryDatabase> {
  const existing = db.decisions.find((d) => d.id === input.decision_id && !d.deleted_at);
  if (!existing) return { ok: false, error: { code: 'NOT_FOUND', message: 'Décision introuvable.' } };
  if (!input.question.trim() || !input.choice.trim()) {
    return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'Question et choix sont obligatoires.' } };
  }
  const ts = nowIso();
  const nextRevNum = existing.entity_revision + 1;
  const updated: Decision = {
    ...existing,
    question: input.question.trim(),
    context: input.context?.trim() || null,
    choice: input.choice.trim(),
    reasoning: input.reasoning?.trim() || null,
    alternatives: input.alternatives.map((s) => s.trim()).filter(Boolean),
    consequences: input.consequences.map((s) => s.trim()).filter(Boolean),
    updated_at: ts,
    entity_revision: nextRevNum,
    aggregate_revision: existing.aggregate_revision + 1,
  };
  const rev = {
    id: createUuid(),
    decision_id: updated.id,
    revision_number: nextRevNum,
    snapshot_json: {
      question: updated.question,
      context: updated.context,
      choice: updated.choice,
      reasoning: updated.reasoning,
      alternatives: updated.alternatives,
      consequences: updated.consequences,
      status: updated.status,
    },
    change_reason: input.change_reason.trim() || 'Mise à jour révisée',
    changed_by: HUMAN_ACTOR,
    created_at: ts,
    origin_device_id: null,
  };
  const evt = appendEvent(db, {
    project_id: updated.project_id,
    type: 'DecisionUpdated',
    entity_type: 'decision',
    entity_id: updated.id,
    payload: { decision_id: updated.id, revision_number: nextRevNum, reason: rev.change_reason },
    occurred_at: ts,
  });
  return {
    ok: true,
    data: {
      ...db,
      decisions: db.decisions.map((d) => (d.id === updated.id ? updated : d)),
      decision_revisions: [rev, ...db.decision_revisions],
      events: [evt, ...db.events],
    },
  };
}

export function cmdTransitionDecisionStatus(
  db: MemoryDatabase,
  input: { decision_id: string; status: DecisionStatus },
): DomainResult<MemoryDatabase> {
  const existing = db.decisions.find((d) => d.id === input.decision_id && !d.deleted_at);
  if (!existing) return { ok: false, error: { code: 'NOT_FOUND', message: 'Décision introuvable.' } };
  if (!canTransitionDecision(existing.status, input.status)) {
    return {
      ok: false,
      error: {
        code: 'INVARIANT_VIOLATION',
        message: `Transition interdite : ${existing.status} → ${input.status}.`,
      },
    };
  }
  const ts = nowIso();
  const nextRevNum = existing.entity_revision + 1;
  const updated: Decision = {
    ...existing,
    status: input.status,
    updated_at: ts,
    entity_revision: nextRevNum,
    aggregate_revision: existing.aggregate_revision + 1,
  };
  const rev = {
    id: createUuid(),
    decision_id: updated.id,
    revision_number: nextRevNum,
    snapshot_json: {
      question: updated.question,
      context: updated.context,
      choice: updated.choice,
      reasoning: updated.reasoning,
      alternatives: updated.alternatives,
      consequences: updated.consequences,
      status: updated.status,
    },
    change_reason: `Passage en statut ${input.status}`,
    changed_by: HUMAN_ACTOR,
    created_at: ts,
    origin_device_id: null,
  };
  return {
    ok: true,
    data: {
      ...db,
      decisions: db.decisions.map((d) => (d.id === updated.id ? updated : d)),
      decision_revisions: [rev, ...db.decision_revisions],
    },
  };
}

export function cmdSupersedeDecision(
  db: MemoryDatabase,
  input: {
    old_decision_id: string;
    question: string;
    context?: string;
    choice: string;
    reasoning?: string;
    alternatives?: string[];
    consequences?: string[];
  },
): DomainResult<{ db: MemoryDatabase; newDecision: Decision }> {
  const oldDec = db.decisions.find((d) => d.id === input.old_decision_id && !d.deleted_at);
  if (!oldDec) return { ok: false, error: { code: 'NOT_FOUND', message: 'Décision à remplacer introuvable.' } };
  if (!canTransitionDecision(oldDec.status, 'Superseded')) {
    return {
      ok: false,
      error: {
        code: 'INVARIANT_VIOLATION',
        message: 'Seule une décision validée peut être remplacée.',
      },
    };
  }
  if (!input.question.trim() || !input.choice.trim()) {
    return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'Question et choix obligatoires.' } };
  }

  const ts = nowIso();
  const newId = createUuid();
  if (wouldCreateSupersedesCycle(db.relations, newId, oldDec.id)) {
    return {
      ok: false,
      error: { code: 'INVARIANT_VIOLATION', message: 'Cycle détecté dans la chaîne de remplacement.' },
    };
  }

  const newDecision: Decision = {
    id: newId,
    project_id: oldDec.project_id,
    question: input.question.trim(),
    context: input.context?.trim() || oldDec.context,
    choice: input.choice.trim(),
    reasoning: input.reasoning?.trim() || null,
    alternatives: (input.alternatives ?? []).map((s) => s.trim()).filter(Boolean),
    consequences: (input.consequences ?? []).map((s) => s.trim()).filter(Boolean),
    status: 'Validated',
    validated_at: ts,
    validated_by: HUMAN_ACTOR,
    ...baseSyncMeta(ts),
  };

  const oldNextRev = oldDec.entity_revision + 1;
  const oldUpdated: Decision = {
    ...oldDec,
    status: 'Superseded',
    updated_at: ts,
    entity_revision: oldNextRev,
    aggregate_revision: oldDec.aggregate_revision + 1,
  };

  const newRev = {
    id: createUuid(),
    decision_id: newId,
    revision_number: 1,
    snapshot_json: {
      question: newDecision.question,
      context: newDecision.context,
      choice: newDecision.choice,
      reasoning: newDecision.reasoning,
      alternatives: newDecision.alternatives,
      consequences: newDecision.consequences,
      status: newDecision.status,
    },
    change_reason: `Remplace la décision "${oldDec.question}"`,
    changed_by: HUMAN_ACTOR,
    created_at: ts,
    origin_device_id: null,
  };

  const oldRev = {
    id: createUuid(),
    decision_id: oldDec.id,
    revision_number: oldNextRev,
    snapshot_json: {
      question: oldUpdated.question,
      context: oldUpdated.context,
      choice: oldUpdated.choice,
      reasoning: oldUpdated.reasoning,
      alternatives: oldUpdated.alternatives,
      consequences: oldUpdated.consequences,
      status: oldUpdated.status,
    },
    change_reason: `Remplacée par "${newDecision.choice}"`,
    changed_by: HUMAN_ACTOR,
    created_at: ts,
    origin_device_id: null,
  };

  const rel: Relation = {
    id: createUuid(),
    workspace_id: db.workspace.id,
    from_type: 'decision',
    from_id: newId,
    to_type: 'decision',
    to_id: oldDec.id,
    type: 'supersedes',
    ...baseSyncMeta(ts),
  };

  const evt = appendEvent(db, {
    project_id: oldDec.project_id,
    type: 'DecisionSuperseded',
    entity_type: 'decision',
    entity_id: newId,
    payload: {
      old_decision_id: oldDec.id,
      new_decision_id: newId,
      relation_id: rel.id,
      old_choice: oldDec.choice,
      new_choice: newDecision.choice,
    },
    occurred_at: ts,
  });

  return {
    ok: true,
    data: {
      db: {
        ...db,
        decisions: [newDecision, ...db.decisions.map((d) => (d.id === oldDec.id ? oldUpdated : d))],
        decision_revisions: [newRev, oldRev, ...db.decision_revisions],
        relations: [rel, ...db.relations],
        events: [evt, ...db.events],
      },
      newDecision,
    },
  };
}

// ---------------------------------------------------------------------------
// Knowledge Items
// ---------------------------------------------------------------------------
export function cmdCreateKnowledgeItem(
  db: MemoryDatabase,
  input: {
    project_id: string;
    category: KnowledgeCategory;
    title: string;
    body: string;
    status?: 'Proposed' | 'Confirmed';
    source_id?: string | null;
    quote?: string;
  },
): DomainResult<{ db: MemoryDatabase; item: KnowledgeItem }> {
  if (!input.title.trim() || !input.body.trim()) {
    return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'Titre et contenu obligatoires.' } };
  }
  const ts = nowIso();
  const status = input.status ?? 'Confirmed';
  const item: KnowledgeItem = {
    id: createUuid(),
    project_id: input.project_id,
    category: input.category,
    title: input.title.trim(),
    body: input.body.trim(),
    status,
    ...baseSyncMeta(ts),
  };
  const rev = {
    id: createUuid(),
    knowledge_item_id: item.id,
    revision_number: 1,
    snapshot_json: {
      category: item.category,
      title: item.title,
      body: item.body,
      status: item.status,
    },
    change_reason: status === 'Confirmed' ? 'Création confirmée' : 'Proposition initiale',
    changed_by: HUMAN_ACTOR,
    created_at: ts,
    origin_device_id: null,
  };
  const evt = appendEvent(db, {
    project_id: item.project_id,
    type: status === 'Confirmed' ? 'KnowledgeConfirmed' : 'KnowledgeCreated',
    entity_type: 'knowledge_item',
    entity_id: item.id,
    payload: { title: item.title, category: item.category },
    occurred_at: ts,
  });

  let nextDb: MemoryDatabase = {
    ...db,
    knowledge_items: [item, ...db.knowledge_items],
    knowledge_item_revisions: [rev, ...db.knowledge_item_revisions],
    events: [evt, ...db.events],
  };

  if (input.source_id) {
    const provRes = cmdAddProvenance(nextDb, {
      target_type: 'knowledge_item',
      target_id: item.id,
      source_id: input.source_id,
      quote: input.quote ?? '',
    });
    if (!provRes.ok) return provRes;
    nextDb = provRes.data.db;
  }

  return { ok: true, data: { db: nextDb, item } };
}

export function cmdTransitionKnowledgeStatus(
  db: MemoryDatabase,
  input: { item_id: string; status: KnowledgeStatus },
): DomainResult<MemoryDatabase> {
  const existing = db.knowledge_items.find((k) => k.id === input.item_id && !k.deleted_at);
  if (!existing) return { ok: false, error: { code: 'NOT_FOUND', message: 'Connaissance introuvable.' } };
  if (!canTransitionKnowledge(existing.status, input.status)) {
    return {
      ok: false,
      error: {
        code: 'INVARIANT_VIOLATION',
        message: `Transition interdite (${existing.status} → ${input.status}).`,
      },
    };
  }
  const ts = nowIso();
  const nextRev = existing.entity_revision + 1;
  const updated: KnowledgeItem = {
    ...existing,
    status: input.status,
    updated_at: ts,
    entity_revision: nextRev,
    aggregate_revision: existing.aggregate_revision + 1,
  };
  const rev = {
    id: createUuid(),
    knowledge_item_id: updated.id,
    revision_number: nextRev,
    snapshot_json: {
      category: updated.category,
      title: updated.title,
      body: updated.body,
      status: updated.status,
    },
    change_reason: `Passage en statut ${input.status}`,
    changed_by: HUMAN_ACTOR,
    created_at: ts,
    origin_device_id: null,
  };
  const evt = appendEvent(db, {
    project_id: updated.project_id,
    type: input.status === 'Confirmed' ? 'KnowledgeConfirmed' : 'KnowledgeUpdated',
    entity_type: 'knowledge_item',
    entity_id: updated.id,
    payload: { title: updated.title, status: input.status },
    occurred_at: ts,
  });
  return {
    ok: true,
    data: {
      ...db,
      knowledge_items: db.knowledge_items.map((k) => (k.id === updated.id ? updated : k)),
      knowledge_item_revisions: [rev, ...db.knowledge_item_revisions],
      events: [evt, ...db.events],
    },
  };
}

// ---------------------------------------------------------------------------
// Open Questions
// ---------------------------------------------------------------------------
export function cmdCreateOpenQuestion(
  db: MemoryDatabase,
  input: { project_id: string; question: string; context?: string; source_id?: string | null; quote?: string },
): DomainResult<{ db: MemoryDatabase; question: OpenQuestion }> {
  if (!input.question.trim()) {
    return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'La question est obligatoire.' } };
  }
  const ts = nowIso();
  const q: OpenQuestion = {
    id: createUuid(),
    project_id: input.project_id,
    question: input.question.trim(),
    context: input.context?.trim() || null,
    status: 'Open',
    resolved_by_entity_type: null,
    resolved_by_entity_id: null,
    ...baseSyncMeta(ts),
  };
  const evt = appendEvent(db, {
    project_id: q.project_id,
    type: 'OpenQuestionCreated',
    entity_type: 'open_question',
    entity_id: q.id,
    payload: { question: q.question },
    occurred_at: ts,
  });
  let nextDb: MemoryDatabase = {
    ...db,
    open_questions: [q, ...db.open_questions],
    events: [evt, ...db.events],
  };
  if (input.source_id) {
    const provRes = cmdAddProvenance(nextDb, {
      target_type: 'open_question',
      target_id: q.id,
      source_id: input.source_id,
      quote: input.quote ?? '',
    });
    if (!provRes.ok) return provRes;
    nextDb = provRes.data.db;
  }
  return { ok: true, data: { db: nextDb, question: q } };
}

export function cmdTransitionOpenQuestion(
  db: MemoryDatabase,
  input: {
    question_id: string;
    status: OpenQuestionStatus;
    resolved_by_entity_type?: 'decision' | 'knowledge_item' | 'document' | null;
    resolved_by_entity_id?: string | null;
  },
): DomainResult<MemoryDatabase> {
  const existing = db.open_questions.find((q) => q.id === input.question_id && !q.deleted_at);
  if (!existing) return { ok: false, error: { code: 'NOT_FOUND', message: 'Question introuvable.' } };
  if (!canTransitionQuestion(existing.status, input.status)) {
    return {
      ok: false,
      error: {
        code: 'INVARIANT_VIOLATION',
        message: `Transition interdite (${existing.status} → ${input.status}).`,
      },
    };
  }
  const ts = nowIso();
  const updated: OpenQuestion = {
    ...existing,
    status: input.status,
    resolved_by_entity_type:
      input.status === 'Answered' ? (input.resolved_by_entity_type ?? null) : null,
    resolved_by_entity_id:
      input.status === 'Answered' ? (input.resolved_by_entity_id ?? null) : null,
    updated_at: ts,
    entity_revision: existing.entity_revision + 1,
    aggregate_revision: existing.aggregate_revision + 1,
  };
  const newRelations: Relation[] = [];
  if (input.status === 'Answered' && updated.resolved_by_entity_type && updated.resolved_by_entity_id) {
    newRelations.push({
      id: createUuid(),
      workspace_id: db.workspace.id,
      from_type: updated.resolved_by_entity_type,
      from_id: updated.resolved_by_entity_id,
      to_type: 'open_question',
      to_id: updated.id,
      type: 'resolves',
      ...baseSyncMeta(ts),
    });
  }
  const newEvents: DomainEvent[] = [];
  if (input.status === 'Answered') {
    newEvents.push(
      appendEvent(db, {
        project_id: updated.project_id,
        type: 'OpenQuestionResolved',
        entity_type: 'open_question',
        entity_id: updated.id,
        payload: {
          question: updated.question,
          resolved_by_entity_id: updated.resolved_by_entity_id,
        },
        occurred_at: ts,
      }),
    );
  }
  return {
    ok: true,
    data: {
      ...db,
      open_questions: db.open_questions.map((q) => (q.id === updated.id ? updated : q)),
      relations: [...newRelations, ...db.relations],
      events: [...newEvents, ...db.events],
    },
  };
}

// ---------------------------------------------------------------------------
// Documents & Immutable Versions
// ---------------------------------------------------------------------------
export function cmdCreateDocumentDraft(
  db: MemoryDatabase,
  input: { project_id: string; document_id?: string; title?: string; content: string },
): DomainResult<{ db: MemoryDatabase; document: Document; version: DocumentVersion }> {
  const ts = nowIso();
  let doc = input.document_id
    ? db.documents.find((d) => d.id === input.document_id && !d.deleted_at)
    : undefined;
  let isNewDoc = false;

  if (!doc) {
    const title = input.title?.trim();
    if (!title) {
      return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'Le titre du document est obligatoire.' } };
    }
    doc = {
      id: createUuid(),
      project_id: input.project_id,
      title,
      current_version_id: null,
      ...baseSyncMeta(ts),
    };
    isNewDoc = true;
  }

  const existingVersions = db.document_versions.filter((v) => v.document_id === doc!.id);
  const nextVersionNum =
    existingVersions.length > 0 ? Math.max(...existingVersions.map((v) => v.version_number)) + 1 : 1;

  const version: DocumentVersion = {
    id: createUuid(),
    document_id: doc.id,
    version_number: nextVersionNum,
    content: input.content,
    content_hash: hashText(input.content),
    status: 'Draft',
    created_by: HUMAN_ACTOR,
    ...baseSyncMeta(ts),
  };

  return {
    ok: true,
    data: {
      db: {
        ...db,
        documents: isNewDoc ? [doc, ...db.documents] : db.documents,
        document_versions: [version, ...db.document_versions],
      },
      document: doc,
      version,
    },
  };
}

export function cmdUpdateDocumentDraft(
  db: MemoryDatabase,
  input: { version_id: string; content: string },
): DomainResult<MemoryDatabase> {
  const ver = db.document_versions.find((v) => v.id === input.version_id && !v.deleted_at);
  if (!ver) return { ok: false, error: { code: 'NOT_FOUND', message: 'Version introuvable.' } };
  if (ver.status !== 'Draft') {
    return {
      ok: false,
      error: {
        code: 'INVARIANT_VIOLATION',
        message: 'Une version publiée est immuable. Créez un nouveau brouillon pour modifier le document.',
      },
    };
  }
  const ts = nowIso();
  return {
    ok: true,
    data: {
      ...db,
      document_versions: db.document_versions.map((v) =>
        v.id === ver.id
          ? {
              ...v,
              content: input.content,
              content_hash: hashText(input.content),
              updated_at: ts,
              entity_revision: v.entity_revision + 1,
            }
          : v,
      ),
    },
  };
}

export function cmdPublishDocumentVersion(
  db: MemoryDatabase,
  input: { version_id: string },
): DomainResult<MemoryDatabase> {
  const target = db.document_versions.find((v) => v.id === input.version_id && !v.deleted_at);
  if (!target) return { ok: false, error: { code: 'NOT_FOUND', message: 'Version introuvable.' } };
  if (target.status !== 'Draft') {
    return {
      ok: false,
      error: { code: 'INVARIANT_VIOLATION', message: 'Seul un brouillon peut être publié.' },
    };
  }
  const doc = db.documents.find((d) => d.id === target.document_id && !d.deleted_at);
  if (!doc) return { ok: false, error: { code: 'NOT_FOUND', message: 'Document introuvable.' } };

  const ts = nowIso();
  const prevActive = db.document_versions.find(
    (v) => v.document_id === doc.id && v.status === 'Active' && !v.deleted_at,
  );

  const nextVersions = db.document_versions.map((v) => {
    if (prevActive && v.id === prevActive.id) {
      return {
        ...v,
        status: 'Superseded' as const,
        updated_at: ts,
        entity_revision: v.entity_revision + 1,
        aggregate_revision: v.aggregate_revision + 1,
      };
    }
    if (v.id === target.id) {
      return {
        ...v,
        status: 'Active' as const,
        updated_at: ts,
        entity_revision: v.entity_revision + 1,
        aggregate_revision: v.aggregate_revision + 1,
      };
    }
    return v;
  });

  const nextDocs = db.documents.map((d) =>
    d.id === doc.id
      ? {
          ...d,
          current_version_id: target.id,
          updated_at: ts,
          entity_revision: d.entity_revision + 1,
          aggregate_revision: d.aggregate_revision + 1,
        }
      : d,
  );

  const evt = appendEvent(db, {
    project_id: doc.project_id,
    type: 'DocumentVersionPublished',
    entity_type: 'document',
    entity_id: doc.id,
    payload: {
      document_id: doc.id,
      title: doc.title,
      version_id: target.id,
      version_number: target.version_number,
      superseded_version_id: prevActive?.id ?? null,
    },
    occurred_at: ts,
  });

  return {
    ok: true,
    data: {
      ...db,
      documents: nextDocs,
      document_versions: nextVersions,
      events: [evt, ...db.events],
    },
  };
}

// ---------------------------------------------------------------------------
// Snapshots (Immutable Project Resume Freeze)
// ---------------------------------------------------------------------------
export function cmdCreateSnapshot(
  db: MemoryDatabase,
  input: { project_id: string; label?: string },
): DomainResult<{ db: MemoryDatabase; snapshot: Snapshot }> {
  const project = db.projects.find((p) => p.id === input.project_id && !p.deleted_at);
  if (!project) return { ok: false, error: { code: 'NOT_FOUND', message: 'Projet introuvable.' } };
  const ts = nowIso();
  const validatedDecisions = db.decisions.filter(
    (d) => d.project_id === project.id && !d.deleted_at && d.status === 'Validated',
  );
  const confirmedKnowledge = db.knowledge_items.filter(
    (k) => k.project_id === project.id && !k.deleted_at && k.status === 'Confirmed',
  );
  const openQuestions = db.open_questions.filter(
    (q) => q.project_id === project.id && !q.deleted_at && q.status === 'Open',
  );
  const activeDocs = db.documents
    .filter((d) => d.project_id === project.id && !d.deleted_at && d.current_version_id)
    .map((d) => {
      const ver = db.document_versions.find((v) => v.id === d.current_version_id);
      return { id: d.id, title: d.title, version_number: ver?.version_number ?? 1 };
    });
  const linkedSourceIds = db.project_sources
    .filter((ps) => ps.project_id === project.id && !ps.deleted_at)
    .map((ps) => ps.source_id);

  const snapshot: Snapshot = {
    id: createUuid(),
    project_id: project.id,
    label:
      input.label?.trim() ||
      `Reprise du ${new Date(ts).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })}`,
    content_json: {
      generated_at: ts,
      objective: project.objective,
      phase: project.phase,
      status: project.status,
      summary: project.summary,
      validated_decisions: validatedDecisions.map((d) => ({
        id: d.id,
        question: d.question,
        choice: d.choice,
      })),
      confirmed_knowledge: confirmedKnowledge
        .filter((k) => k.category !== 'hypothesis' && k.category !== 'risk')
        .map((k) => ({ id: k.id, category: k.category, title: k.title, body: k.body })),
      hypotheses: confirmedKnowledge
        .filter((k) => k.category === 'hypothesis')
        .map((k) => ({ id: k.id, title: k.title, body: k.body })),
      risks: confirmedKnowledge
        .filter((k) => k.category === 'risk')
        .map((k) => ({ id: k.id, title: k.title, body: k.body })),
      open_questions: openQuestions.map((q) => ({ id: q.id, question: q.question })),
      active_documents: activeDocs,
      source_ids: linkedSourceIds,
    },
    created_at: ts,
    origin_device_id: null,
  };

  const evt = appendEvent(db, {
    project_id: project.id,
    type: 'SnapshotCreated',
    entity_type: 'snapshot',
    entity_id: snapshot.id,
    payload: { label: snapshot.label },
    occurred_at: ts,
  });

  return {
    ok: true,
    data: {
      db: { ...db, snapshots: [snapshot, ...db.snapshots], events: [evt, ...db.events] },
      snapshot,
    },
  };
}

// ---------------------------------------------------------------------------
// Local Full-Text Search (FTS5-equivalent diacritic-insensitive search + multi-project join)
// ---------------------------------------------------------------------------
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
        break; // 1 top chunk per source for crisp results
      }
    }
  }

  return hits.sort((a, b) => b.score - a.score);
}

// ---------------------------------------------------------------------------
// AI Proposals (Phase 2 — Immutable Proposals + Explicit Human Validation)
// ---------------------------------------------------------------------------
export function cmdRecordAIProposals(
  db: MemoryDatabase,
  input: {
    source_id: string;
    project_id: string | null;
    provider: string;
    model: string;
    prompt_version: string;
    generated_at: string;
    items: Array<{
      task_type: AIProposalTaskType;
      content: AIProposalContent;
      source_refs: Array<{
        source_id: string;
        chunk_id: string;
        quote: string;
      }>;
    }>;
  },
): DomainResult<{ db: MemoryDatabase; proposals: AIProposal[]; rejected_unanchored: number }> {
  const source = db.sources.find((s) => s.id === input.source_id && !s.deleted_at);
  if (!source) {
    return { ok: false, error: { code: 'NOT_FOUND', message: 'Source introuvable pour les propositions IA.' } };
  }

  const chunkMap = new Map(
    db.source_chunks.filter((c) => c.source_id === source.id).map((c) => [c.id, c]),
  );

  const ts = nowIso();
  const createdProposals: AIProposal[] = [];
  const createdRefs: AIProposalSourceRef[] = [];
  const newEvents: DomainEvent[] = [];
  let rejectedUnanchored = 0;

  for (const item of input.items) {
    const proposalId = createUuid();
    const verifiedRefs: AIProposalSourceRef[] = [];

    if (item.content.kind !== 'classification') {
      for (const rawRef of item.source_refs) {
        const chunk = chunkMap.get(rawRef.chunk_id);
        let anchored = chunk ? anchorQuote(chunk.content, rawRef.quote) : null;
        let matchedChunkId = chunk?.id ?? null;

        if (!anchored) {
          for (const c of chunkMap.values()) {
            const hit = anchorQuote(c.content, rawRef.quote);
            if (hit) {
              anchored = hit;
              matchedChunkId = c.id;
              break;
            }
          }
        }
        if (anchored && matchedChunkId) {
          verifiedRefs.push({
            id: createUuid(),
            proposal_id: proposalId,
            source_id: source.id,
            source_chunk_id: matchedChunkId,
            quote: anchored.exact_quote,
            char_start: anchored.char_start,
            char_end: anchored.char_end,
            source_purged: false,
          });
        }
      }
      if (verifiedRefs.length === 0) {
        rejectedUnanchored++;
        continue;
      }
    }

    const proposal: AIProposal = {
      id: proposalId,
      workspace_id: db.workspace.id,
      project_id: input.project_id,
      source_id: source.id,
      task_type: item.task_type,
      content_json: item.content,
      provider: input.provider,
      model: input.model,
      prompt_version: input.prompt_version,
      generated_at: input.generated_at,
      status: 'Proposed',
      reviewed_at: null,
      reviewed_by: null,
      target_entity_type: null,
      target_entity_id: null,
      ...baseSyncMeta(ts),
    };

    createdProposals.push(proposal);
    createdRefs.push(...verifiedRefs);
    newEvents.push(
      appendEvent(db, {
        project_id: input.project_id,
        type: 'AIProposalCreated',
        entity_type: 'ai_proposal',
        entity_id: proposal.id,
        payload: { task_type: proposal.task_type, source_title: source.title, model: proposal.model },
        occurred_at: ts,
      }),
    );
  }

  return {
    ok: true,
    data: {
      db: {
        ...db,
        ai_proposals: [...createdProposals, ...db.ai_proposals],
        ai_proposal_source_refs: [...createdRefs, ...db.ai_proposal_source_refs],
        events: [...newEvents, ...db.events],
      },
      proposals: createdProposals,
      rejected_unanchored: rejectedUnanchored,
    },
  };
}

export function cmdAcceptAIProposal(
  db: MemoryDatabase,
  input: {
    proposal_id: string;
    target_project_id?: string | null;
    actor?: string;
    overrides?: {
      question?: string;
      choice?: string;
      context?: string | null;
      reasoning?: string | null;
      category?: KnowledgeCategory;
      title?: string;
      body?: string;
      selected_project_ids?: string[];
    };
  },
): DomainResult<{ db: MemoryDatabase; targetEntityId: string | null }> {
  const actor = input.actor ?? HUMAN_ACTOR;
  if (!isHumanActor(actor)) {
    return {
      ok: false,
      error: { code: 'INVARIANT_VIOLATION', message: 'Seul un utilisateur humain peut accepter une proposition IA.' },
    };
  }
  const proposal = db.ai_proposals.find((p) => p.id === input.proposal_id && !p.deleted_at);
  if (!proposal) {
    return { ok: false, error: { code: 'NOT_FOUND', message: 'Proposition IA introuvable.' } };
  }
  if (proposal.status !== 'Proposed' && proposal.status !== 'Deferred') {
    return {
      ok: false,
      error: { code: 'INVARIANT_VIOLATION', message: 'Cette proposition a déjà été traitée.' },
    };
  }

  const ts = nowIso();
  const refs = db.ai_proposal_source_refs.filter((r) => r.proposal_id === proposal.id);
  let workingDb = db;
  let targetEntityType: AIProposal['target_entity_type'] = null;
  let targetEntityId: string | null = null;
  const resolvedProjectId = input.target_project_id ?? proposal.project_id;

  const copyRefsToProvenance = (
    currentDb: MemoryDatabase,
    tType: Provenance['target_type'],
    tId: string,
  ): MemoryDatabase => {
    const newProvs: Provenance[] = refs.map((r) => ({
      id: createUuid(),
      workspace_id: currentDb.workspace.id,
      target_type: tType,
      target_id: tId,
      source_id: r.source_id,
      source_chunk_id: r.source_chunk_id,
      quote: r.quote,
      char_start: r.char_start,
      char_end: r.char_end,
      captured_at: proposal.generated_at,
      extraction_method: 'ai',
      provider: proposal.provider,
      model: proposal.model,
      proposal_id: proposal.id,
      source_purged: Boolean(r.source_purged),
      ...baseSyncMeta(ts),
    }));
    return { ...currentDb, provenances: [...newProvs, ...currentDb.provenances] };
  };

  const content = proposal.content_json;

  if (content.kind === 'classification') {
    const projectIds =
      input.overrides?.selected_project_ids ?? content.suggested_projects.map((p) => p.project_id);
    if (projectIds.length === 0) {
      return { ok: false, error: { code: 'VALIDATION_ERROR', message: 'Sélectionnez au moins un projet.' } };
    }
    for (const pid of projectIds) {
      const linkRes = cmdToggleSourceProjectLink(workingDb, {
        source_id: content.source_id,
        project_id: pid,
        linked: true,
      });
      if (linkRes.ok) workingDb = linkRes.data;
    }
    targetEntityType = 'project_source';
    targetEntityId = projectIds[0];
  } else {
    if (!resolvedProjectId) {
      return {
        ok: false,
        error: { code: 'VALIDATION_ERROR', message: 'Choisissez le projet cible avant d’accepter cette proposition.' },
      };
    }
    // Ensure source is linked to target project so provenance stays coherent
    if (proposal.source_id) {
      const linkRes = cmdToggleSourceProjectLink(workingDb, {
        source_id: proposal.source_id,
        project_id: resolvedProjectId,
        linked: true,
      });
      if (linkRes.ok) workingDb = linkRes.data;
    }

    if (content.kind === 'decision') {
      const res = cmdCreateDecision(workingDb, {
        project_id: resolvedProjectId,
        question: input.overrides?.question ?? content.question,
        choice: input.overrides?.choice ?? content.choice,
        context: input.overrides?.context ?? content.context ?? undefined,
        reasoning: input.overrides?.reasoning ?? content.reasoning ?? undefined,
        alternatives: content.alternatives,
        consequences: content.consequences,
        status: 'Validated',
        actor,
      });
      if (!res.ok) return res;
      workingDb = copyRefsToProvenance(res.data.db, 'decision', res.data.decision.id);
      targetEntityType = 'decision';
      targetEntityId = res.data.decision.id;
    } else if (content.kind === 'knowledge_item') {
      const res = cmdCreateKnowledgeItem(workingDb, {
        project_id: resolvedProjectId,
        category: input.overrides?.category ?? content.category,
        title: input.overrides?.title ?? content.title,
        body: input.overrides?.body ?? content.body,
        status: 'Confirmed',
      });
      if (!res.ok) return res;
      workingDb = copyRefsToProvenance(res.data.db, 'knowledge_item', res.data.item.id);
      targetEntityType = 'knowledge_item';
      targetEntityId = res.data.item.id;
    } else if (content.kind === 'open_question') {
      const res = cmdCreateOpenQuestion(workingDb, {
        project_id: resolvedProjectId,
        question: input.overrides?.question ?? content.question,
        context: input.overrides?.context ?? content.context ?? undefined,
      });
      if (!res.ok) return res;
      workingDb = copyRefsToProvenance(res.data.db, 'open_question', res.data.question.id);
      targetEntityType = 'open_question';
      targetEntityId = res.data.question.id;
    }
  }

  const updatedProposal: AIProposal = {
    ...proposal,
    project_id: resolvedProjectId ?? proposal.project_id,
    status: 'Accepted',
    reviewed_at: ts,
    reviewed_by: actor,
    target_entity_type: targetEntityType,
    target_entity_id: targetEntityId,
    updated_at: ts,
    entity_revision: proposal.entity_revision + 1,
    aggregate_revision: proposal.aggregate_revision + 1,
  };

  const evt = appendEvent(workingDb, {
    project_id: updatedProposal.project_id,
    type: 'AIProposalAccepted',
    entity_type: 'ai_proposal',
    entity_id: updatedProposal.id,
    payload: { task_type: updatedProposal.task_type, target_entity_type: targetEntityType },
    occurred_at: ts,
  });

  return {
    ok: true,
    data: {
      db: {
        ...workingDb,
        ai_proposals: workingDb.ai_proposals.map((p) =>
          p.id === updatedProposal.id ? updatedProposal : p,
        ),
        events: [evt, ...workingDb.events],
      },
      targetEntityId,
    },
  };
}

export function cmdReviewAIProposalStatus(
  db: MemoryDatabase,
  input: { proposal_id: string; status: Extract<AIProposalStatus, 'Rejected' | 'Deferred' | 'Proposed'>; actor?: string },
): DomainResult<MemoryDatabase> {
  const actor = input.actor ?? HUMAN_ACTOR;
  if (!isHumanActor(actor)) {
    return {
      ok: false,
      error: { code: 'INVARIANT_VIOLATION', message: 'Revue réservée à un utilisateur humain.' },
    };
  }
  const proposal = db.ai_proposals.find((p) => p.id === input.proposal_id && !p.deleted_at);
  if (!proposal) {
    return { ok: false, error: { code: 'NOT_FOUND', message: 'Proposition IA introuvable.' } };
  }
  if (proposal.status === 'Accepted' || proposal.status === 'Rejected') {
    return {
      ok: false,
      error: { code: 'INVARIANT_VIOLATION', message: 'Une proposition acceptée ou rejetée est définitive.' },
    };
  }
  const ts = nowIso();
  const updated: AIProposal = {
    ...proposal,
    status: input.status,
    reviewed_at: input.status === 'Proposed' ? null : ts,
    reviewed_by: input.status === 'Proposed' ? null : actor,
    updated_at: ts,
    entity_revision: proposal.entity_revision + 1,
    aggregate_revision: proposal.aggregate_revision + 1,
  };
  const evt = appendEvent(db, {
    project_id: updated.project_id,
    type:
      input.status === 'Rejected'
        ? 'AIProposalRejected'
        : input.status === 'Deferred'
          ? 'AIProposalDeferred'
          : 'AIProposalReopened',
    entity_type: 'ai_proposal',
    entity_id: updated.id,
    payload: { task_type: updated.task_type },
    occurred_at: ts,
  });
  return {
    ok: true,
    data: {
      ...db,
      ai_proposals: db.ai_proposals.map((p) => (p.id === updated.id ? updated : p)),
      events: [evt, ...db.events],
    },
  };
}

// ---------------------------------------------------------------------------
// Typed Semantic Relations (Manual or Validated from Phase 4 Audit)
// ---------------------------------------------------------------------------
export type LinkableEntityType = 'decision' | 'knowledge_item' | 'open_question' | 'document';

function resolveLinkableProjectId(
  db: MemoryDatabase,
  entityType: LinkableEntityType,
  entityId: string,
): { projectId: string; label: string } | null {
  if (entityType === 'decision') {
    const d = db.decisions.find((x) => x.id === entityId && !x.deleted_at);
    return d ? { projectId: d.project_id, label: d.question } : null;
  }
  if (entityType === 'knowledge_item') {
    const k = db.knowledge_items.find((x) => x.id === entityId && !x.deleted_at);
    return k ? { projectId: k.project_id, label: k.title } : null;
  }
  if (entityType === 'open_question') {
    const q = db.open_questions.find((x) => x.id === entityId && !x.deleted_at);
    return q ? { projectId: q.project_id, label: q.question } : null;
  }
  if (entityType === 'document') {
    const doc = db.documents.find((x) => x.id === entityId && !x.deleted_at);
    return doc ? { projectId: doc.project_id, label: doc.title } : null;
  }
  return null;
}

export function cmdCreateRelation(
  db: MemoryDatabase,
  input: {
    from_type: LinkableEntityType;
    from_id: string;
    to_type: LinkableEntityType;
    to_id: string;
    type: RelationType;
  },
): DomainResult<{ db: MemoryDatabase; relation: Relation }> {
  if (input.from_type === input.to_type && input.from_id === input.to_id) {
    return {
      ok: false,
      error: { code: 'VALIDATION_ERROR', message: 'Une entité ne peut pas être reliée à elle-même.' },
    };
  }
  const fromMeta = resolveLinkableProjectId(db, input.from_type, input.from_id);
  const toMeta = resolveLinkableProjectId(db, input.to_type, input.to_id);
  if (!fromMeta || !toMeta) {
    return {
      ok: false,
      error: { code: 'NOT_FOUND', message: 'L’une des deux entités à relier est introuvable.' },
    };
  }
  const project = db.projects.find((p) => p.id === fromMeta.projectId && !p.deleted_at);
  if (project?.status === 'Archived') {
    return {
      ok: false,
      error: { code: 'INVARIANT_VIOLATION', message: 'Projet archivé en lecture seule.' },
    };
  }
  const duplicate = db.relations.find(
    (r) =>
      !r.deleted_at &&
      r.from_type === input.from_type &&
      r.from_id === input.from_id &&
      r.to_type === input.to_type &&
      r.to_id === input.to_id &&
      r.type === input.type,
  );
  if (duplicate) {
    return {
      ok: false,
      error: { code: 'INVARIANT_VIOLATION', message: 'Cette relation existe déjà.' },
    };
  }
  if (input.type === 'supersedes' && wouldCreateSupersedesCycle(db.relations, input.from_id, input.to_id)) {
    return {
      ok: false,
      error: { code: 'INVARIANT_VIOLATION', message: 'Cette relation créerait un cycle de remplacement.' },
    };
  }

  const ts = nowIso();
  const relation: Relation = {
    id: createUuid(),
    workspace_id: db.workspace.id,
    from_type: input.from_type,
    from_id: input.from_id,
    to_type: input.to_type,
    to_id: input.to_id,
    type: input.type,
    ...baseSyncMeta(ts),
  };

  const evt = appendEvent(db, {
    project_id: fromMeta.projectId,
    type: 'RelationCreated',
    entity_type: 'relation',
    entity_id: relation.id,
    payload: {
      relation_label: RELATION_TYPE_LABELS[input.type],
      from_label: fromMeta.label,
      to_label: toMeta.label,
    },
    occurred_at: ts,
  });

  return {
    ok: true,
    data: {
      db: {
        ...db,
        relations: [relation, ...db.relations],
        events: [evt, ...db.events],
      },
      relation,
    },
  };
}

export function cmdDeleteRelation(
  db: MemoryDatabase,
  input: { relation_id: string },
): DomainResult<MemoryDatabase> {
  const existing = db.relations.find((r) => r.id === input.relation_id && !r.deleted_at);
  if (!existing) {
    return { ok: false, error: { code: 'NOT_FOUND', message: 'Relation introuvable.' } };
  }
  const ts = nowIso();
  const fromMeta =
    existing.from_type === 'decision' ||
    existing.from_type === 'knowledge_item' ||
    existing.from_type === 'open_question' ||
    existing.from_type === 'document'
      ? resolveLinkableProjectId(db, existing.from_type, existing.from_id)
      : null;

  const evt = appendEvent(db, {
    project_id: fromMeta?.projectId ?? null,
    type: 'RelationRemoved',
    entity_type: 'relation',
    entity_id: existing.id,
    payload: { relation_label: RELATION_TYPE_LABELS[existing.type] },
    occurred_at: ts,
  });

  return {
    ok: true,
    data: {
      ...db,
      relations: db.relations.map((r) =>
        r.id === existing.id
          ? { ...r, deleted_at: ts, updated_at: ts, entity_revision: r.entity_revision + 1 }
          : r,
      ),
      events: [evt, ...db.events],
    },
  };
}

// ---------------------------------------------------------------------------
// Export & Re-import (Exact ExportV1 schema — docs/specs/schemas/export-v1.schema.json)
// ---------------------------------------------------------------------------
export function exportWorkspaceJson(db: MemoryDatabase): ExportV1 {
  return {
    format: 'monority-memory-export',
    schema_version: 1,
    exported_at: nowIso(),
    ...db,
  };
}

export function importWorkspaceJson(rawJson: string): DomainResult<MemoryDatabase> {
  try {
    const parsed = JSON.parse(rawJson) as Partial<ExportV1>;
    if (parsed.format !== 'monority-memory-export' || parsed.schema_version !== 1) {
      return {
        ok: false,
        error: {
          code: 'IMPORT_REJECTED',
          message: 'Format non reconnu : export Monority Project Memory v1 attendu.',
        },
      };
    }
    const requiredArrays: Array<keyof MemoryDatabase> = [
      'projects',
      'milestones',
      'sources',
      'project_sources',
      'source_chunks',
      'documents',
      'document_versions',
      'decisions',
      'decision_revisions',
      'knowledge_items',
      'knowledge_item_revisions',
      'open_questions',
      'provenances',
      'relations',
      'events',
      'snapshots',
      'import_jobs',
    ];
    if (!parsed.workspace || !parsed.workspace.id || !parsed.workspace.name) {
      return { ok: false, error: { code: 'IMPORT_REJECTED', message: 'Workspace manquant dans l’export.' } };
    }
    for (const key of requiredArrays) {
      if (!Array.isArray(parsed[key])) {
        return {
          ok: false,
          error: { code: 'IMPORT_REJECTED', message: `Champ requis manquant ou invalide : ${key}.` },
        };
      }
    }
    const restored: MemoryDatabase = {
      workspace: parsed.workspace,
      projects: parsed.projects!,
      milestones: parsed.milestones!,
      sources: parsed.sources!,
      project_sources: parsed.project_sources!,
      source_chunks: parsed.source_chunks!,
      documents: parsed.documents!,
      document_versions: parsed.document_versions!,
      decisions: parsed.decisions!,
      decision_revisions: parsed.decision_revisions!,
      knowledge_items: parsed.knowledge_items!,
      knowledge_item_revisions: parsed.knowledge_item_revisions!,
      open_questions: parsed.open_questions!,
      provenances: parsed.provenances!,
      relations: parsed.relations!,
      events: parsed.events!,
      snapshots: parsed.snapshots!,
      import_jobs: parsed.import_jobs!,
      ai_proposals: Array.isArray(parsed.ai_proposals) ? parsed.ai_proposals : [],
      ai_proposal_source_refs: Array.isArray(parsed.ai_proposal_source_refs)
        ? parsed.ai_proposal_source_refs
        : [],
    };
    return { ok: true, data: restored };
  } catch {
    return {
      ok: false,
      error: { code: 'IMPORT_REJECTED', message: 'Le fichier JSON d’export est corrompu ou illisible.' },
    };
  }
}

export function exportProjectMarkdown(db: MemoryDatabase, projectId: string): string {
  const project = db.projects.find((p) => p.id === projectId);
  if (!project) return '';
  const decisions = db.decisions.filter((d) => d.project_id === projectId && !d.deleted_at);
  const knowledge = db.knowledge_items.filter((k) => k.project_id === projectId && !k.deleted_at);
  const questions = db.open_questions.filter((q) => q.project_id === projectId && !q.deleted_at);
  const docs = db.documents.filter((d) => d.project_id === projectId && !d.deleted_at);

  const lines: string[] = [
    `# ${project.name}`,
    '',
    `- **Statut :** ${project.status}`,
    `- **Phase :** ${project.phase ?? 'Non définie'}`,
    `- **Objectif :** ${project.objective ?? 'Non renseigné'}`,
    `- **Exporté le :** ${new Date().toLocaleDateString('fr-FR')}`,
    '',
  ];
  if (project.description) {
    lines.push('## Description', '', project.description, '');
  }
  lines.push('## Décisions', '');
  if (decisions.length === 0) {
    lines.push('_Aucune décision enregistrée._', '');
  } else {
    for (const d of decisions) {
      lines.push(`### ${d.question} (${d.status})`, '');
      lines.push(`- **Choix retenu :** ${d.choice}`);
      if (d.reasoning) lines.push(`- **Raisonnement :** ${d.reasoning}`);
      if (d.alternatives.length > 0) lines.push(`- **Alternatives :** ${d.alternatives.join(' ; ')}`);
      if (d.consequences.length > 0) lines.push(`- **Conséquences :** ${d.consequences.join(' ; ')}`);
      lines.push('');
    }
  }
  lines.push('## Connaissances', '');
  for (const k of knowledge) {
    lines.push(`- **[${KNOWLEDGE_CATEGORY_LABELS[k.category]} · ${k.status}] ${k.title}** — ${k.body}`);
  }
  lines.push('', '## Questions ouvertes', '');
  for (const q of questions) {
    lines.push(`- [${q.status === 'Answered' ? 'x' : ' '}] ${q.question}`);
  }
  lines.push('', '## Documents de référence', '');
  for (const doc of docs) {
    const active = db.document_versions.find((v) => v.id === doc.current_version_id);
    if (active) {
      lines.push(`### ${doc.title} (v${active.version_number})`, '', active.content, '');
    }
  }
  return lines.join('\n');
}
