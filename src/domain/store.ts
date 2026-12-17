/**
 * Domain store barrel — re-exports modular domain commands from ./commands/*
 * preserving full backward compatibility for all consumers.
 */
export { cmdCreateProject, cmdUpdateProject } from './commands/projects';
export {
  cmdAddProvenance,
  cmdImportSource,
  cmdPurgeSource,
  cmdToggleSourceProjectLink,
} from './commands/sources';
export {
  cmdCreateDecision,
  cmdSupersedeDecision,
  cmdTransitionDecisionStatus,
  cmdUpdateDecision,
  cmdValidateDecision,
} from './commands/decisions';
export {
  cmdCreateKnowledgeItem,
  cmdCreateOpenQuestion,
  cmdTransitionKnowledgeStatus,
  cmdTransitionOpenQuestion,
} from './commands/knowledge';
export {
  cmdCreateDocumentDraft,
  cmdCreateSnapshot,
  cmdPublishDocumentVersion,
  cmdUpdateDocumentDraft,
} from './commands/documents';
export { searchMemory } from './commands/search';
export {
  cmdAcceptAIProposal,
  cmdRecordAIProposals,
  cmdReviewAIProposalStatus,
} from './commands/proposals';
export { cmdCreateRelation, cmdDeleteRelation, type LinkableEntityType } from './commands/relations';
export { exportProjectMarkdown, exportWorkspaceJson, importWorkspaceJson } from './commands/export';
