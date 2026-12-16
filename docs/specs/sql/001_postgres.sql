-- MONORITY PROJECT MEMORY — Schéma PostgreSQL initial (Backend Cloud P1)
-- Version: 001 | Aligné sur docs/architecture/06-relational-schema.md (2026-12-15)

BEGIN;

-- ---------------------------------------------------------------------------
-- Fonctions triggers d'intégrité métier
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION forbid_append_only_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only (operation % forbidden)', TG_TABLE_NAME, TG_OP;
END;
$$;

CREATE OR REPLACE FUNCTION forbid_source_content_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.original_content IS DISTINCT FROM NEW.original_content
     OR OLD.content_hash IS DISTINCT FROM NEW.content_hash THEN
    RAISE EXCEPTION 'source.original_content and content_hash are immutable';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION forbid_published_doc_version_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status IN ('Active', 'Superseded', 'Archived')
     AND (OLD.content IS DISTINCT FROM NEW.content
          OR OLD.content_hash IS DISTINCT FROM NEW.content_hash) THEN
    RAISE EXCEPTION 'published document_version content is immutable';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION forbid_ai_proposal_content_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.content_json IS DISTINCT FROM NEW.content_json THEN
    RAISE EXCEPTION 'ai_proposal.content_json is immutable';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION forbid_snapshot_update()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'snapshot is immutable';
END;
$$;

-- ---------------------------------------------------------------------------
-- Comptes, Appareils et Membres de Workspace (P1)
-- ---------------------------------------------------------------------------
CREATE TABLE account (
  id            uuid PRIMARY KEY,
  email         text NOT NULL UNIQUE,
  password_hash text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz
);

CREATE TABLE workspace (
  id                 uuid PRIMARY KEY,
  name               text NOT NULL CHECK (length(btrim(name)) > 0),
  settings_json      jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at         timestamptz NOT NULL,
  updated_at         timestamptz NOT NULL,
  deleted_at         timestamptz,
  entity_revision    bigint NOT NULL DEFAULT 1,
  aggregate_revision bigint NOT NULL DEFAULT 1,
  origin_device_id   uuid
);

CREATE TABLE workspace_member (
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  account_id   uuid NOT NULL REFERENCES account(id),
  role         text NOT NULL CHECK (role IN ('owner', 'editor', 'viewer')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, account_id)
);

CREATE TABLE device (
  id            uuid PRIMARY KEY,
  account_id    uuid NOT NULL REFERENCES account(id),
  name          text NOT NULL,
  platform      text NOT NULL,
  registered_at timestamptz NOT NULL DEFAULT now(),
  revoked_at    timestamptz,
  last_seen_at  timestamptz
);
CREATE INDEX ix_device_account ON device(account_id);

-- ---------------------------------------------------------------------------
-- Projets et Jalons
-- ---------------------------------------------------------------------------
CREATE TABLE project (
  id                 uuid PRIMARY KEY,
  workspace_id       uuid NOT NULL REFERENCES workspace(id),
  name               text NOT NULL CHECK (length(btrim(name)) > 0),
  description        text,
  objective          text,
  status             text NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Paused', 'Archived')),
  phase              text,
  summary            text,
  created_at         timestamptz NOT NULL,
  updated_at         timestamptz NOT NULL,
  deleted_at         timestamptz,
  entity_revision    bigint NOT NULL DEFAULT 1,
  aggregate_revision bigint NOT NULL DEFAULT 1,
  origin_device_id   uuid
);
CREATE INDEX ix_project_workspace_status ON project(workspace_id, status);

CREATE TABLE milestone (
  id                 uuid PRIMARY KEY,
  project_id         uuid NOT NULL REFERENCES project(id),
  title              text NOT NULL CHECK (length(btrim(title)) > 0),
  description        text,
  target_date        timestamptz,
  status             text NOT NULL DEFAULT 'Planned' CHECK (status IN ('Planned', 'Reached', 'Missed', 'Cancelled')),
  created_at         timestamptz NOT NULL,
  updated_at         timestamptz NOT NULL,
  deleted_at         timestamptz,
  entity_revision    bigint NOT NULL DEFAULT 1,
  aggregate_revision bigint NOT NULL DEFAULT 1,
  origin_device_id   uuid
);
CREATE INDEX ix_milestone_project_status ON milestone(project_id, status);

-- ---------------------------------------------------------------------------
-- Sources, rattachement multi-projets et chunks
-- ---------------------------------------------------------------------------
CREATE TABLE source (
  id                 uuid PRIMARY KEY,
  workspace_id       uuid NOT NULL REFERENCES workspace(id),
  kind               text NOT NULL CHECK (kind IN ('conversation', 'file', 'text', 'url', 'note', 'import')),
  title              text NOT NULL CHECK (length(btrim(title)) > 0),
  origin_ref         text,
  content_hash       text NOT NULL CHECK (length(btrim(content_hash)) > 0),
  original_content   text NOT NULL,
  mime_type          text,
  byte_size          bigint CHECK (byte_size IS NULL OR byte_size >= 0),
  captured_at        timestamptz NOT NULL,
  created_at         timestamptz NOT NULL,
  updated_at         timestamptz NOT NULL,
  deleted_at         timestamptz,
  entity_revision    bigint NOT NULL DEFAULT 1,
  aggregate_revision bigint NOT NULL DEFAULT 1,
  origin_device_id   uuid
);
CREATE INDEX ix_source_workspace_kind ON source(workspace_id, kind);
CREATE INDEX ix_source_workspace_hash ON source(workspace_id, content_hash) WHERE deleted_at IS NULL;

CREATE TRIGGER trg_source_immutable_content
BEFORE UPDATE ON source
FOR EACH ROW EXECUTE FUNCTION forbid_source_content_mutation();

CREATE TABLE project_source (
  id                 uuid PRIMARY KEY,
  workspace_id       uuid NOT NULL REFERENCES workspace(id),
  project_id         uuid NOT NULL REFERENCES project(id),
  source_id          uuid NOT NULL REFERENCES source(id) ON DELETE CASCADE,
  linked_at          timestamptz NOT NULL,
  created_at         timestamptz NOT NULL,
  updated_at         timestamptz NOT NULL,
  deleted_at         timestamptz,
  entity_revision    bigint NOT NULL DEFAULT 1,
  aggregate_revision bigint NOT NULL DEFAULT 1,
  origin_device_id   uuid
);
CREATE UNIQUE INDEX ux_project_source_active
  ON project_source(project_id, source_id)
  WHERE deleted_at IS NULL;
CREATE INDEX ix_project_source_source ON project_source(source_id);

CREATE TABLE source_chunk (
  id           uuid PRIMARY KEY,
  source_id    uuid NOT NULL REFERENCES source(id) ON DELETE CASCADE,
  chunk_index  integer NOT NULL CHECK (chunk_index >= 0),
  content      text NOT NULL,
  char_start   integer CHECK (char_start IS NULL OR char_start >= 0),
  char_end     integer CHECK (char_end IS NULL OR char_end >= char_start),
  token_count  integer CHECK (token_count IS NULL OR token_count >= 0),
  content_hash text,
  UNIQUE (source_id, chunk_index)
);
CREATE INDEX ix_source_chunk_source ON source_chunk(source_id);

-- ---------------------------------------------------------------------------
-- Documents et versions immuables
-- ---------------------------------------------------------------------------
CREATE TABLE document (
  id                 uuid PRIMARY KEY,
  project_id         uuid NOT NULL REFERENCES project(id),
  title              text NOT NULL CHECK (length(btrim(title)) > 0),
  current_version_id uuid,
  created_at         timestamptz NOT NULL,
  updated_at         timestamptz NOT NULL,
  deleted_at         timestamptz,
  entity_revision    bigint NOT NULL DEFAULT 1,
  aggregate_revision bigint NOT NULL DEFAULT 1,
  origin_device_id   uuid
);
CREATE INDEX ix_document_project ON document(project_id);

CREATE TABLE document_version (
  id                 uuid PRIMARY KEY,
  document_id        uuid NOT NULL REFERENCES document(id),
  version_number     integer NOT NULL CHECK (version_number >= 1),
  content            text NOT NULL,
  content_hash       text NOT NULL,
  status             text NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Active', 'Superseded', 'Archived')),
  created_by         text,
  created_at         timestamptz NOT NULL,
  updated_at         timestamptz NOT NULL,
  deleted_at         timestamptz,
  entity_revision    bigint NOT NULL DEFAULT 1,
  aggregate_revision bigint NOT NULL DEFAULT 1,
  origin_device_id   uuid,
  UNIQUE (document_id, version_number)
);
CREATE UNIQUE INDEX ux_document_one_active
  ON document_version(document_id)
  WHERE status = 'Active' AND deleted_at IS NULL;

ALTER TABLE document
  ADD CONSTRAINT fk_document_current_version
  FOREIGN KEY (current_version_id) REFERENCES document_version(id)
  DEFERRABLE INITIALLY DEFERRED;

CREATE TRIGGER trg_document_version_immutable_published
BEFORE UPDATE ON document_version
FOR EACH ROW EXECUTE FUNCTION forbid_published_doc_version_mutation();

-- ---------------------------------------------------------------------------
-- Décisions, Connaissances, Questions ouvertes et Historique de révisions
-- ---------------------------------------------------------------------------
CREATE TABLE decision (
  id                 uuid PRIMARY KEY,
  project_id         uuid NOT NULL REFERENCES project(id),
  question           text NOT NULL CHECK (length(btrim(question)) > 0),
  context            text,
  choice             text NOT NULL CHECK (length(btrim(choice)) > 0),
  reasoning          text,
  alternatives_json  jsonb NOT NULL DEFAULT '[]'::jsonb,
  consequences_json  jsonb NOT NULL DEFAULT '[]'::jsonb,
  status             text NOT NULL DEFAULT 'Proposed' CHECK (status IN ('Proposed', 'Validated', 'Superseded', 'Rejected', 'Archived')),
  validated_at       timestamptz,
  validated_by       text,
  created_at         timestamptz NOT NULL,
  updated_at         timestamptz NOT NULL,
  deleted_at         timestamptz,
  entity_revision    bigint NOT NULL DEFAULT 1,
  aggregate_revision bigint NOT NULL DEFAULT 1,
  origin_device_id   uuid
);
CREATE INDEX ix_decision_project_status ON decision(project_id, status);

CREATE TABLE decision_revision (
  id               uuid PRIMARY KEY,
  decision_id      uuid NOT NULL REFERENCES decision(id),
  revision_number  integer NOT NULL CHECK (revision_number >= 1),
  snapshot_json    jsonb NOT NULL,
  change_reason    text,
  changed_by       text,
  created_at       timestamptz NOT NULL,
  origin_device_id uuid,
  UNIQUE (decision_id, revision_number)
);
CREATE TRIGGER trg_decision_revision_append_only
BEFORE UPDATE OR DELETE ON decision_revision
FOR EACH ROW EXECUTE FUNCTION forbid_append_only_mutation();

CREATE TABLE knowledge_item (
  id                 uuid PRIMARY KEY,
  project_id         uuid NOT NULL REFERENCES project(id),
  category           text NOT NULL CHECK (category IN (
                       'objective', 'constraint', 'principle', 'hypothesis', 'concept',
                       'business_rule', 'convention', 'technical_choice', 'risk', 'reference'
                     )),
  title              text NOT NULL CHECK (length(btrim(title)) > 0),
  body               text NOT NULL CHECK (length(btrim(body)) > 0),
  status             text NOT NULL DEFAULT 'Proposed' CHECK (status IN ('Proposed', 'Confirmed', 'Historical', 'Superseded', 'Rejected', 'Archived')),
  created_at         timestamptz NOT NULL,
  updated_at         timestamptz NOT NULL,
  deleted_at         timestamptz,
  entity_revision    bigint NOT NULL DEFAULT 1,
  aggregate_revision bigint NOT NULL DEFAULT 1,
  origin_device_id   uuid
);
CREATE INDEX ix_knowledge_project_status ON knowledge_item(project_id, status);
CREATE INDEX ix_knowledge_project_category ON knowledge_item(project_id, category);

CREATE TABLE knowledge_item_revision (
  id                uuid PRIMARY KEY,
  knowledge_item_id uuid NOT NULL REFERENCES knowledge_item(id),
  revision_number   integer NOT NULL CHECK (revision_number >= 1),
  snapshot_json     jsonb NOT NULL,
  change_reason     text,
  changed_by        text,
  created_at        timestamptz NOT NULL,
  origin_device_id  uuid,
  UNIQUE (knowledge_item_id, revision_number)
);
CREATE TRIGGER trg_knowledge_revision_append_only
BEFORE UPDATE OR DELETE ON knowledge_item_revision
FOR EACH ROW EXECUTE FUNCTION forbid_append_only_mutation();

CREATE TABLE open_question (
  id                      uuid PRIMARY KEY,
  project_id              uuid NOT NULL REFERENCES project(id),
  question                text NOT NULL CHECK (length(btrim(question)) > 0),
  context                 text,
  status                  text NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Answered', 'Deferred', 'Dismissed')),
  resolved_by_entity_type text CHECK (resolved_by_entity_type IS NULL OR resolved_by_entity_type IN ('decision', 'knowledge_item', 'document')),
  resolved_by_entity_id   uuid,
  created_at              timestamptz NOT NULL,
  updated_at              timestamptz NOT NULL,
  deleted_at              timestamptz,
  entity_revision         bigint NOT NULL DEFAULT 1,
  aggregate_revision      bigint NOT NULL DEFAULT 1,
  origin_device_id        uuid
);
CREATE INDEX ix_open_question_project_status ON open_question(project_id, status);

-- ---------------------------------------------------------------------------
-- Imports et Propositions IA
-- ---------------------------------------------------------------------------
CREATE TABLE import_job (
  id                 uuid PRIMARY KEY,
  workspace_id       uuid NOT NULL REFERENCES workspace(id),
  project_id         uuid REFERENCES project(id),
  source_id          uuid REFERENCES source(id) ON DELETE SET NULL,
  kind               text NOT NULL,
  file_name          text,
  status             text NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Running', 'Completed', 'Failed', 'Cancelled')),
  attempt            integer NOT NULL DEFAULT 1 CHECK (attempt >= 1),
  error_json         jsonb,
  result_json        jsonb,
  started_at         timestamptz,
  finished_at        timestamptz,
  created_at         timestamptz NOT NULL,
  updated_at         timestamptz NOT NULL,
  deleted_at         timestamptz,
  entity_revision    bigint NOT NULL DEFAULT 1,
  aggregate_revision bigint NOT NULL DEFAULT 1,
  origin_device_id   uuid
);
CREATE INDEX ix_import_job_workspace_status ON import_job(workspace_id, status);

CREATE TABLE ai_proposal (
  id                 uuid PRIMARY KEY,
  workspace_id       uuid NOT NULL REFERENCES workspace(id),
  project_id         uuid REFERENCES project(id),
  import_job_id      uuid REFERENCES import_job(id),
  task_type          text NOT NULL,
  content_json       jsonb NOT NULL,
  provider           text,
  model              text,
  prompt_version     text,
  status             text NOT NULL DEFAULT 'Proposed' CHECK (status IN ('Proposed', 'Accepted', 'Rejected', 'Deferred')),
  generated_at       timestamptz NOT NULL,
  reviewed_at        timestamptz,
  reviewed_by        text,
  target_entity_type text CHECK (target_entity_type IS NULL OR target_entity_type IN ('decision', 'knowledge_item', 'open_question', 'relation', 'document_version')),
  target_entity_id   uuid,
  created_at         timestamptz NOT NULL,
  updated_at         timestamptz NOT NULL,
  deleted_at         timestamptz,
  entity_revision    bigint NOT NULL DEFAULT 1,
  aggregate_revision bigint NOT NULL DEFAULT 1,
  origin_device_id   uuid
);
CREATE INDEX ix_ai_proposal_workspace_project_status ON ai_proposal(workspace_id, project_id, status);

CREATE TRIGGER trg_ai_proposal_immutable_content
BEFORE UPDATE ON ai_proposal
FOR EACH ROW EXECUTE FUNCTION forbid_ai_proposal_content_mutation();

CREATE TABLE ai_proposal_source_ref (
  id            uuid PRIMARY KEY,
  proposal_id   uuid NOT NULL REFERENCES ai_proposal(id) ON DELETE CASCADE,
  source_id     uuid REFERENCES source(id) ON DELETE SET NULL,
  chunk_id      uuid REFERENCES source_chunk(id) ON DELETE SET NULL,
  quote         text,
  char_start    integer CHECK (char_start IS NULL OR char_start >= 0),
  char_end      integer CHECK (char_end IS NULL OR char_end >= char_start),
  source_purged boolean NOT NULL DEFAULT false
);
CREATE INDEX ix_ai_proposal_ref_proposal ON ai_proposal_source_ref(proposal_id);
CREATE INDEX ix_ai_proposal_ref_source ON ai_proposal_source_ref(source_id);

-- ---------------------------------------------------------------------------
-- Provenance, Relations, Événements et Snapshots
-- ---------------------------------------------------------------------------
CREATE TABLE provenance (
  id                 uuid PRIMARY KEY,
  workspace_id       uuid NOT NULL REFERENCES workspace(id),
  target_type        text NOT NULL CHECK (target_type IN ('decision', 'knowledge_item', 'open_question', 'document_version')),
  target_id          uuid NOT NULL,
  source_id          uuid REFERENCES source(id) ON DELETE SET NULL,
  source_chunk_id    uuid REFERENCES source_chunk(id) ON DELETE SET NULL,
  quote              text,
  char_start         integer CHECK (char_start IS NULL OR char_start >= 0),
  char_end           integer CHECK (char_end IS NULL OR char_end >= char_start),
  captured_at        timestamptz NOT NULL,
  extraction_method  text NOT NULL CHECK (extraction_method IN ('manual', 'import', 'ai')),
  provider           text,
  model              text,
  proposal_id        uuid REFERENCES ai_proposal(id) ON DELETE SET NULL,
  source_purged      boolean NOT NULL DEFAULT false,
  created_at         timestamptz NOT NULL,
  updated_at         timestamptz NOT NULL,
  deleted_at         timestamptz,
  entity_revision    bigint NOT NULL DEFAULT 1,
  aggregate_revision bigint NOT NULL DEFAULT 1,
  origin_device_id   uuid
);
CREATE INDEX ix_provenance_target ON provenance(target_type, target_id);
CREATE INDEX ix_provenance_source ON provenance(source_id);

CREATE TABLE relation (
  id                 uuid PRIMARY KEY,
  workspace_id       uuid NOT NULL REFERENCES workspace(id),
  from_type          text NOT NULL,
  from_id            uuid NOT NULL,
  to_type            text NOT NULL,
  to_id              uuid NOT NULL,
  type               text NOT NULL CHECK (type IN (
                       'justifies', 'concerns', 'formalizes', 'supersedes',
                       'produced', 'modifies', 'resolves', 'relates_to'
                     )),
  created_at         timestamptz NOT NULL,
  updated_at         timestamptz NOT NULL,
  deleted_at         timestamptz,
  entity_revision    bigint NOT NULL DEFAULT 1,
  aggregate_revision bigint NOT NULL DEFAULT 1,
  origin_device_id   uuid
);
CREATE UNIQUE INDEX ux_relation_active
  ON relation(workspace_id, from_type, from_id, to_type, to_id, type)
  WHERE deleted_at IS NULL;
CREATE INDEX ix_relation_from ON relation(workspace_id, from_type, from_id);
CREATE INDEX ix_relation_to ON relation(workspace_id, to_type, to_id);
CREATE INDEX ix_relation_type ON relation(workspace_id, type);

CREATE TABLE event (
  id               uuid PRIMARY KEY,
  workspace_id     uuid NOT NULL REFERENCES workspace(id),
  project_id       uuid REFERENCES project(id),
  type             text NOT NULL,
  entity_type      text,
  entity_id        uuid,
  payload_json     jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at      timestamptz NOT NULL,
  origin_device_id uuid
);
CREATE INDEX ix_event_workspace_project_time ON event(workspace_id, project_id, occurred_at);

CREATE TRIGGER trg_event_append_only
BEFORE UPDATE OR DELETE ON event
FOR EACH ROW EXECUTE FUNCTION forbid_append_only_mutation();

CREATE TABLE snapshot (
  id               uuid PRIMARY KEY,
  project_id       uuid NOT NULL REFERENCES project(id),
  label            text,
  content_json     jsonb NOT NULL,
  created_at       timestamptz NOT NULL,
  origin_device_id uuid
);
CREATE INDEX ix_snapshot_project_time ON snapshot(project_id, created_at);

CREATE TRIGGER trg_snapshot_no_update
BEFORE UPDATE ON snapshot
FOR EACH ROW EXECUTE FUNCTION forbid_snapshot_update();

-- ---------------------------------------------------------------------------
-- Tables serveur de synchronisation (PostgreSQL uniquement)
-- ---------------------------------------------------------------------------
CREATE TABLE workspace_sync_state (
  workspace_id uuid PRIMARY KEY REFERENCES workspace(id),
  last_seq     bigint NOT NULL DEFAULT 0 CHECK (last_seq >= 0)
);

CREATE TABLE server_change (
  workspace_id        uuid NOT NULL REFERENCES workspace(id),
  seq                 bigint NOT NULL CHECK (seq >= 1),
  origin_operation_id uuid,
  entity_type         text NOT NULL,
  entity_id           uuid NOT NULL,
  entity_revision     bigint,
  aggregate_revision  bigint,
  deleted             boolean NOT NULL DEFAULT false,
  purged              boolean NOT NULL DEFAULT false,
  data_json           jsonb,
  created_at          timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, seq)
);

CREATE TABLE server_operation_receipt (
  operation_id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  device_id    uuid NOT NULL REFERENCES device(id),
  received_at  timestamptz NOT NULL DEFAULT now(),
  status       text NOT NULL CHECK (status IN ('Acknowledged', 'Conflict', 'Rejected')),
  result_json  jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX ix_receipt_workspace_time ON server_operation_receipt(workspace_id, received_at);

CREATE TABLE file_object (
  id           uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  source_id    uuid REFERENCES source(id) ON DELETE SET NULL,
  checksum     text NOT NULL,
  byte_size    bigint NOT NULL CHECK (byte_size >= 0),
  storage_key  text NOT NULL UNIQUE,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_file_object_workspace ON file_object(workspace_id);

COMMIT;
