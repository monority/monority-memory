import { createUuid, hashText, nowIso } from '../invariants';
import type { Document, DocumentVersion, DomainResult, MemoryDatabase, Snapshot } from '../types';
import { appendEvent, baseSyncMeta, HUMAN_ACTOR } from './helpers';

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
      return {
        ok: false,
        error: { code: 'VALIDATION_ERROR', message: 'Le titre du document est obligatoire.' },
      };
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
