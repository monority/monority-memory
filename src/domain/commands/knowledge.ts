import { canTransitionKnowledge, canTransitionQuestion, createUuid, nowIso } from '../invariants';
import type {
  DomainEvent,
  DomainResult,
  KnowledgeCategory,
  KnowledgeItem,
  KnowledgeStatus,
  MemoryDatabase,
  OpenQuestion,
  OpenQuestionStatus,
  Relation,
} from '../types';
import { HUMAN_ACTOR, appendEvent, baseSyncMeta } from './helpers';
import { cmdAddProvenance } from './sources';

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
    return {
      ok: false,
      error: { code: 'VALIDATION_ERROR', message: 'Titre et contenu obligatoires.' },
    };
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
  if (!existing) {
    return { ok: false, error: { code: 'NOT_FOUND', message: 'Connaissance introuvable.' } };
  }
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

export function cmdCreateOpenQuestion(
  db: MemoryDatabase,
  input: {
    project_id: string;
    question: string;
    context?: string;
    source_id?: string | null;
    quote?: string;
  },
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
  if (!existing) {
    return { ok: false, error: { code: 'NOT_FOUND', message: 'Question introuvable.' } };
  }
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
  if (
    input.status === 'Answered' &&
    updated.resolved_by_entity_type &&
    updated.resolved_by_entity_id
  ) {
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
