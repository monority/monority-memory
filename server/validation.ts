const UUID_REGEX =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

const REQUIRED_COLLECTION_KEYS = [
  'projects',
  'sources',
  'project_sources',
  'source_chunks',
  'documents',
  'document_versions',
  'decisions',
  'decision_revisions',
  'knowledge_items',
  'open_questions',
  'provenances',
  'relations',
  'events',
  'snapshots',
] as const;

const MAX_ITEMS_PER_COLLECTION = 50_000;

export function isValidUuid(raw: unknown): raw is string {
  return typeof raw === 'string' && UUID_REGEX.test(raw);
}

export type WorkspaceValidationResult =
  | { ok: true; workspaceId: string; workspaceName: string }
  | { ok: false; message: string };

/**
 * Shared strict structural validator for MemoryDatabase payloads.
 * Reused across both local disk persistence (PUT /api/local/state) and
 * Neon cloud sync (POST /api/sync/push).
 */
export function validateWorkspaceState(raw: unknown): WorkspaceValidationResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, message: 'État de workspace manquant ou invalide.' };
  }

  const db = raw as Record<string, unknown>;
  const ws = db.workspace;
  if (!ws || typeof ws !== 'object' || Array.isArray(ws)) {
    return { ok: false, message: 'Métadonnées de workspace invalides.' };
  }

  const wsRecord = ws as Record<string, unknown>;
  if (!isValidUuid(wsRecord.id) || typeof wsRecord.name !== 'string' || !wsRecord.name.trim()) {
    return { ok: false, message: 'Identifiant ou nom de workspace invalide.' };
  }

  for (const key of REQUIRED_COLLECTION_KEYS) {
    const collection = db[key];
    if (!Array.isArray(collection)) {
      return {
        ok: false,
        message: `Structure MemoryDatabase incomplète (collection "${key}" manquante).`,
      };
    }
    if (collection.length > MAX_ITEMS_PER_COLLECTION) {
      return {
        ok: false,
        message: `Collection "${key}" trop volumineuse (limite : ${MAX_ITEMS_PER_COLLECTION}).`,
      };
    }
  }

  // Spot-check project records to reject malformed items early
  const projects = db.projects as unknown[];
  for (let i = 0; i < projects.length; i += 1) {
    const proj = projects[i];
    if (
      !proj ||
      typeof proj !== 'object' ||
      Array.isArray(proj) ||
      typeof (proj as Record<string, unknown>).id !== 'string' ||
      typeof (proj as Record<string, unknown>).name !== 'string'
    ) {
      return { ok: false, message: `Projet invalide à l’index ${i}.` };
    }
  }

  return {
    ok: true,
    workspaceId: wsRecord.id,
    workspaceName: wsRecord.name.trim().slice(0, 120),
  };
}
