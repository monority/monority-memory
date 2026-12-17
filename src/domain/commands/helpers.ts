import { createUuid, nowIso } from '../invariants';
import type { DomainEvent, MemoryDatabase } from '../types';

export const HUMAN_ACTOR = 'user:local';

export function baseSyncMeta(ts: string) {
  return {
    created_at: ts,
    updated_at: ts,
    deleted_at: null,
    entity_revision: 1,
    aggregate_revision: 1,
    origin_device_id: null,
  };
}

export function appendEvent(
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
  return {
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
}
