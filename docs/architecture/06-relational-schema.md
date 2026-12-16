# 06 — Schéma relationnel détaillé

- **Statut :** Validé *(DDL exécutable vérifié : [`001_sqlite.sql`](../specs/sql/001_sqlite.sql) & [`001_postgres.sql`](../specs/sql/001_postgres.sql))*
- **Source :** `monority-memory-setup.md` §7
- **Décisions liées :** D2, D11
- **Dernière mise à jour :** 2026-12-15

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

## Colonnes communes aux entités mutables synchronisées

Toutes les entités métier mutables portent les colonnes suivantes :

```
id                 TEXT PRIMARY KEY
created_at         TEXT NOT NULL
updated_at         TEXT NOT NULL
deleted_at         TEXT                     -- suppression logique (tombstone)
entity_revision    INTEGER NOT NULL DEFAULT 1
aggregate_revision INTEGER NOT NULL DEFAULT 1
origin_device_id   TEXT
```

`origin_device_id` est une métadonnée de synchronisation, jamais une donnée métier affichée. Les tables strictement append-only (`event`, `decision_revision`, `knowledge_item_revision`, `snapshot`) n'ont pas `updated_at` ni `deleted_at`.

## Tables métier

### Workspace, projets et jalons

```
workspace (
  id, name NOT NULL, settings_json NOT NULL DEFAULT '{}',
  created_at, updated_at, deleted_at,
  entity_revision, aggregate_revision, origin_device_id
)

project (
  id, workspace_id NOT NULL REFERENCES workspace(id),
  name NOT NULL, description, objective,
  status CHECK IN ('Active','Paused','Archived') DEFAULT 'Active',
  phase, summary,
  created_at, updated_at, deleted_at,
  entity_revision, aggregate_revision, origin_device_id
)

milestone (                                       -- optionnel / P1
  id, project_id NOT NULL REFERENCES project(id),
  title NOT NULL, description, target_date,
  status CHECK IN ('Planned','Reached','Missed','Cancelled') DEFAULT 'Planned',
  created_at, updated_at, deleted_at,
  entity_revision, aggregate_revision, origin_device_id
)
```

### Sources et rattachement multi-projets

```
source (
  id, workspace_id NOT NULL REFERENCES workspace(id),
  kind CHECK IN ('conversation','file','text','url','note','import'),
  title NOT NULL, origin_ref, content_hash NOT NULL,
  original_content NOT NULL,                      -- immuable (sauf purge physique)
  mime_type, byte_size, captured_at NOT NULL,
  created_at, updated_at, deleted_at,
  entity_revision, aggregate_revision, origin_device_id
)

project_source (                                  -- 0 lien actif = Inbox du workspace
  id,
  workspace_id NOT NULL REFERENCES workspace(id),
  project_id NOT NULL REFERENCES project(id),
  source_id NOT NULL REFERENCES source(id) ON DELETE CASCADE,
  linked_at NOT NULL,
  created_at, updated_at, deleted_at,
  entity_revision, aggregate_revision, origin_device_id
)
CREATE UNIQUE INDEX ux_project_source_active
  ON project_source(project_id, source_id)
  WHERE deleted_at IS NULL;

source_chunk (
  id, source_id NOT NULL REFERENCES source(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL,
  content NOT NULL, char_start, char_end, token_count,
  content_hash,
  UNIQUE (source_id, chunk_index)
)
```

- `original_content` et `content_hash` sont protégés par trigger contre toute mise à jour (`UPDATE`).
- La détection de doublon d'import s'appuie sur `(workspace_id, content_hash) WHERE deleted_at IS NULL`.

### Documents et versions

```
document (
  id, project_id NOT NULL REFERENCES project(id),
  title NOT NULL, current_version_id,
  created_at, updated_at, deleted_at,
  entity_revision, aggregate_revision, origin_device_id
)

document_version (
  id, document_id NOT NULL REFERENCES document(id),
  version_number INTEGER NOT NULL,
  content NOT NULL, content_hash NOT NULL,
  status CHECK IN ('Draft','Active','Superseded','Archived') DEFAULT 'Draft',
  created_by,
  created_at, updated_at, deleted_at,
  entity_revision, aggregate_revision, origin_device_id,
  UNIQUE (document_id, version_number)
)
```

Intégrité : au plus une version `Active` non supprimée par document. Dans la transaction de publication (`PublishDocumentVersion`), la version précédente passe `Superseded` **avant** le passage de la nouvelle en `Active`.

```sql
CREATE UNIQUE INDEX ux_document_one_active
  ON document_version(document_id)
  WHERE status = 'Active' AND deleted_at IS NULL;
```

### Décisions, connaissances, questions ouvertes et historique de révisions

```
decision (
  id, project_id NOT NULL REFERENCES project(id),
  question NOT NULL, context, choice NOT NULL, reasoning,
  alternatives_json NOT NULL DEFAULT '[]',
  consequences_json NOT NULL DEFAULT '[]',
  status CHECK IN ('Proposed','Validated','Superseded','Rejected','Archived'),
  validated_at, validated_by,
  created_at, updated_at, deleted_at,
  entity_revision, aggregate_revision, origin_device_id
)

decision_revision (                               -- append-only
  id, decision_id NOT NULL REFERENCES decision(id),
  revision_number INTEGER NOT NULL,
  snapshot_json NOT NULL,
  change_reason, changed_by,
  created_at NOT NULL, origin_device_id,
  UNIQUE (decision_id, revision_number)
)

knowledge_item (
  id, project_id NOT NULL REFERENCES project(id),
  category CHECK IN ('objective','constraint','principle','hypothesis','concept',
                     'business_rule','convention','technical_choice','risk','reference'),
  title NOT NULL, body NOT NULL,
  status CHECK IN ('Proposed','Confirmed','Historical','Superseded','Rejected','Archived'),
  created_at, updated_at, deleted_at,
  entity_revision, aggregate_revision, origin_device_id
)

knowledge_item_revision (                         -- append-only
  id, knowledge_item_id NOT NULL REFERENCES knowledge_item(id),
  revision_number INTEGER NOT NULL,
  snapshot_json NOT NULL,
  change_reason, changed_by,
  created_at NOT NULL, origin_device_id,
  UNIQUE (knowledge_item_id, revision_number)
)

open_question (
  id, project_id NOT NULL REFERENCES project(id),
  question NOT NULL, context,
  status CHECK IN ('Open','Answered','Deferred','Dismissed') DEFAULT 'Open',
  resolved_by_entity_type CHECK IN ('decision','knowledge_item','document'),
  resolved_by_entity_id,
  created_at, updated_at, deleted_at,
  entity_revision, aggregate_revision, origin_device_id
)
```

> Les liens de remplacement (`supersedes`) sont stockés **uniquement** dans `relation` (`type = 'supersedes'`). Les tables `decision_revision` et `knowledge_item_revision` sont protégées par triggers `BEFORE UPDATE` / `BEFORE DELETE` (append-only).

### Provenance, relations, événements et snapshots

```
provenance (
  id,
  workspace_id NOT NULL REFERENCES workspace(id),
  target_type CHECK IN ('decision','knowledge_item','open_question','document_version') NOT NULL,
  target_id NOT NULL,
  source_id REFERENCES source(id) ON DELETE SET NULL,
  source_chunk_id REFERENCES source_chunk(id) ON DELETE SET NULL,
  quote, char_start, char_end,
  captured_at NOT NULL,
  extraction_method CHECK IN ('manual','import','ai') NOT NULL,
  provider, model,
  proposal_id REFERENCES ai_proposal(id) ON DELETE SET NULL,
  source_purged INTEGER NOT NULL DEFAULT 0,       -- boolean en PostgreSQL
  created_at, updated_at, deleted_at,
  entity_revision, aggregate_revision, origin_device_id
)

relation (
  id,
  workspace_id NOT NULL REFERENCES workspace(id),
  from_type NOT NULL, from_id NOT NULL,
  to_type NOT NULL, to_id NOT NULL,
  type CHECK IN ('justifies','concerns','formalizes','supersedes','produced','modifies','resolves','relates_to'),
  created_at, updated_at, deleted_at,
  entity_revision, aggregate_revision, origin_device_id
)
CREATE UNIQUE INDEX ux_relation_active
  ON relation(workspace_id, from_type, from_id, to_type, to_id, type)
  WHERE deleted_at IS NULL;

event (                                           -- append-only
  id,
  workspace_id NOT NULL REFERENCES workspace(id),
  project_id REFERENCES project(id),              -- NULL pour événements de niveau workspace/Inbox
  type NOT NULL, entity_type, entity_id,
  payload_json NOT NULL DEFAULT '{}',
  occurred_at NOT NULL, origin_device_id
)

snapshot (                                        -- immuable
  id, project_id NOT NULL REFERENCES project(id),
  label, content_json NOT NULL,
  created_at NOT NULL, origin_device_id
)
```

Les relations et provenances sont polymorphes : l'intégrité des extrémités (dans le même `workspace_id`) est vérifiée par le domaine et par une tâche de contrôle périodique (`relation_endpoint_exists`).

Triggers append-only (appliqués à `event`, `decision_revision` et `knowledge_item_revision`) :

```sql
CREATE TRIGGER event_no_update BEFORE UPDATE ON event
BEGIN SELECT RAISE(ABORT, 'event is append-only'); END;
CREATE TRIGGER event_no_delete BEFORE DELETE ON event
BEGIN SELECT RAISE(ABORT, 'event is append-only'); END;
```

### Imports et IA

```
import_job (
  id,
  workspace_id NOT NULL REFERENCES workspace(id),
  project_id REFERENCES project(id),              -- NULL si import en Inbox
  source_id REFERENCES source(id) ON DELETE SET NULL,
  kind NOT NULL, file_name,
  status CHECK IN ('Pending','Running','Completed','Failed','Cancelled'),
  attempt INTEGER NOT NULL DEFAULT 1,
  error_json, result_json,
  started_at, finished_at,
  created_at, updated_at, deleted_at,
  entity_revision, aggregate_revision, origin_device_id
)

ai_proposal (
  id,
  workspace_id NOT NULL REFERENCES workspace(id),
  project_id REFERENCES project(id),              -- NULL si destination incertaine (Inbox)
  import_job_id REFERENCES import_job(id),
  task_type NOT NULL,
  content_json NOT NULL,                          -- immuable
  provider, model, prompt_version,
  status CHECK IN ('Proposed','Accepted','Rejected','Deferred') DEFAULT 'Proposed',
  generated_at NOT NULL, reviewed_at, reviewed_by,
  target_entity_type, target_entity_id,
  created_at, updated_at, deleted_at,
  entity_revision, aggregate_revision, origin_device_id
)

ai_proposal_source_ref (
  id, proposal_id NOT NULL REFERENCES ai_proposal(id) ON DELETE CASCADE,
  source_id REFERENCES source(id) ON DELETE SET NULL,
  chunk_id REFERENCES source_chunk(id) ON DELETE SET NULL,
  quote, char_start, char_end,
  source_purged INTEGER NOT NULL DEFAULT 0
)
```

## Tables locales de synchronisation (SQLite)

```
sync_outbox (
  operation_id TEXT PRIMARY KEY,
  workspace_id NOT NULL, project_id,
  aggregate_type NOT NULL, aggregate_id NOT NULL,
  entity_type NOT NULL, entity_id NOT NULL,
  operation_type CHECK IN ('create','update','command','composite','delete'),
  command,
  expected_entity_revision, expected_aggregate_revision,
  preconditions_json,                             -- liste de révisions attendues si composite
  payload_json NOT NULL, schema_version INTEGER NOT NULL,
  created_at NOT NULL,
  state CHECK IN ('Pending','InFlight','Acknowledged','Conflict','Rejected') DEFAULT 'Pending',
  attempt_count INTEGER DEFAULT 0,
  next_attempt_at, last_error_json, acknowledged_at
)
CREATE INDEX ix_outbox_ready ON sync_outbox(state, next_attempt_at);
CREATE INDEX ix_outbox_aggregate ON sync_outbox(aggregate_id, created_at);
CREATE INDEX ix_outbox_entity_dirty ON sync_outbox(entity_type, entity_id, state);

sync_server_shadow (                              -- dernier état serveur connu pour entités dirty / 3-way merge
  entity_type NOT NULL, entity_id NOT NULL,
  server_revision INTEGER NOT NULL,
  server_state_json NOT NULL,
  updated_at NOT NULL,
  PRIMARY KEY (entity_type, entity_id)
)

sync_cursor (workspace_id PRIMARY KEY, cursor NOT NULL, updated_at NOT NULL)
device (id PRIMARY KEY, name, platform, registered_at, revoked_at, last_seen_at)
local_setting (key PRIMARY KEY, value NOT NULL)
```

**Règles locales :**
- Si la synchronisation Cloud est **désactivée** (mode local sans compte), aucune opération n'est empilée dans `sync_outbox` (évite une croissance infinie). L'activation ultérieure du Cloud déclenche le protocole de bootstrap initial (voir [`03-sync-protocol.md`](03-sync-protocol.md#bootstrap-local--cloud-premier-rattachement)).
- Lorsque la synchronisation est **active**, l'insertion dans `sync_outbox` fait partie de la même transaction SQLite que la mutation métier.

## Tables serveur (PostgreSQL, P1)

```
account (id uuid PK, email UNIQUE NOT NULL, password_hash?, created_at, deleted_at)
workspace_member (
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  account_id uuid NOT NULL REFERENCES account(id),
  role CHECK IN ('owner','editor','viewer'),
  PRIMARY KEY (workspace_id, account_id)
)

workspace_sync_state (                            -- sérialisation du compteur de pull par workspace
  workspace_id uuid PRIMARY KEY REFERENCES workspace(id),
  last_seq bigint NOT NULL DEFAULT 0
)

server_change (                                   -- flux de pull strictement monotone par workspace
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  seq bigint NOT NULL,                            -- alloué via SELECT ... FOR UPDATE sur workspace_sync_state
  entity_type text NOT NULL, entity_id uuid NOT NULL,
  entity_revision bigint, deleted boolean NOT NULL DEFAULT false,
  data_json jsonb,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (workspace_id, seq)
)

server_operation_receipt (                        -- idempotence
  operation_id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL, device_id uuid NOT NULL,
  received_at timestamptz NOT NULL,
  status text NOT NULL, result_json jsonb
)

file_object (
  id uuid PK, workspace_id uuid NOT NULL,
  source_id uuid REFERENCES source(id) ON DELETE SET NULL,
  checksum text NOT NULL, byte_size bigint, storage_key text NOT NULL,
  created_at timestamptz NOT NULL
)
```

> **Important (concurrence PostgreSQL) :** `server_change.seq` n'utilise **pas** `BIGSERIAL` (qui peut committer hors ordre et faire sauter des changements à un client en cours de `pull`). Chaque transaction d'écriture verrouille la ligne `workspace_sync_state` du workspace (`FOR UPDATE`), incrémente `last_seq`, et écrit ses entrées `server_change` dans l'ordre exact de commit.

## Recherche plein texte (SQLite FTS5)

Table de contenu applicative + index FTS externe :

```sql
CREATE TABLE search_entry (
  rowid INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  project_id TEXT,                                -- NULL pour source_chunk (filtrage via project_source)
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

- Entités indexées : `source_chunk`, `document_version` (`Active` / `Draft`), `decision`, `knowledge_item`, `open_question`.
- Mise à jour dans la **même transaction** que l'écriture métier.
- **Filtrage multi-projets :** pour les `source_chunk`, le filtrage par projet effectue une jointure sur `project_source` (`deleted_at IS NULL`), ce qui permet à une source partagée d'apparaître dans la recherche de chacun de ses projets.
- **Suppressions et statuts :** toute entité supprimée logiquement (`deleted_at IS NOT NULL`), rejetée (`Rejected` / `Dismissed`) ou purgée physiquement est immédiatement supprimée de `search_entry` (et de l'index `search_fts`) dans la même transaction.
- Recherche avec `snippet()` et filtre `workspace_id` / `project_id`.
- La recherche sémantique (P2) aura son propre index, distinct.

## Index principaux

| Table | Index |
|---|---|
| project | `(workspace_id, status)` |
| source | `(workspace_id, kind)`, `(workspace_id, content_hash)` |
| project_source | `(project_id, source_id)` unique actif, `(source_id)` |
| decision | `(project_id, status)` |
| decision_revision | `(decision_id, revision_number)` |
| knowledge_item | `(project_id, status)`, `(project_id, category)` |
| knowledge_item_revision | `(knowledge_item_id, revision_number)` |
| open_question | `(project_id, status)` |
| provenance | `(target_type, target_id)`, `(source_id)` |
| relation | `(workspace_id, from_type, from_id)`, `(workspace_id, to_type, to_id)`, `(workspace_id, type)` |
| event | `(workspace_id, project_id, occurred_at)` |
| ai_proposal | `(workspace_id, project_id, status)` |
| sync_outbox | `(state, next_attempt_at)`, `(aggregate_id, created_at)`, `(entity_type, entity_id, state)` |
| server_change | PK `(workspace_id, seq)` |

## Format d'export JSON

```json
{
  "format": "monority-memory-export",
  "schema_version": 1,
  "exported_at": "2026-12-12T10:00:00Z",
  "workspace": {},
  "projects": [],
  "milestones": [],
  "sources": [],
  "project_sources": [],
  "source_chunks": [],
  "documents": [],
  "document_versions": [],
  "decisions": [],
  "decision_revisions": [],
  "knowledge_items": [],
  "knowledge_item_revisions": [],
  "open_questions": [],
  "provenances": [],
  "relations": [],
  "events": [],
  "snapshots": [],
  "import_jobs": [],
  "ai_proposals": [],
  "ai_proposal_source_refs": []
}
```

**Exclus de l'export :** `sync_outbox`, `sync_server_shadow`, `sync_cursor`, `device`, jetons, clés API, `local_setting`.

## Migrations

- SQLite : table `schema_migration(version, applied_at)` ; une migration par transaction ; sauvegarde automatique avant migration.
- PostgreSQL : migrations SQL numérotées versionnées dans le dépôt serveur.
- Toute migration est testée sur une base de version précédente.
- Un downgrade n'est jamais supposé : restauration de sauvegarde si nécessaire.

## Contrôles d'intégrité

- `PRAGMA foreign_key_check` et `PRAGMA integrity_check` au démarrage ou en tâche de fond.
- Vérification périodique des extrémités de `relation` et `provenance` (existence et appartenance au même `workspace_id`).
- Vérification « une seule version `Active` non supprimée par document ».
- Vérification de l'acyclicité du graphe `relation(type = 'supersedes')`.
- Détection des orphelins après suppression logique ou purge physique.

## Points ouverts

- ORM ou accès SQL direct côté serveur.
- Chiffrement au repos de SQLite (SQLCipher vs chiffrement OS).
- Partitionnement ou archivage de `server_change` (en lien avec la fenêtre de rétention des appareils inactifs).
- Index de recherche côté PostgreSQL pour le Web (`tsvector` + GIN).
