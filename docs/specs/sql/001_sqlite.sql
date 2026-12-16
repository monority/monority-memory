-- MONORITY PROJECT MEMORY — Schéma SQLite initial (Desktop Local Core + Sync locale)
-- Version: 001 | Aligné sur docs/architecture/06-relational-schema.md (2026-12-15)
-- Pragmas recommandés à l'ouverture de chaque connexion :
--   PRAGMA foreign_keys = ON;
--   PRAGMA journal_mode = WAL;
--   PRAGMA synchronous = FULL;
--   PRAGMA busy_timeout = 5000;

PRAGMA foreign_keys = ON;

-- ---------------------------------------------------------------------------
-- Migrations
-- ---------------------------------------------------------------------------
CREATE TABLE schema_migration (
  version     INTEGER PRIMARY KEY,
  name        TEXT NOT NULL,
  applied_at  TEXT NOT NULL
);

-- ---------------------------------------------------------------------------
-- Workspace, Projets et Jalons
-- ---------------------------------------------------------------------------
CREATE TABLE workspace (
  id                 TEXT PRIMARY KEY,
  name               TEXT NOT NULL CHECK (length(trim(name)) > 0),
  settings_json      TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(settings_json)),
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL,
  deleted_at         TEXT,
  entity_revision    INTEGER NOT NULL DEFAULT 1,
  aggregate_revision INTEGER NOT NULL DEFAULT 1,
  origin_device_id   TEXT
);

CREATE TABLE project (
  id                 TEXT PRIMARY KEY,
  workspace_id       TEXT NOT NULL REFERENCES workspace(id),
  name               TEXT NOT NULL CHECK (length(trim(name)) > 0),
  description        TEXT,
  objective          TEXT,
  status             TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Paused', 'Archived')),
  phase              TEXT,
  summary            TEXT,
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL,
  deleted_at         TEXT,
  entity_revision    INTEGER NOT NULL DEFAULT 1,
  aggregate_revision INTEGER NOT NULL DEFAULT 1,
  origin_device_id   TEXT
);
CREATE INDEX ix_project_workspace_status ON project(workspace_id, status);

CREATE TABLE milestone (
  id                 TEXT PRIMARY KEY,
  project_id         TEXT NOT NULL REFERENCES project(id),
  title              TEXT NOT NULL CHECK (length(trim(title)) > 0),
  description        TEXT,
  target_date        TEXT,
  status             TEXT NOT NULL DEFAULT 'Planned' CHECK (status IN ('Planned', 'Reached', 'Missed', 'Cancelled')),
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL,
  deleted_at         TEXT,
  entity_revision    INTEGER NOT NULL DEFAULT 1,
  aggregate_revision INTEGER NOT NULL DEFAULT 1,
  origin_device_id   TEXT
);
CREATE INDEX ix_milestone_project_status ON milestone(project_id, status);

-- ---------------------------------------------------------------------------
-- Sources, rattachement multi-projets et découpage en chunks
-- ---------------------------------------------------------------------------
CREATE TABLE source (
  id                 TEXT PRIMARY KEY,
  workspace_id       TEXT NOT NULL REFERENCES workspace(id),
  kind               TEXT NOT NULL CHECK (kind IN ('conversation', 'file', 'text', 'url', 'note', 'import')),
  title              TEXT NOT NULL CHECK (length(trim(title)) > 0),
  origin_ref         TEXT,
  content_hash       TEXT NOT NULL CHECK (length(trim(content_hash)) > 0),
  original_content   TEXT NOT NULL,
  mime_type          TEXT,
  byte_size          INTEGER CHECK (byte_size IS NULL OR byte_size >= 0),
  captured_at        TEXT NOT NULL,
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL,
  deleted_at         TEXT,
  entity_revision    INTEGER NOT NULL DEFAULT 1,
  aggregate_revision INTEGER NOT NULL DEFAULT 1,
  origin_device_id   TEXT
);
CREATE INDEX ix_source_workspace_kind ON source(workspace_id, kind);
CREATE INDEX ix_source_workspace_hash ON source(workspace_id, content_hash) WHERE deleted_at IS NULL;

CREATE TRIGGER trg_source_immutable_content
BEFORE UPDATE OF original_content, content_hash ON source
WHEN OLD.original_content IS NOT NEW.original_content
  OR OLD.content_hash IS NOT NEW.content_hash
BEGIN
  SELECT RAISE(ABORT, 'source.original_content and content_hash are immutable');
END;

CREATE TABLE project_source (
  id                 TEXT PRIMARY KEY,
  workspace_id       TEXT NOT NULL REFERENCES workspace(id),
  project_id         TEXT NOT NULL REFERENCES project(id),
  source_id          TEXT NOT NULL REFERENCES source(id) ON DELETE CASCADE,
  linked_at          TEXT NOT NULL,
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL,
  deleted_at         TEXT,
  entity_revision    INTEGER NOT NULL DEFAULT 1,
  aggregate_revision INTEGER NOT NULL DEFAULT 1,
  origin_device_id   TEXT
);
CREATE UNIQUE INDEX ux_project_source_active
  ON project_source(project_id, source_id)
  WHERE deleted_at IS NULL;
CREATE INDEX ix_project_source_source ON project_source(source_id);

CREATE TABLE source_chunk (
  id           TEXT PRIMARY KEY,
  source_id    TEXT NOT NULL REFERENCES source(id) ON DELETE CASCADE,
  chunk_index  INTEGER NOT NULL CHECK (chunk_index >= 0),
  content      TEXT NOT NULL,
  char_start   INTEGER CHECK (char_start IS NULL OR char_start >= 0),
  char_end     INTEGER CHECK (char_end IS NULL OR char_end >= char_start),
  token_count  INTEGER CHECK (token_count IS NULL OR token_count >= 0),
  content_hash TEXT,
  UNIQUE (source_id, chunk_index)
);
CREATE INDEX ix_source_chunk_source ON source_chunk(source_id);

-- ---------------------------------------------------------------------------
-- Documents et versions immuables
-- ---------------------------------------------------------------------------
CREATE TABLE document (
  id                 TEXT PRIMARY KEY,
  project_id         TEXT NOT NULL REFERENCES project(id),
  title              TEXT NOT NULL CHECK (length(trim(title)) > 0),
  current_version_id TEXT REFERENCES document_version(id),
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL,
  deleted_at         TEXT,
  entity_revision    INTEGER NOT NULL DEFAULT 1,
  aggregate_revision INTEGER NOT NULL DEFAULT 1,
  origin_device_id   TEXT
);
CREATE INDEX ix_document_project ON document(project_id);

CREATE TABLE document_version (
  id                 TEXT PRIMARY KEY,
  document_id        TEXT NOT NULL REFERENCES document(id),
  version_number     INTEGER NOT NULL CHECK (version_number >= 1),
  content            TEXT NOT NULL,
  content_hash       TEXT NOT NULL,
  status             TEXT NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Active', 'Superseded', 'Archived')),
  created_by         TEXT,
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL,
  deleted_at         TEXT,
  entity_revision    INTEGER NOT NULL DEFAULT 1,
  aggregate_revision INTEGER NOT NULL DEFAULT 1,
  origin_device_id   TEXT,
  UNIQUE (document_id, version_number)
);
CREATE UNIQUE INDEX ux_document_one_active
  ON document_version(document_id)
  WHERE status = 'Active' AND deleted_at IS NULL;

CREATE TRIGGER trg_document_version_immutable_published
BEFORE UPDATE OF content, content_hash ON document_version
WHEN OLD.status IN ('Active', 'Superseded', 'Archived')
  AND (OLD.content IS NOT NEW.content OR OLD.content_hash IS NOT NEW.content_hash)
BEGIN
  SELECT RAISE(ABORT, 'published document_version content is immutable');
END;

-- ---------------------------------------------------------------------------
-- Décisions, Connaissances, Questions ouvertes et Historique de révisions
-- ---------------------------------------------------------------------------
CREATE TABLE decision (
  id                 TEXT PRIMARY KEY,
  project_id         TEXT NOT NULL REFERENCES project(id),
  question           TEXT NOT NULL CHECK (length(trim(question)) > 0),
  context            TEXT,
  choice             TEXT NOT NULL CHECK (length(trim(choice)) > 0),
  reasoning          TEXT,
  alternatives_json  TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(alternatives_json)),
  consequences_json  TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(consequences_json)),
  status             TEXT NOT NULL DEFAULT 'Proposed' CHECK (status IN ('Proposed', 'Validated', 'Superseded', 'Rejected', 'Archived')),
  validated_at       TEXT,
  validated_by       TEXT,
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL,
  deleted_at         TEXT,
  entity_revision    INTEGER NOT NULL DEFAULT 1,
  aggregate_revision INTEGER NOT NULL DEFAULT 1,
  origin_device_id   TEXT
);
CREATE INDEX ix_decision_project_status ON decision(project_id, status);

CREATE TABLE decision_revision (
  id               TEXT PRIMARY KEY,
  decision_id      TEXT NOT NULL REFERENCES decision(id),
  revision_number  INTEGER NOT NULL CHECK (revision_number >= 1),
  snapshot_json    TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  change_reason    TEXT,
  changed_by       TEXT,
  created_at       TEXT NOT NULL,
  origin_device_id TEXT,
  UNIQUE (decision_id, revision_number)
);

CREATE TRIGGER trg_decision_revision_no_update
BEFORE UPDATE ON decision_revision
BEGIN
  SELECT RAISE(ABORT, 'decision_revision is append-only');
END;

CREATE TRIGGER trg_decision_revision_no_delete
BEFORE DELETE ON decision_revision
BEGIN
  SELECT RAISE(ABORT, 'decision_revision is append-only');
END;

CREATE TABLE knowledge_item (
  id                 TEXT PRIMARY KEY,
  project_id         TEXT NOT NULL REFERENCES project(id),
  category           TEXT NOT NULL CHECK (category IN (
                       'objective', 'constraint', 'principle', 'hypothesis', 'concept',
                       'business_rule', 'convention', 'technical_choice', 'risk', 'reference'
                     )),
  title              TEXT NOT NULL CHECK (length(trim(title)) > 0),
  body               TEXT NOT NULL CHECK (length(trim(body)) > 0),
  status             TEXT NOT NULL DEFAULT 'Proposed' CHECK (status IN ('Proposed', 'Confirmed', 'Historical', 'Superseded', 'Rejected', 'Archived')),
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL,
  deleted_at         TEXT,
  entity_revision    INTEGER NOT NULL DEFAULT 1,
  aggregate_revision INTEGER NOT NULL DEFAULT 1,
  origin_device_id   TEXT
);
CREATE INDEX ix_knowledge_project_status ON knowledge_item(project_id, status);
CREATE INDEX ix_knowledge_project_category ON knowledge_item(project_id, category);

CREATE TABLE knowledge_item_revision (
  id                TEXT PRIMARY KEY,
  knowledge_item_id TEXT NOT NULL REFERENCES knowledge_item(id),
  revision_number   INTEGER NOT NULL CHECK (revision_number >= 1),
  snapshot_json     TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  change_reason     TEXT,
  changed_by        TEXT,
  created_at        TEXT NOT NULL,
  origin_device_id  TEXT,
  UNIQUE (knowledge_item_id, revision_number)
);

CREATE TRIGGER trg_knowledge_revision_no_update
BEFORE UPDATE ON knowledge_item_revision
BEGIN
  SELECT RAISE(ABORT, 'knowledge_item_revision is append-only');
END;

CREATE TRIGGER trg_knowledge_revision_no_delete
BEFORE DELETE ON knowledge_item_revision
BEGIN
  SELECT RAISE(ABORT, 'knowledge_item_revision is append-only');
END;

CREATE TABLE open_question (
  id                      TEXT PRIMARY KEY,
  project_id              TEXT NOT NULL REFERENCES project(id),
  question                TEXT NOT NULL CHECK (length(trim(question)) > 0),
  context                 TEXT,
  status                  TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Answered', 'Deferred', 'Dismissed')),
  resolved_by_entity_type TEXT CHECK (resolved_by_entity_type IS NULL OR resolved_by_entity_type IN ('decision', 'knowledge_item', 'document')),
  resolved_by_entity_id   TEXT,
  created_at              TEXT NOT NULL,
  updated_at              TEXT NOT NULL,
  deleted_at              TEXT,
  entity_revision         INTEGER NOT NULL DEFAULT 1,
  aggregate_revision      INTEGER NOT NULL DEFAULT 1,
  origin_device_id        TEXT
);
CREATE INDEX ix_open_question_project_status ON open_question(project_id, status);

-- ---------------------------------------------------------------------------
-- Imports et Propositions IA
-- ---------------------------------------------------------------------------
CREATE TABLE import_job (
  id                 TEXT PRIMARY KEY,
  workspace_id       TEXT NOT NULL REFERENCES workspace(id),
  project_id         TEXT REFERENCES project(id),
  source_id          TEXT REFERENCES source(id) ON DELETE SET NULL,
  kind               TEXT NOT NULL,
  file_name          TEXT,
  status             TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Running', 'Completed', 'Failed', 'Cancelled')),
  attempt            INTEGER NOT NULL DEFAULT 1 CHECK (attempt >= 1),
  error_json         TEXT CHECK (error_json IS NULL OR json_valid(error_json)),
  result_json        TEXT CHECK (result_json IS NULL OR json_valid(result_json)),
  started_at         TEXT,
  finished_at        TEXT,
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL,
  deleted_at         TEXT,
  entity_revision    INTEGER NOT NULL DEFAULT 1,
  aggregate_revision INTEGER NOT NULL DEFAULT 1,
  origin_device_id   TEXT
);
CREATE INDEX ix_import_job_workspace_status ON import_job(workspace_id, status);

CREATE TABLE ai_proposal (
  id                 TEXT PRIMARY KEY,
  workspace_id       TEXT NOT NULL REFERENCES workspace(id),
  project_id         TEXT REFERENCES project(id),
  import_job_id      TEXT REFERENCES import_job(id),
  task_type          TEXT NOT NULL,
  content_json       TEXT NOT NULL CHECK (json_valid(content_json)),
  provider           TEXT,
  model              TEXT,
  prompt_version     TEXT,
  status             TEXT NOT NULL DEFAULT 'Proposed' CHECK (status IN ('Proposed', 'Accepted', 'Rejected', 'Deferred')),
  generated_at       TEXT NOT NULL,
  reviewed_at        TEXT,
  reviewed_by        TEXT,
  target_entity_type TEXT CHECK (target_entity_type IS NULL OR target_entity_type IN ('decision', 'knowledge_item', 'open_question', 'relation', 'document_version')),
  target_entity_id   TEXT,
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL,
  deleted_at         TEXT,
  entity_revision    INTEGER NOT NULL DEFAULT 1,
  aggregate_revision INTEGER NOT NULL DEFAULT 1,
  origin_device_id   TEXT
);
CREATE INDEX ix_ai_proposal_workspace_project_status ON ai_proposal(workspace_id, project_id, status);

CREATE TRIGGER trg_ai_proposal_immutable_content
BEFORE UPDATE OF content_json ON ai_proposal
WHEN OLD.content_json IS NOT NEW.content_json
BEGIN
  SELECT RAISE(ABORT, 'ai_proposal.content_json is immutable');
END;

CREATE TABLE ai_proposal_source_ref (
  id            TEXT PRIMARY KEY,
  proposal_id   TEXT NOT NULL REFERENCES ai_proposal(id) ON DELETE CASCADE,
  source_id     TEXT REFERENCES source(id) ON DELETE SET NULL,
  chunk_id      TEXT REFERENCES source_chunk(id) ON DELETE SET NULL,
  quote         TEXT,
  char_start    INTEGER CHECK (char_start IS NULL OR char_start >= 0),
  char_end      INTEGER CHECK (char_end IS NULL OR char_end >= char_start),
  source_purged INTEGER NOT NULL DEFAULT 0 CHECK (source_purged IN (0, 1))
);
CREATE INDEX ix_ai_proposal_ref_proposal ON ai_proposal_source_ref(proposal_id);
CREATE INDEX ix_ai_proposal_ref_source ON ai_proposal_source_ref(source_id);

-- ---------------------------------------------------------------------------
-- Provenance, Relations, Événements et Snapshots
-- ---------------------------------------------------------------------------
CREATE TABLE provenance (
  id                 TEXT PRIMARY KEY,
  workspace_id       TEXT NOT NULL REFERENCES workspace(id),
  target_type        TEXT NOT NULL CHECK (target_type IN ('decision', 'knowledge_item', 'open_question', 'document_version')),
  target_id          TEXT NOT NULL,
  source_id          TEXT REFERENCES source(id) ON DELETE SET NULL,
  source_chunk_id    TEXT REFERENCES source_chunk(id) ON DELETE SET NULL,
  quote              TEXT,
  char_start         INTEGER CHECK (char_start IS NULL OR char_start >= 0),
  char_end           INTEGER CHECK (char_end IS NULL OR char_end >= char_start),
  captured_at        TEXT NOT NULL,
  extraction_method  TEXT NOT NULL CHECK (extraction_method IN ('manual', 'import', 'ai')),
  provider           TEXT,
  model              TEXT,
  proposal_id        TEXT REFERENCES ai_proposal(id) ON DELETE SET NULL,
  source_purged      INTEGER NOT NULL DEFAULT 0 CHECK (source_purged IN (0, 1)),
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL,
  deleted_at         TEXT,
  entity_revision    INTEGER NOT NULL DEFAULT 1,
  aggregate_revision INTEGER NOT NULL DEFAULT 1,
  origin_device_id   TEXT
);
CREATE INDEX ix_provenance_target ON provenance(target_type, target_id);
CREATE INDEX ix_provenance_source ON provenance(source_id);

CREATE TABLE relation (
  id                 TEXT PRIMARY KEY,
  workspace_id       TEXT NOT NULL REFERENCES workspace(id),
  from_type          TEXT NOT NULL,
  from_id            TEXT NOT NULL,
  to_type            TEXT NOT NULL,
  to_id              TEXT NOT NULL,
  type               TEXT NOT NULL CHECK (type IN (
                       'justifies', 'concerns', 'formalizes', 'supersedes',
                       'produced', 'modifies', 'resolves', 'relates_to'
                     )),
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL,
  deleted_at         TEXT,
  entity_revision    INTEGER NOT NULL DEFAULT 1,
  aggregate_revision INTEGER NOT NULL DEFAULT 1,
  origin_device_id   TEXT
);
CREATE UNIQUE INDEX ux_relation_active
  ON relation(workspace_id, from_type, from_id, to_type, to_id, type)
  WHERE deleted_at IS NULL;
CREATE INDEX ix_relation_from ON relation(workspace_id, from_type, from_id);
CREATE INDEX ix_relation_to ON relation(workspace_id, to_type, to_id);
CREATE INDEX ix_relation_type ON relation(workspace_id, type);

CREATE TABLE event (
  id               TEXT PRIMARY KEY,
  workspace_id     TEXT NOT NULL REFERENCES workspace(id),
  project_id       TEXT REFERENCES project(id),
  type             TEXT NOT NULL,
  entity_type      TEXT,
  entity_id        TEXT,
  payload_json     TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(payload_json)),
  occurred_at      TEXT NOT NULL,
  origin_device_id TEXT
);
CREATE INDEX ix_event_workspace_project_time ON event(workspace_id, project_id, occurred_at);

CREATE TRIGGER trg_event_no_update
BEFORE UPDATE ON event
BEGIN
  SELECT RAISE(ABORT, 'event is append-only');
END;

CREATE TRIGGER trg_event_no_delete
BEFORE DELETE ON event
BEGIN
  SELECT RAISE(ABORT, 'event is append-only');
END;

CREATE TABLE snapshot (
  id               TEXT PRIMARY KEY,
  project_id       TEXT NOT NULL REFERENCES project(id),
  label            TEXT,
  content_json     TEXT NOT NULL CHECK (json_valid(content_json)),
  created_at       TEXT NOT NULL,
  origin_device_id TEXT
);
CREATE INDEX ix_snapshot_project_time ON snapshot(project_id, created_at);

CREATE TRIGGER trg_snapshot_no_update
BEFORE UPDATE ON snapshot
BEGIN
  SELECT RAISE(ABORT, 'snapshot is immutable');
END;

-- ---------------------------------------------------------------------------
-- Tables locales de synchronisation (SQLite uniquement)
-- ---------------------------------------------------------------------------
CREATE TABLE sync_outbox (
  operation_id                TEXT PRIMARY KEY,
  workspace_id                TEXT NOT NULL,
  project_id                  TEXT,
  aggregate_type              TEXT NOT NULL,
  aggregate_id                TEXT NOT NULL,
  entity_type                 TEXT NOT NULL,
  entity_id                   TEXT NOT NULL,
  operation_type              TEXT NOT NULL CHECK (operation_type IN ('create', 'update', 'command', 'composite', 'delete')),
  command                     TEXT,
  expected_entity_revision    INTEGER,
  expected_aggregate_revision INTEGER,
  preconditions_json          TEXT CHECK (preconditions_json IS NULL OR json_valid(preconditions_json)),
  base_fields_json            TEXT CHECK (base_fields_json IS NULL OR json_valid(base_fields_json)),
  payload_json                TEXT NOT NULL CHECK (json_valid(payload_json)),
  schema_version              INTEGER NOT NULL CHECK (schema_version >= 1),
  created_at                  TEXT NOT NULL,
  state                       TEXT NOT NULL DEFAULT 'Pending' CHECK (state IN ('Pending', 'InFlight', 'Acknowledged', 'Conflict', 'Rejected')),
  attempt_count               INTEGER NOT NULL DEFAULT 0,
  next_attempt_at             TEXT,
  last_error_json             TEXT CHECK (last_error_json IS NULL OR json_valid(last_error_json)),
  acknowledged_at             TEXT
);
CREATE INDEX ix_outbox_ready ON sync_outbox(state, next_attempt_at);
CREATE INDEX ix_outbox_aggregate ON sync_outbox(aggregate_id, created_at);
CREATE INDEX ix_outbox_entity_dirty ON sync_outbox(entity_type, entity_id, state);

CREATE TABLE sync_server_shadow (
  entity_type       TEXT NOT NULL,
  entity_id         TEXT NOT NULL,
  server_revision   INTEGER NOT NULL,
  server_state_json TEXT NOT NULL CHECK (json_valid(server_state_json)),
  updated_at        TEXT NOT NULL,
  PRIMARY KEY (entity_type, entity_id)
);

CREATE TABLE sync_cursor (
  workspace_id TEXT PRIMARY KEY,
  cursor       TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);

CREATE TABLE device (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  platform      TEXT NOT NULL,
  registered_at TEXT NOT NULL,
  revoked_at    TEXT,
  last_seen_at  TEXT
);

CREATE TABLE local_setting (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- ---------------------------------------------------------------------------
-- Recherche plein texte locale (SQLite FTS5)
-- ---------------------------------------------------------------------------
CREATE TABLE search_entry (
  rowid        INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id TEXT NOT NULL,
  entity_type  TEXT NOT NULL CHECK (entity_type IN ('source_chunk', 'document_version', 'decision', 'knowledge_item', 'open_question')),
  entity_id    TEXT NOT NULL,
  project_id   TEXT,
  title        TEXT NOT NULL DEFAULT '',
  body         TEXT NOT NULL,
  UNIQUE (entity_type, entity_id)
);
CREATE INDEX ix_search_entry_workspace_project ON search_entry(workspace_id, project_id);

CREATE VIRTUAL TABLE search_fts USING fts5(
  title,
  body,
  content='search_entry',
  content_rowid='rowid',
  tokenize='unicode61 remove_diacritics 2'
);

CREATE TRIGGER trg_search_entry_ai AFTER INSERT ON search_entry BEGIN
  INSERT INTO search_fts(rowid, title, body) VALUES (new.rowid, new.title, new.body);
END;

CREATE TRIGGER trg_search_entry_ad AFTER DELETE ON search_entry BEGIN
  INSERT INTO search_fts(search_fts, rowid, title, body) VALUES ('delete', old.rowid, old.title, old.body);
END;

CREATE TRIGGER trg_search_entry_au AFTER UPDATE ON search_entry BEGIN
  INSERT INTO search_fts(search_fts, rowid, title, body) VALUES ('delete', old.rowid, old.title, old.body);
  INSERT INTO search_fts(rowid, title, body) VALUES (new.rowid, new.title, new.body);
END;
