# 07 — Contrats IPC Desktop et API Cloud

- **Statut :** Validé
- **Décisions liées :** D1, D2, D4, D5, D11, [`ADR-0012`](../adr/ADR-0012-desktop-domain-location.md)
- **Schémas exécutables liés :** [`../specs/schemas/`](../specs/schemas/sync-operation.schema.json), [`../specs/sql/`](../specs/sql/001_sqlite.sql)
- **Dernière mise à jour :** 2026-12-15

Ce document fixe la surface contractuelle entre :
1. **UI WebView (React/TS) ↔ Core natif (Rust / Tauri)** sur Desktop (Phase 1+) ;
2. **Clients (Desktop / Web) ↔ Backend Cloud (Node.js / PostgreSQL)** pour la synchronisation et les fichiers (Phase 3 / P1).

---

## 1. Contrats IPC Desktop (Tauri)

### Principes invariants

- **Aucun SQL arbitraire** n'est exposé à la WebView.
- Toute écriture passe par une **commande métier étroite** qui exécute dans **une seule transaction SQLite** :
  1. vérification des invariants techniques (clés étrangères, unicité `Active`, acyclicité `supersedes`, immutabilité) ;
  2. écriture de la projection métier (+ révision append-only et événement de domaine) ;
  3. mise à jour de `search_entry` (et par trigger de `search_fts`) ;
  4. insertion dans `sync_outbox` **uniquement si la synchronisation Cloud est activée**.
- Les appels réseau vers les fournisseurs IA (mode BYOK) transitent par le core Rust : **aucune clé API n'est jamais renvoyée à la WebView**.

### Format de réponse IPC unifié

```ts
type IpcResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      error: {
        code:
          | 'VALIDATION_ERROR'
          | 'NOT_FOUND'
          | 'INVARIANT_VIOLATION'
          | 'REVISION_CONFLICT'
          | 'IMPORT_REJECTED'
          | 'AI_PROVIDER_ERROR'
          | 'STORAGE_ERROR';
        message: string;        // lisible sans jargon interne
        details?: Record<string, unknown>;
      };
    };
```

### Catalogue des commandes IPC (Phase 1 — Local Core)

#### Lecture / Requêtes
| Commande | Entrée principale | Sortie |
|---|---|---|
| `workspace_get_or_init` | — | `Workspace` (crée un workspace local par défaut si absent) |
| `project_list` | `{ workspace_id, include_archived? }` | `Project[]` |
| `project_get_resume` | `{ project_id }` | Données structurées de reprise (`WF-04`) |
| `inbox_list` | `{ workspace_id, filter? }` | Sources non rattachées (`0` lien `project_source`), imports récents, `AIProposal` en attente |
| `entity_get_detail` | `{ entity_type, entity_id }` | Entité + `provenances[]` + `relations[]` + `revisions[]` + `events[]` |
| `search_query` | `{ workspace_id, project_id?, query, limit?, offset? }` | Résultats FTS5 avec `snippet` et référence vers entité/source |

#### Commandes d'écriture métier (atomiques)
| Commande IPC | Portée | Effets atomiques |
|---|---|---|
| `cmd_create_project` | Mono-agrégat | Crée `project` + `event(ProjectCreated)` |
| `cmd_update_project` | Mono-agrégat | Met à jour `name` / `description` / `objective` / `phase` / `status` + `event` si phase/statut change |
| `cmd_import_source` | **Composite** | Valide UTF-8/taille/JSON, calcule SHA-256 (détection doublon), crée `source`, `source_chunk[]`, `import_job`, `project_source?`, met à jour `search_entry` + `event(ImportCompleted)` |
| `cmd_link_source_project` | Mono-agrégat | Crée ou supprime logiquement `project_source` (`deleted_at`) |
| `cmd_create_decision` | Mono-agrégat | Crée `decision` (`Proposed` ou `Validated` si confirmé par humain), `decision_revision(1)`, `provenance[]`, `search_entry`, `event` |
| `cmd_validate_decision` | Mono-agrégat | `Proposed → Validated`, ajoute `decision_revision`, `event(DecisionValidated)` |
| `cmd_update_decision` | Mono-agrégat | Met à jour champs, ajoute `decision_revision` (obligatoire si `Validated`), met à jour `search_entry`, `event(DecisionUpdated)` |
| `cmd_supersede_decision` | **Composite** | Vérifie absence de cycle `supersedes`, crée nouvelle `decision` + `decision_revision(1)`, passe ancienne `Superseded` + `decision_revision`, crée `relation(supersedes)`, `event(DecisionSuperseded)` |
| `cmd_upsert_knowledge` | Mono-agrégat | Crée / confirme / modifie `knowledge_item` + `knowledge_item_revision` + `provenance[]` + `search_entry` + `event` |
| `cmd_upsert_open_question` | Mono-agrégat | Crée / résout (`Answered` + `relation(resolves)`) / diffère / écarte `open_question` + `search_entry` + `event` |
| `cmd_create_document_draft` | Mono-agrégat | Crée `document` (si nouveau) + `document_version(Draft)` + `search_entry` |
| `cmd_publish_document_version` | Mono-agrégat | Passe ancienne `Active` → `Superseded`, nouvelle `Draft` → `Active`, met à jour `document.current_version_id`, `search_entry`, `event(DocumentVersionPublished)` |
| `cmd_manage_relation` | Mono-agrégat | Crée ou supprime logiquement une `relation` (vérifie existence des extrémités dans le même `workspace_id` et absence de cycle pour `supersedes`) |
| `cmd_create_snapshot` | Mono-agrégat | Fige un `snapshot` immuable + `event(SnapshotCreated)` |
| `cmd_soft_delete_entity` | Mono-agrégat | Pose `deleted_at`, retire de `search_entry`, émet tombstone outbox |
| `cmd_purge_source` | **Purge physique** | Confirmation explicite requise : supprime `source`, `source_chunk`, `search_entry`, scrubbe `provenance.quote` / `ai_proposal_source_ref.quote` (`source_purged = 1`), journalise `event(SourcePurged)` |

#### Commandes système, portabilité et IA (Phase 1 / Phase 2)
| Commande IPC | Phase | Rôle |
|---|---|---|
| `sys_export_json` | Phase 1 | Génère un export conforme à [`export-v1.schema.json`](../specs/schemas/export-v1.schema.json) (hors secrets et tables de sync) |
| `sys_export_markdown` | Phase 1 | Exporte un projet en arborescence Markdown lisible |
| `sys_import_export_json` | Phase 1 | Valide intégralement le schéma avant d'importer dans une transaction unique (zéro import partiel) |
| `sys_backup_database` | Phase 1 | Sauvegarde cohérente SQLite (`VACUUM INTO` / Online Backup API) + checksum SHA-256 |
| `sys_restore_database` | Phase 1 | Vérifie checksum et `PRAGMA integrity_check` avant restauration |
| `ai_set_provider_key` / `ai_clear_provider_key` | Phase 2 | Stocke/supprime la clé BYOK dans le coffre système OS (jamais en SQLite) |
| `ai_run_extraction` | Phase 2 | Exécute l'appel fournisseur côté Rust, valide [`ai-proposal.schema.json`](../specs/schemas/ai-proposal.schema.json), calcule `char_start`/`char_end` de manière déterministe et insère les `ai_proposal` |
| `cmd_review_proposal` | Phase 2 | `AcceptProposal` (**Composite** : `ai_proposal → Accepted` + entité cible + `provenance[]`) ou `Reject` / `Defer` / `Reopen` |

---

## 2. Contrats API Cloud (Backend HTTP — Phase 3 / P1)

### En-têtes communs

- `Authorization: Bearer <access_token>` (obligatoire sur tous les endpoints métier)
- `X-Device-Id: <uuid>` (identifiant d'appareil enregistré ; rejet `403` si `device.revoked_at IS NOT NULL`)
- `X-Schema-Version: 1` (rejet `426 Upgrade Required` si non supporté)
- `Content-Type: application/json`

### Enveloppe d'erreur HTTP standard

```json
{
  "error": {
    "code": "REVISION_CONFLICT",
    "message": "L'entité a été modifiée sur un autre appareil.",
    "details": {}
  }
}
```

### Endpoints de synchronisation

#### `POST /api/v1/sync/bootstrap`
Rattachement initial d'un workspace local existant vers un nouveau workspace Cloud (voir [`03-sync-protocol.md`](03-sync-protocol.md#bootstrap-local--cloud-premier-rattachement)).
- **Requête :** `{ "workspace_id": "uuid", "batch_id": "uuid", "batch_index": 0, "is_final": false, "entities": { ... } }` (lots ordonnés par graphe de dépendances).
- **Idempotence :** dédupliqué par `(workspace_id, batch_id)`.
- **Réponse (`200 OK`) :** `{ "accepted_count": 150, "initial_cursor": "opaque-si-final" }`.

#### `POST /api/v1/sync/push`
Envoi d'un lot d'opérations depuis `sync_outbox`.
- **Requête :** `{ "operations": [ /* conformes à sync-operation.schema.json */ ] }` (max 100 opérations par lot).
- **Traitement :** chaque opération est traitée indépendamment dans l'ordre du lot ; l'échec en conflit d'un agrégat n'annule pas les agrégats indépendants du même lot (mais interrompt les opérations suivantes du **même** agrégat).
- **Réponse (`200 OK`) :**
```json
{
  "results": [
    {
      "operation_id": "uuidv7",
      "status": "Acknowledged",
      "entity_revision": 5,
      "aggregate_revision": 8,
      "seq": 1042,
      "canonical_state": {}
    },
    {
      "operation_id": "uuidv7",
      "status": "Conflict",
      "http_status": 409,
      "reason": "REVISION_MISMATCH",
      "server_states": [
        { "entity_type": "decision", "entity_id": "uuid", "entity_revision": 6, "data": {} }
      ]
    }
  ]
}
```

#### `POST /api/v1/sync/pull`
Récupération paginée du flux canonique sans trous depuis `server_change`.
- **Requête & Réponse :** conformes à [`sync-pull.schema.json`](../specs/schemas/sync-pull.schema.json).
- **Statuts spécifiques :** `410 Gone` (`CURSOR_EXPIRED`) si un appareil est resté hors ligne au-delà de la fenêtre de rétention → déclenche un re-pull complet protégé côté client.

### Endpoints fichiers binaires (stockage objet privé)

| Méthode & Route | Rôle |
|---|---|
| `POST /api/v1/workspaces/:workspaceId/files/upload-sessions` | Demande une session d'upload multipart (`source_id`, `byte_size`, `checksum_sha256`, `mime_type`) → retourne `upload_session_id` + URL signées de courte durée |
| `POST /api/v1/workspaces/:workspaceId/files/upload-sessions/:sessionId/complete` | Vérifie le checksum SHA-256 final, crée `file_object` et émet une entrée `server_change` |
| `GET /api/v1/workspaces/:workspaceId/files/:fileId/download-url` | Retourne une URL signée temporaire (téléchargement à la demande) |

### Endpoints appareils et sécurité

| Méthode & Route | Rôle |
|---|---|
| `POST /api/v1/devices/register` | Enregistre un nouvel appareil (`device_id`, `name`, `platform`) |
| `GET /api/v1/devices` | Liste les appareils actifs et révoqués du compte |
| `POST /api/v1/devices/:deviceId/revoke` | Pose `revoked_at = now()`, invalide les jetons de rafraîchissement et bloque immédiatement tout `push`/`pull` futur (`403`) |

---

## 3. Contrats de test partagés (Phase 0.1)

Pour éviter toute dérive entre `packages/domain` (TypeScript), le core Rust Desktop (`ADR-0012`) et le backend Node.js :
- les schémas de [`docs/specs/schemas/`](../specs/schemas/sync-operation.schema.json) sont la référence de `packages/contracts` ;
- chaque commande critique (`ValidateDecision`, `SupersedeDecision`, `PublishDocumentVersion`, `AcceptProposal`) dispose de **vecteurs de test JSON** (état initial + commande → état final attendu ou code d'erreur) exécutés à l'identique par Vitest et `cargo test`.
