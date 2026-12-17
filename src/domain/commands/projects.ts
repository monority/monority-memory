import { canTransitionProject, createUuid, nowIso } from '../invariants';
import type { DomainEvent, DomainResult, MemoryDatabase, Project, ProjectStatus } from '../types';
import { appendEvent, baseSyncMeta } from './helpers';

export function cmdCreateProject(
  db: MemoryDatabase,
  input: { name: string; description?: string; objective?: string; phase?: string },
): DomainResult<{ db: MemoryDatabase; project: Project }> {
  const name = input.name.trim();
  if (!name) {
    return {
      ok: false,
      error: { code: 'VALIDATION_ERROR', message: 'Le nom du projet est obligatoire.' },
    };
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
    return {
      ok: false,
      error: { code: 'VALIDATION_ERROR', message: 'Le nom du projet ne peut pas être vide.' },
    };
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
  if (
    existing.status !== updated.status &&
    (updated.status === 'Archived' || existing.status === 'Archived')
  ) {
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
