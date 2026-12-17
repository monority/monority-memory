import { createUuid, nowIso, wouldCreateSupersedesCycle } from '../invariants';
import type { DomainResult, MemoryDatabase, Relation, RelationType } from '../types';
import { RELATION_TYPE_LABELS } from '../types';
import { appendEvent, baseSyncMeta } from './helpers';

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
