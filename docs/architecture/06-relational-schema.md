# 06 — Schéma relationnel détaillé

- **Statut :** Draft
- **Source :** `monority-memory-setup.md` §7
- **Décisions liées :** D2, D11
- **Dernière mise à jour :** 2026-12-11

Schéma logique partagé entre SQLite (Desktop) et PostgreSQL (Cloud). Les spécificités plates-formes sont signalées.

## Conventions

| Concept | SQLite | PostgreSQL |
|---|---|---|
| Identifiant UUIDv7 | `TEXT` (36) | `uuid` |
| Horodatage UTC | `TEXT` ISO 8601 | `timestamptz` |
| Énumération | `TEXT` + `CHECK` | `TEXT` + `CHECK` |
| JSON | `TEXT` + `CHECK (json_valid(col))` | `jsonb` |
| Booléen | `INTEGER` 0/1 | `boolean` |
| Révision | `INTEGER` | `bigint` |
| Monnaie / compteur | `INTEGER` | `bigint` |

**Pragmas SQLite (Desktop) :** `foreign_keys = ON`, `journal_mode = WAL`, `synchronous = FULL` (durabilité des opérations locales, à réévaluer après mesure), `busy_timeout = 5000`.

## Colonnes communes aux entités métier

```
id                 TEXT PRIMARY KEY
created_at         TEXT NOT NULL
updated_at         TEXT NOT NULL
deleted_at         TEXT                     -- suppression logique
entity_revision    INTEGER NOT NULL DEFAULT 1
aggregate_revision INTEGER NOT NULL DEFAULT 1
origin_device_id   TEXT
```

`origin_device_id` est une métadonnée de synchronisation, jamais une donnée métier affichée.

## Tables métier

### Workspace et projets

```
workspace (
  id, name, settings_json,
  created_at, updated_at, deleted_at, aggregate_revision
)

project (
  id, workspace_id NOT NULL REFERENCES workspace(id),
  name NOT NULL, description, objective,
  status CHECK IN ('Active','Paused','Archived'),
  phase, summary,
  created_at, updated_at, deleted_at,
  entity_revision, aggregate_revision
)

milestone (
  id, project_id NOT NULL REFERENCES project(id),
  title NOT NULL, description, target_date,
  status CHECK IN ('Planned','Reached','Missed','Cancelled'),
  created_at, updated_at, deleted_at
)
```

### Sources

```
source (
  id, project_id REFERENCES project(id),          -- NULL = Inbox
  kind CHECK IN ('conversation','file','text','url','note','import'),
  title, origin_ref, content_hash NOT NULL,
  original_content NOT NULL,                      -- immuable
  mime_type, byte_size, captured_at,
  created_at, updated_at, deleted_at,
  entity_revision, aggregate_revision
)

source_chunk (
  id, source_id NOT NULL REFERENCES source(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL,
  content NOT NULL, char_start, char_end, token_count,
  content_hash,
  UNIQUE (source_id, chunk_index)
)
```

`original_content` et `content_hash` sont protégés par trigger contre toute mise à jour.

### Documents

```
document (
  id, project_id NOT NULL REFERENCES project(id),
  title NOT NULL, current_version_id,
  created_at, updated_at, deleted_at
)

document_version (
  id, document_id NOT NULL REFERENCES document(id),
  version_number INTEGER NOT NULL,
  content NOT NULL, content_hash NOT NULL,
  status CHECK IN ('Draft','Active','Superseded','Archived'),
  created_by, created_at,
  UNIQUE (document_id, version_number)
)
```

Intégrité : au plus une version `Active` par document.

```sql
CREATE UNIQUE INDEX ux_document_one_active
  ON document_version(document_id) WHERE status = 'Active';
```

### Décisions et connaissances

```
decision (
  id, project_id NOT NULL REFERENCES project(id),
  question NOT NULL, context, choice NOT NULL, reasoning,
  alternatives_json NOT NULL DEFAULT '[]',
  consequences_json NOT NULL DEFAULT '[]',
  status CHECK IN ('Proposed','Validated','Superseded','Rejected','Archived'),
  supersedes_id REFERENCES decision(id),
  superseded_by_id REFERENCES decision(id),
  validated_at, validated_by,
  created_at, updated_at, deleted_at,
  entity_revision, aggregate_revision
)

knowledge_item (
  id, project_id NOT NULL REFERENCES project(id),
  category CHECK IN ('objective','constraint','principle','hypothesis','concept',
                     'business_rule','convention','technical_choice','risk','reference'),
  title NOT NULL, body NOT NULL,
  status CHECK IN ('Proposed','Confirmed','Historical','Superseded','Rejected'),
  superseded_by_id REFERENCES knowledge_item(id),
  created_at, updated_at, deleted_at,
  entity_revision, aggregate_revision
)
```

### Relations, événements, snapshots

```
relation (
  id,
  from_type NOT NULL, from_id NOT NULL,
  to_type NOT NULL, to_id NOT NULL,
  type CHECK IN ('justifies','concerns','formalizes','supersedes','produced','modifies','relates_to'),
  created_at, deleted_at
)
CREATE UNIQUE INDEX ux_relation_active
  ON relation(from_type, from_id, to_type, to_id, type)
  WHERE deleted_at IS NULL;

event (                                         -- append-only
  id, project_id NOT NULL REFERENCES project(id),
  type NOT NULL, entity_type, entity_id,
  payload_json NOT NULL DEFAULT '{}',
  occurred_at NOT NULL, origin_device_id
)

snapshot (
  id, project_id NOT NULL REFERENCES project(id),
  label, content_json NOT NULL, created_at
)
```

Les relations sont polymorphes : l'intégrité des extrémités est vérifiée par le domaine et par une tâche de contrôle périodique (`relation_endpoint_exists`).

Trigger append-only :

```sql
CREATE TRIGGER event_no_update BEFORE UPDATE ON event
BEGIN SELECT RAISE(ABORT, 'event is append-only'); END;
CREATE TRIGGER event_no_delete BEFORE DELETE ON event
BEGIN SELECT RAISE(ABORT, 'event is append-only'); END;
```

### Imports et IA

```
import_job (
  id, project_id REFERENCES project(id), source_id REFERENCES source(id),
  kind, file_name, status CHECK IN ('Pending','Running','Completed','Failed','Cancelled'),
  attempt INTEGER NOT NULL DEFAULT 1,
  error_json, result_json,
  started_at, finished_at, created_at
)

ai_proposal (
  id, project_id NOT NULL REFERENCES project(id),
  import_job_id REFERENCES import_job(id),
  task_type NOT NULL,
  content_json NOT NULL,
  provider, model, prompt_version,
  status CHECK IN ('Proposed','Accepted','Rejected','Deferred'),
  generated_at NOT NULL, reviewed_at, reviewed_by,
  target_entity_id
)

ai_proposal_source_ref (
  id, proposal_id NOT NULL REFERENCES ai_proposal(id) ON DELETE CASCADE,
  source_id NOT NULL REFERENCES source(id),
  chunk_id REFERENCES source_chunk(id),
  quote, char_start, char_end
)
```

## Tables locales de synchronisation (SQLite)

```
sync_outbox (
  operation_id TEXT PRIMARY KEY,
  workspace_id NOT NULL, project_id,
  aggregate_type NOT NULL, aggregate_id NOT NULL,
  entity_type NOT NULL, entity_id NOT NULL,
  operation_type CHECK IN ('create','update','command','delete'),
  command,
  expected_entity_revision, expected_aggregate_revision,
  payload_json NOT NULL, schema_version INTEGER NOT NULL,
  created_at NOT NULL,
  state CHECK IN ('Pending','InFlight','Acknowledged','Conflict','Rejected') DEFAULT 'Pending',
  attempt_count INTEGER DEFAULT 0,
  next_attempt_at, last_error_json, acknowledged_at
)
CREATE INDEX ix_outbox_ready ON sync_outbox(state, next_attempt_at);
CREATE INDEX ix_outbox_aggregate ON sync_outbox(aggregate_id, created_at);

sync_cursor (workspace_id PRIMARY KEY, cursor NOT NULL, updated_at NOT NULL)
device (id PRIMARY KEY, name, platform, registered_at, revoked_at, last_seen_at)
local_setting (key PRIMARY KEY, value NOT NULL)
```

**Règle :** l'insertion dans `sync_outbox` fait partie de la même transaction que la mutation métier.

## Tables serveur (PostgreSQL, P1)

```
account (id uuid PK, email, password_hash?, created_at, deleted_at)
workspace_member (workspace_id, account_id, role CHECK IN ('owner','editor','viewer'), PRIMARY KEY(workspace_id, account_id))

server_change (                                  -- flux de pull
  seq BIGSERIAL PRIMARY KEY,
  workspace_id uuid NOT NULL,
  entity_type NOT NULL, entity_id uuid NOT NULL,
  entity_revision bigint, deleted boolean DEFAULT false,
  data_json jsonb,
  created_at timestamptz NOT NULL
)
CREATE INDEX ix_change_workspace_seq ON server_change(workspace_id, seq);

server_operation_receipt (                       -- idempotence
  operation_id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL, device_id uuid NOT NULL,
  received_at timestamptz NOT NULL,
  status, result_json jsonb
)

file_object (
  id uuid PK, workspace_id uuid NOT NULL,
  checksum NOT NULL, byte_size bigint, storage_key NOT NULL,
  created_at timestamptz NOT NULL
)
```

## Recherche plein texte (SQLite FTS5)

Table de contenu applicative + index FTS externe :

```sql
CREATE TABLE search_entry (
  rowid INTEGER PRIMARY KEY AUTOINCREMENT,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  project_id TEXT,
  title TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL,
  UNIQUE(entity_type, entity_id)
);

CREATE VIRTUAL TABLE search_fts USING fts5(
  title, body,
  content='search_entry', content_rowid='rowid',
  tokenize='unicode61 remove_diacritics 2'
);
```

- Indexation des sources (chunks), versions de documents, décisions et connaissances.
- Mise à jour dans la **même transaction** que l'écriture métier.
- Recherche avec `snippet()` et filtre `project_id`.
- La recherche sémantique (P2) aura son propre index, distinct.

## Index principaux

| Table | Index |
|---|---|
| project | `(workspace_id, status)` |
| source | `(project_id, kind)` |
| decision | `(project_id, status)`, `(supersedes_id)` |
| knowledge_item | `(project_id, status)` |
| relation | `(from_type, from_id)`, `(to_type, to_id)` |
| event | `(project_id, occurred_at)` |
| ai_proposal | `(project_id, status)` |
| sync_outbox | `(state, next_attempt_at)`, `(aggregate_id, created_at)` |
| server_change | `(workspace_id, seq)` |

## Format d'export JSON

```json
{
  "format": "monority-memory-export",
  "schema_version": 1,
  "exported_at": "2026-12-11T10:00:00Z",
  "workspace": {},
  "projects": [],
  "sources": [],
  "source_chunks": [],
  "documents": [],
  "document_versions": [],
  "decisions": [],
  "knowledge_items": [],
  "relations": [],
  "events": [],
  "snapshots": [],
  "ai_proposals": []
}
```

**Exclus de l'export :** outbox, curseurs, appareils, jetons, clés API, réglages locaux.

## Migrations

- SQLite : table `schema_migration(version, applied_at)` ; une migration par transaction ; sauvegarde automatique avant migration.
- PostgreSQL : migrations SQL numérotées versionnées dans le dépôt serveur.
- Toute migration est testée sur une base de version précédente.
- Un downgrade n'est jamais supposé : restauration de sauvegarde si nécessaire.

## Contrôles d'intégrité

- `PRAGMA foreign_key_check` et `PRAGMA integrity_check` au démarrage ou en tâche de fond.
- Vérification périodique des extrémités de relations.
- Vérification « une seule version Active par document ».
- Détection des orphelins après suppression logique.

## Points ouverts

- ORM ou accès SQL direct côté serveur.
- Chiffrement de colonnes sensibles (si nécessaire).
- Partitionnement ou purge de `server_change`.
- Index de recherche côté PostgreSQL pour le Web.
