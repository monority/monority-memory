import {
  canTransitionDecision,
  createUuid,
  isHumanActor,
  nowIso,
  wouldCreateSupersedesCycle,
} from '../invariants';
import type { Decision, DecisionStatus, DomainResult, MemoryDatabase, Relation } from '../types';
import { HUMAN_ACTOR, appendEvent, baseSyncMeta } from './helpers';
import { cmdAddProvenance } from './sources';

function buildDecisionSnapshot(d: Decision) {
  return {
    question: d.question,
    context: d.context,
    choice: d.choice,
    reasoning: d.reasoning,
    alternatives: d.alternatives,
    consequences: d.consequences,
    status: d.status,
  };
}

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
      error: {
        code: 'INVARIANT_VIOLATION',
        message: 'Seul un utilisateur humain peut valider une décision.',
      },
    };
  }
  const question = input.question.trim();
  const choice = input.choice.trim();
  if (!question || !choice) {
    return {
      ok: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'La question et le choix retenu sont obligatoires.',
      },
    };
  }
  const project = db.projects.find((p) => p.id === input.project_id && !p.deleted_at);
  if (!project || project.status === 'Archived') {
    return {
      ok: false,
      error: {
        code: 'INVARIANT_VIOLATION',
        message: 'Projet introuvable ou archivé (lecture seule).',
      },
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
    snapshot_json: buildDecisionSnapshot(decision),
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
      error: {
        code: 'INVARIANT_VIOLATION',
        message: `Impossible de valider depuis le statut ${existing.status}.`,
      },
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
    snapshot_json: buildDecisionSnapshot(updated),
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
    payload: {
      decision_id: updated.id,
      question: updated.question,
      revision_number: nextRevNum,
      actor,
    },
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
  if (!existing) {
    return { ok: false, error: { code: 'NOT_FOUND', message: 'Décision introuvable.' } };
  }
  if (!input.question.trim() || !input.choice.trim()) {
    return {
      ok: false,
      error: { code: 'VALIDATION_ERROR', message: 'Question et choix sont obligatoires.' },
    };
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
    snapshot_json: buildDecisionSnapshot(updated),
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
  if (!existing) {
    return { ok: false, error: { code: 'NOT_FOUND', message: 'Décision introuvable.' } };
  }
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
    snapshot_json: buildDecisionSnapshot(updated),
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
  if (!oldDec) {
    return { ok: false, error: { code: 'NOT_FOUND', message: 'Décision à remplacer introuvable.' } };
  }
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
    return {
      ok: false,
      error: { code: 'VALIDATION_ERROR', message: 'Question et choix obligatoires.' },
    };
  }

  const ts = nowIso();
  const newId = createUuid();
  if (wouldCreateSupersedesCycle(db.relations, newId, oldDec.id)) {
    return {
      ok: false,
      error: {
        code: 'INVARIANT_VIOLATION',
        message: 'Cycle détecté dans la chaîne de remplacement.',
      },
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
    snapshot_json: buildDecisionSnapshot(newDecision),
    change_reason: `Remplace la décision "${oldDec.question}"`,
    changed_by: HUMAN_ACTOR,
    created_at: ts,
    origin_device_id: null,
  };

  const oldRev = {
    id: createUuid(),
    decision_id: oldDec.id,
    revision_number: oldNextRev,
    snapshot_json: buildDecisionSnapshot(oldUpdated),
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
        decisions: [
          newDecision,
          ...db.decisions.map((d) => (d.id === oldDec.id ? oldUpdated : d)),
        ],
        decision_revisions: [newRev, oldRev, ...db.decision_revisions],
        relations: [rel, ...db.relations],
        events: [evt, ...db.events],
      },
      newDecision,
    },
  };
}
