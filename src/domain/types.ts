export type EntityType =
  | 'workspace'
  | 'project'
  | 'milestone'
  | 'source'
  | 'project_source'
  | 'source_chunk'
  | 'document'
  | 'document_version'
  | 'decision'
  | 'decision_revision'
  | 'knowledge_item'
  | 'knowledge_item_revision'
  | 'open_question'
  | 'provenance'
  | 'relation'
  | 'event'
  | 'snapshot'
  | 'import_job'
  | 'ai_proposal'
  | 'ai_proposal_source_ref';

export type ProjectStatus = 'Active' | 'Paused' | 'Archived';
export type SourceKind = 'conversation' | 'file' | 'text' | 'url' | 'note' | 'import';
export type DecisionStatus = 'Proposed' | 'Validated' | 'Superseded' | 'Rejected' | 'Archived';
export type KnowledgeStatus =
  | 'Proposed'
  | 'Confirmed'
  | 'Historical'
  | 'Superseded'
  | 'Rejected'
  | 'Archived';
export type KnowledgeCategory =
  | 'objective'
  | 'constraint'
  | 'principle'
  | 'hypothesis'
  | 'concept'
  | 'business_rule'
  | 'convention'
  | 'technical_choice'
  | 'risk'
  | 'reference';
export type OpenQuestionStatus = 'Open' | 'Answered' | 'Deferred' | 'Dismissed';
export type DocumentVersionStatus = 'Draft' | 'Active' | 'Superseded' | 'Archived';
export type RelationType =
  | 'justifies'
  | 'concerns'
  | 'formalizes'
  | 'supersedes'
  | 'produced'
  | 'modifies'
  | 'resolves'
  | 'relates_to';
export type ExtractionMethod = 'manual' | 'import' | 'ai';
export type ImportJobStatus = 'Pending' | 'Running' | 'Completed' | 'Failed' | 'Cancelled';

export interface SyncMeta {
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  entity_revision: number;
  aggregate_revision: number;
  origin_device_id: string | null;
}

export type AIProposalStatus = 'Proposed' | 'Accepted' | 'Rejected' | 'Deferred';
export type AIProposalTaskType =
  | 'extract_decision'
  | 'extract_knowledge'
  | 'extract_open_question'
  | 'classify_source';

export type AIProposalContent =
  | {
      kind: 'decision';
      question: string;
      context: string | null;
      choice: string;
      reasoning: string | null;
      alternatives: string[];
      consequences: string[];
    }
  | {
      kind: 'knowledge_item';
      category: KnowledgeCategory;
      title: string;
      body: string;
    }
  | {
      kind: 'open_question';
      question: string;
      context: string | null;
    }
  | {
      kind: 'classification';
      source_id: string;
      suggested_projects: Array<{
        project_id: string;
        project_name: string;
        confidence: number;
        rationale: string;
      }>;
    };

export interface AIProposal extends SyncMeta {
  id: string;
  workspace_id: string;
  project_id: string | null;
  source_id: string | null;
  task_type: AIProposalTaskType;
  content_json: AIProposalContent;
  provider: string;
  model: string;
  prompt_version: string;
  generated_at: string;
  status: AIProposalStatus;
  reviewed_at: string | null;
  reviewed_by: string | null;
  target_entity_type: 'decision' | 'knowledge_item' | 'open_question' | 'project_source' | null;
  target_entity_id: string | null;
}

export interface AIProposalSourceRef {
  id: string;
  proposal_id: string;
  source_id: string | null;
  source_chunk_id: string | null;
  quote: string | null;
  char_start: number | null;
  char_end: number | null;
  source_purged?: boolean;
}

export interface Workspace extends SyncMeta {
  id: string;
  name: string;
  settings_json: {
    theme?: 'light' | 'dark';
    language?: 'fr';
    ai_enabled?: boolean;
    onboarding_completed?: boolean;
  };
}

export interface Project extends SyncMeta {
  id: string;
  workspace_id: string;
  name: string;
  description: string | null;
  objective: string | null;
  status: ProjectStatus;
  phase: string | null;
  summary: string | null;
}

export interface Milestone extends SyncMeta {
  id: string;
  project_id: string;
  title: string;
  description: string | null;
  target_date: string | null;
  status: 'Planned' | 'Reached' | 'Missed' | 'Cancelled';
}

export interface Source extends SyncMeta {
  id: string;
  workspace_id: string;
  kind: SourceKind;
  title: string;
  origin_ref: string | null;
  content_hash: string;
  original_content: string;
  mime_type: string | null;
  byte_size: number;
  captured_at: string;
}

export interface ProjectSource extends SyncMeta {
  id: string;
  workspace_id: string;
  project_id: string;
  source_id: string;
  linked_at: string;
}

export interface SourceChunk {
  id: string;
  source_id: string;
  chunk_index: number;
  content: string;
  char_start: number;
  char_end: number;
  token_count: number;
  content_hash: string;
}

export interface Document extends SyncMeta {
  id: string;
  project_id: string;
  title: string;
  current_version_id: string | null;
}

export interface DocumentVersion extends SyncMeta {
  id: string;
  document_id: string;
  version_number: number;
  content: string;
  content_hash: string;
  status: DocumentVersionStatus;
  created_by: string | null;
}

export interface Decision extends SyncMeta {
  id: string;
  project_id: string;
  question: string;
  context: string | null;
  choice: string;
  reasoning: string | null;
  alternatives: string[];
  consequences: string[];
  status: DecisionStatus;
  validated_at: string | null;
  validated_by: string | null;
}

export interface DecisionRevision {
  id: string;
  decision_id: string;
  revision_number: number;
  snapshot_json: {
    question: string;
    context: string | null;
    choice: string;
    reasoning: string | null;
    alternatives: string[];
    consequences: string[];
    status: DecisionStatus;
  };
  change_reason: string | null;
  changed_by: string | null;
  created_at: string;
  origin_device_id: string | null;
}

export interface KnowledgeItem extends SyncMeta {
  id: string;
  project_id: string;
  category: KnowledgeCategory;
  title: string;
  body: string;
  status: KnowledgeStatus;
}

export interface KnowledgeItemRevision {
  id: string;
  knowledge_item_id: string;
  revision_number: number;
  snapshot_json: {
    category: KnowledgeCategory;
    title: string;
    body: string;
    status: KnowledgeStatus;
  };
  change_reason: string | null;
  changed_by: string | null;
  created_at: string;
  origin_device_id: string | null;
}

export interface OpenQuestion extends SyncMeta {
  id: string;
  project_id: string;
  question: string;
  context: string | null;
  status: OpenQuestionStatus;
  resolved_by_entity_type: 'decision' | 'knowledge_item' | 'document' | null;
  resolved_by_entity_id: string | null;
}

export interface Provenance extends SyncMeta {
  id: string;
  workspace_id: string;
  target_type: 'decision' | 'knowledge_item' | 'open_question' | 'document_version';
  target_id: string;
  source_id: string | null;
  source_chunk_id: string | null;
  quote: string | null;
  char_start: number | null;
  char_end: number | null;
  captured_at: string;
  extraction_method: ExtractionMethod;
  provider: string | null;
  model: string | null;
  proposal_id: string | null;
  source_purged: boolean;
}

export interface Relation extends SyncMeta {
  id: string;
  workspace_id: string;
  from_type: EntityType;
  from_id: string;
  to_type: EntityType;
  to_id: string;
  type: RelationType;
}

export interface DomainEvent {
  id: string;
  workspace_id: string;
  project_id: string | null;
  type: string;
  entity_type: EntityType | null;
  entity_id: string | null;
  payload_json: Record<string, unknown>;
  occurred_at: string;
  origin_device_id: string | null;
}

export interface Snapshot {
  id: string;
  project_id: string;
  label: string;
  content_json: {
    generated_at: string;
    objective: string | null;
    phase: string | null;
    status: ProjectStatus;
    summary: string | null;
    validated_decisions: Array<{ id: string; question: string; choice: string }>;
    confirmed_knowledge: Array<{ id: string; category: KnowledgeCategory; title: string; body: string }>;
    hypotheses: Array<{ id: string; title: string; body: string }>;
    risks: Array<{ id: string; title: string; body: string }>;
    open_questions: Array<{ id: string; question: string }>;
    active_documents: Array<{ id: string; title: string; version_number: number }>;
    source_ids: string[];
  };
  created_at: string;
  origin_device_id: string | null;
}

export interface ImportJob extends SyncMeta {
  id: string;
  workspace_id: string;
  project_id: string | null;
  source_id: string | null;
  kind: string;
  file_name: string | null;
  status: ImportJobStatus;
  attempt: number;
  error_json: { code: string; message: string } | null;
  result_json: { chunk_count: number; duplicate_of_source_id?: string | null } | null;
  started_at: string | null;
  finished_at: string | null;
}

export interface MemoryDatabase {
  workspace: Workspace;
  projects: Project[];
  milestones: Milestone[];
  sources: Source[];
  project_sources: ProjectSource[];
  source_chunks: SourceChunk[];
  documents: Document[];
  document_versions: DocumentVersion[];
  decisions: Decision[];
  decision_revisions: DecisionRevision[];
  knowledge_items: KnowledgeItem[];
  knowledge_item_revisions: KnowledgeItemRevision[];
  open_questions: OpenQuestion[];
  provenances: Provenance[];
  relations: Relation[];
  events: DomainEvent[];
  snapshots: Snapshot[];
  import_jobs: ImportJob[];
  ai_proposals: AIProposal[];
  ai_proposal_source_refs: AIProposalSourceRef[];
}

export interface ExportV1 extends MemoryDatabase {
  format: 'monority-memory-export';
  schema_version: 1;
  exported_at: string;
}

export interface SearchHit {
  entity_type: 'source_chunk' | 'document_version' | 'decision' | 'knowledge_item' | 'open_question';
  entity_id: string;
  parent_id: string;
  project_ids: string[];
  title: string;
  snippet: string;
  score: number;
  status_label: string;
}

export type DomainResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      error: {
        code: 'VALIDATION_ERROR' | 'NOT_FOUND' | 'INVARIANT_VIOLATION' | 'IMPORT_REJECTED';
        message: string;
      };
    };

export const KNOWLEDGE_CATEGORY_LABELS: Record<KnowledgeCategory, string> = {
  objective: 'Objectif',
  constraint: 'Contrainte',
  principle: 'Principe',
  hypothesis: 'Hypothèse',
  concept: 'Concept',
  business_rule: 'Règle métier',
  convention: 'Convention',
  technical_choice: 'Choix technique',
  risk: 'Point de vigilance',
  reference: 'Référence',
};

export const SOURCE_KIND_LABELS: Record<SourceKind, string> = {
  conversation: 'Conversation',
  file: 'Fichier',
  text: 'Texte collé',
  url: 'Lien / URL',
  note: 'Note',
  import: 'Import',
};

export const RELATION_TYPE_LABELS: Record<RelationType, string> = {
  justifies: 'justifie',
  concerns: 'concerne',
  formalizes: 'formalise',
  supersedes: 'remplace',
  produced: 'a produit',
  modifies: 'modifie',
  resolves: 'résout',
  relates_to: 'est lié à',
};
