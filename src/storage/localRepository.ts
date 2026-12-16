import { createSeedDatabase } from '../domain/seed';
import type { MemoryDatabase } from '../domain/types';

const STORAGE_KEY = 'monority_project_memory_v1';

export interface LocalRepository {
  load(): MemoryDatabase;
  save(db: MemoryDatabase): void;
  reset(): MemoryDatabase;
  createEmpty(): MemoryDatabase;
}

export const localRepository: LocalRepository = {
  load(): MemoryDatabase {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const seeded = createSeedDatabase();
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
        return seeded;
      }
      const parsed = JSON.parse(raw) as MemoryDatabase;
      if (!parsed.workspace || !Array.isArray(parsed.projects)) {
        const seeded = createSeedDatabase();
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
        return seeded;
      }
      return {
        ...parsed,
        workspace: {
          ...parsed.workspace,
          settings_json: {
            theme: parsed.workspace.settings_json?.theme ?? 'light',
            language: 'fr',
            ai_enabled: parsed.workspace.settings_json?.ai_enabled ?? true,
          },
        },
        ai_proposals: Array.isArray(parsed.ai_proposals) ? parsed.ai_proposals : [],
        ai_proposal_source_refs: Array.isArray(parsed.ai_proposal_source_refs)
          ? parsed.ai_proposal_source_refs
          : [],
      };
    } catch {
      return createSeedDatabase();
    }
  },

  save(db: MemoryDatabase): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch {
      // Storage quota fallback handled gracefully without crashing UI
    }
  },

  reset(): MemoryDatabase {
    const seeded = createSeedDatabase();
    this.save(seeded);
    return seeded;
  },

  createEmpty(): MemoryDatabase {
    const ts = new Date().toISOString();
    const empty: MemoryDatabase = {
      workspace: {
        id: crypto.randomUUID(),
        name: 'Mon espace local',
        settings_json: { theme: 'light', language: 'fr', ai_enabled: true },
        created_at: ts,
        updated_at: ts,
        deleted_at: null,
        entity_revision: 1,
        aggregate_revision: 1,
        origin_device_id: null,
      },
      projects: [],
      milestones: [],
      sources: [],
      project_sources: [],
      source_chunks: [],
      documents: [],
      document_versions: [],
      decisions: [],
      decision_revisions: [],
      knowledge_items: [],
      knowledge_item_revisions: [],
      open_questions: [],
      provenances: [],
      relations: [],
      events: [],
      snapshots: [],
      import_jobs: [],
      ai_proposals: [],
      ai_proposal_source_refs: [],
    };
    this.save(empty);
    return empty;
  },
};
