import { anchorQuote, createUuid, isHumanActor, nowIso } from '../invariants';
import type {
  AIProposal,
  AIProposalContent,
  AIProposalSourceRef,
  AIProposalStatus,
  AIProposalTaskType,
  DomainEvent,
  DomainResult,
  KnowledgeCategory,
  MemoryDatabase,
  Provenance,
} from '../types';
import { cmdCreateDecision } from './decisions';
import { appendEvent, baseSyncMeta, HUMAN_ACTOR } from './helpers';
import { cmdCreateKnowledgeItem, cmdCreateOpenQuestion } from './knowledge';
import { cmdToggleSourceProjectLink } from './sources';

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
    return {
      ok: false,
      error: { code: 'NOT_FOUND', message: 'Source introuvable pour les propositions IA.' },
    };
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
      error: {
        code: 'INVARIANT_VIOLATION',
        message: 'Seul un utilisateur humain peut accepter une proposition IA.',
      },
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
      return {
        ok: false,
        error: { code: 'VALIDATION_ERROR', message: 'Sélectionnez au moins un projet.' },
      };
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
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Choisissez le projet cible avant d’accepter cette proposition.',
        },
      };
    }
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
  input: {
    proposal_id: string;
    status: Extract<AIProposalStatus, 'Rejected' | 'Deferred' | 'Proposed'>;
    actor?: string;
  },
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
      error: {
        code: 'INVARIANT_VIOLATION',
        message: 'Une proposition acceptée ou rejetée est définitive.',
      },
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
