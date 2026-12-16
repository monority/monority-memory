# 02 — Modèle de domaine

- **Statut :** Validé
- **Source :** `monority-memory-setup.md` §4, §5, §7
- **Décisions liées :** D2 (agrégats + entités reliées), D1 (révisions)
- **Dernière mise à jour :** 2026-12-15

## Langage ubiquitaire

| Terme | Définition |
|---|---|
| Workspace | Espace de travail contenant des projets, une Inbox et des préférences |
| Project | Périmètre principal de mémoire |
| Source | Origine d'information immuable appartenant au Workspace, rattachable à 0..N projets (0 = Inbox) |
| SourceChunk | Fragment découpé d'une source, avec positions |
| Document | Contenu éditorial structuré |
| DocumentVersion | Version immuable d'un document |
| Decision | Arbitrage important, justifié, statué et historisé par révisions |
| KnowledgeItem | Information structurée, réutilisable et historisée par révisions |
| OpenQuestion | Question ouverte identifiée sur un projet, à résoudre ou écarter |
| Provenance | Ancrage vérifiable reliant une entité métier à une source et un extrait exact |
| Event | Évolution significative du projet, append-only |
| Milestone | Jalon léger optionnel du projet (P1 / hors chemin critique MVP) |
| Relation | Lien typé entre deux entités (source unique de vérité pour `supersedes`, `justifies`, etc.) |
| Snapshot | État synthétique daté et immuable |
| ImportJob | Opération d'import suivie |
| AIProposal | Proposition produite par l'IA, non validée |

## Objets-valeurs

### Identifiants

- Format proposé : **UUIDv7** (ordonnable dans le temps, générable hors ligne, sans coordination). Alternative : ULID.
- Généré **côté client**, jamais dépendant de l'ordre d'insertion.
- Les identifiants ne sont jamais réutilisés, même après suppression.

### Révision

| Champ | Rôle |
|---|---|
| `entity_revision` | Incrémentée à chaque mutation d'une entité |
| `aggregate_revision` | Incrémentée à chaque mutation de l'agrégat ; sert à la concurrence optimiste |

Le serveur attribue les révisions **canoniques**. Le client propose une révision optimiste (`expected_revision`) lors de la synchronisation.

### Provenance

```
Provenance {
  id                   : UUID
  workspace_id         : UUID
  target_type          : decision | knowledge_item | open_question | document_version
  target_id            : UUID
  source_id            : UUID?         // NULL uniquement si la source a été purgée
  source_chunk_id      : UUID?
  quote                : string?       // extrait justificatif (effacé en cas de purge)
  char_start, char_end : int?          // plage déterministe calculée côté code dans la source/chunk
  captured_at          : timestamp UTC
  extraction_method    : manual | import | ai
  provider, model      : string?       // si extraction IA
  proposal_id          : UUID?         // si issue d'une AIProposal acceptée
  source_purged        : boolean       // true si la source d'origine a été purgée physiquement
}
```

Une provenance est une **entité persistée** qui reste consultable même après plusieurs modifications de la mémoire. En cas de purge physique d'une source sensible, l'extrait est effacé et `source_purged = true` afin de préserver la traçabilité sans conserver la donnée purgée.

### Horodatages

- `created_at`, `updated_at` : UTC, ISO 8601.
- `server_received_at` : diagnostic de synchronisation uniquement.
- `created_at` **n'est pas** une autorité d'ordre entre modifications concurrentes.

## Agrégats proposés

```mermaid
flowchart TB
    W[Workspace] --> P[Project]
    W --> S[Source]
    W --> J[ImportJob]
    W --> PR[AIProposal]
    S --> SC[SourceChunk]
    S -. 0..N ProjectSource .- P
    P --> M[Milestone]
    P --> D[Document]
    D --> DV[DocumentVersion]
    P --> DEC[Decision]
    DEC --> DR[DecisionRevision]
    P --> K[KnowledgeItem]
    K --> KR[KnowledgeItemRevision]
    P --> OQ[OpenQuestion]
    P --> SN[Snapshot]
    P --> E[Event]
    DEC -. Provenance / Relation .- S
    K -. Provenance / Relation .- S
    OQ -. Provenance / Relation .- S
    E -. référence .- DEC
```

| Agrégat (racine) | Enfants | Frontière |
|---|---|---|
| Workspace | préférences, paramètres | Isolation multi-tenant et configuration |
| Project | Milestone *(optionnel)* | Identité et cycle de vie du projet |
| Source | SourceChunk | Immuabilité de l'original et de son découpage (rattaché au Workspace, 0..N projets via `ProjectSource`) |
| Document | DocumentVersion | Versionnement documentaire et unicité de la version `Active` |
| Decision | DecisionRevision (append-only) | Cohérence d'une décision et de son historique de révisions |
| KnowledgeItem | KnowledgeItemRevision (append-only) | Cohérence d'une connaissance et de son historique de révisions |
| OpenQuestion | — | Suivi d'un point en suspens et de sa résolution |
| ImportJob | tentatives, erreurs | Suivi d'une opération d'import (rattaché au Workspace, projet optionnel) |
| AIProposal | `ai_proposal_source_ref`, statut | Cycle de vie d'une proposition (rattaché au Workspace, projet optionnel) |
| Snapshot | contenu figé | Immuabilité |
| *(entité)* Provenance | — | Ancrage vérifiable entre entité cible et extrait source |
| *(entité)* Event | — | Append-only, hors agrégat modifiable |
| *(entité)* Relation | — | Entité indépendante reliée par IDs (source unique des liens typés dont `supersedes`) |

**Principe de frontière transactionnelle :** par défaut, une commande ne modifie qu'**un seul agrégat**. Par exception explicite, trois commandes métier atomiques (`ImportSource`, `SupersedeDecision`, `AcceptProposal`) sont modélisées comme des **commandes composites** : elles s'exécutent dans une seule transaction locale (SQLite) et une seule transaction serveur (PostgreSQL) en déclarant explicitement les préconditions de révision de chaque agrégat touché (voir [`03-sync-protocol.md`](03-sync-protocol.md#commandes-composites-multi-agrégats)).

## Entités et champs fonctionnels

### Project

```
Project {
  id, workspace_id
  name, description?, objective?   // objective recommandé, non bloquant
  status      : Active | Paused | Archived
  phase       : string?
  summary     : string?            // synthèse courante
  entity_revision, aggregate_revision, origin_device_id?
  created_at, updated_at, deleted_at?
}
```

### Source & rattachement multi-projets

```
Source {
  id, workspace_id                 // toujours isolé dans un workspace
  kind          : conversation | file | text | url | note | import
  title, origin_ref?, content_hash
  original_content                 // immuable (sauf purge physique explicite)
  mime_type?, byte_size?
  captured_at
  entity_revision, aggregate_revision, origin_device_id?
  created_at, updated_at, deleted_at?
}

ProjectSource {
  project_id, source_id            // 0 lien actif = source dans l'Inbox du workspace
  linked_at, deleted_at?
  entity_revision, aggregate_revision, origin_device_id?
}
```

### Decision & historique de révisions

```
Decision {
  id, project_id
  question, context?, choice, reasoning?
  alternatives      : string[]
  consequences      : string[]
  status            : Proposed | Validated | Superseded | Rejected | Archived
  validated_at?, validated_by?
  entity_revision, aggregate_revision, origin_device_id?
  created_at, updated_at, deleted_at?
}

DecisionRevision {                 // append-only
  id, decision_id, revision_number
  snapshot_json                    // état complet de la décision à cette révision
  change_reason?, changed_by?
  created_at, origin_device_id?
}
```

> Le remplacement (`supersedes`) est représenté **uniquement** par `Relation(from = nouvelle Decision, to = ancienne Decision, type = 'supersedes')`. Aucune colonne scalaire `supersedes_id` / `superseded_by_id` n'est dupliquée sur `Decision`, ce qui évite toute désynchronisation et permet de représenter proprement deux remplacements concurrents hors ligne.

### KnowledgeItem & historique de révisions

```
KnowledgeItem {
  id, project_id
  category      : objective | constraint | principle | hypothesis | concept
                | business_rule | convention | technical_choice | risk | reference
  title, body
  status        : Proposed | Confirmed | Historical | Superseded | Rejected | Archived
  entity_revision, aggregate_revision, origin_device_id?
  created_at, updated_at, deleted_at?
}

KnowledgeItemRevision {            // append-only
  id, knowledge_item_id, revision_number
  snapshot_json
  change_reason?, changed_by?
  created_at, origin_device_id?
}
```

### OpenQuestion

```
OpenQuestion {
  id, project_id
  question, context?
  status        : Open | Answered | Deferred | Dismissed
  resolved_by_entity_type?         // decision | knowledge_item | document
  resolved_by_entity_id?
  entity_revision, aggregate_revision, origin_device_id?
  created_at, updated_at, deleted_at?
}
```

### Document / DocumentVersion

```
Document { id, project_id, title, current_version_id?, created_at, deleted_at? }

DocumentVersion {
  id, document_id, version_number
  content, content_hash
  status : Draft | Active | Superseded | Archived
  created_at, created_by?
}
```

### Event

```
Event {
  id, project_id
  type   : ProjectCreated | DecisionValidated | DocumentSuperseded | ImportCompleted
         | PhaseChanged | KnowledgeConfirmed | EntitySuperseded | ...
  entity_type?, entity_id?
  payload : JSON
  occurred_at
}
```

### Relation

```
Relation {
  id, workspace_id
  from_type, from_id
  to_type, to_id
  type : justifies | concerns | formalizes | supersedes | produced | modifies | resolves | relates_to
  entity_revision, aggregate_revision, origin_device_id?
  created_at, updated_at, deleted_at?
}
```

### Snapshot

```
Snapshot {
  id, project_id
  label, content : JSON
  created_at, origin_device_id?
}
```

## Invariants métier

| Agrégat / Entité | Invariant |
|---|---|
| Workspace | Tout projet, source, import, proposition et relation appartient à exactement un workspace |
| Project | `name` non vide ; `objective` recommandé mais non bloquant ; un projet archivé est en lecture seule sauf désarchivage |
| Source | `original_content` et `content_hash` immuables après création (seule une purge physique explicite peut les effacer) ; rattachable à 0..N projets du même workspace |
| Document | Au plus **une** version `Active` non supprimée ; une version publiée (`Active`/`Superseded`) a son contenu immuable |
| Decision | `question` et `choice` non vides ; validation par un acteur humain ; graphe `supersedes` acyclique (DAG) ; toute modification d'une décision `Validated` crée une entrée `DecisionRevision` |
| KnowledgeItem | `title` et `body` non vides ; validation humaine ; graphe `supersedes` acyclique ; toute modification d'un item `Confirmed` crée une entrée `KnowledgeItemRevision` |
| OpenQuestion | `question` non vide ; `Answered` peut référencer une entité résolutoire existante |
| Provenance | `extraction_method = 'ai'` requiert un `quote` non vide (sauf `source_purged = true`) ; offsets vérifiés par rapport à la source/chunk |
| AIProposal | Seule une action humaine change son statut ; le contenu proposé est immuable |
| ImportJob | Les états terminaux (`Completed`, `Failed`, `Cancelled`) sont immuables ; une relance crée un nouvel essai historisé |
| Snapshot | Immuable après création |
| Event | Append-only : jamais modifié ni supprimé (sauf purge physique RGPD documentée qui ne laisse qu'un marqueur anonymisé) |
| Relation | Les deux extrémités existent dans le même workspace ; pas de doublon actif ; suppression logique uniquement |

## Commandes métier principales

| Commande | Portée | Effets |
|---|---|---|
| `CreateProject` | Mono-agrégat (`Project`) | Crée le projet + `ProjectCreated` |
| `ChangeProjectPhase` | Mono-agrégat (`Project`) | Met à jour la phase + `PhaseChanged` |
| `LinkSourceToProject` | Mono-agrégat (`ProjectSource`) | Rattache ou détache une source d'un projet (0 lien = Inbox) |
| `ImportSource` | **Composite** (`Source`, `ImportJob`, `ProjectSource?`) | Crée la source, les chunks, l'ImportJob et le rattachement éventuel |
| `ValidateDecision` | Mono-agrégat (`Decision`) | `Proposed → Validated` + `DecisionRevision` + événement |
| `UpdateDecision` | Mono-agrégat (`Decision`) | Met à jour les champs + nouvelle `DecisionRevision` + événement |
| `SupersedeDecision` | **Composite** (nouvelle `Decision`, ancienne `Decision`, `Relation`) | Crée la nouvelle décision + `Relation(supersedes)` + ancienne `Superseded` + révision + événement |
| `ConfirmKnowledge` | Mono-agrégat (`KnowledgeItem`) | `Proposed → Confirmed` + `KnowledgeItemRevision` + événement |
| `ResolveOpenQuestion` | Mono-agrégat (`OpenQuestion`) | `Open → Answered` + lien vers décision/connaissance + `Relation(resolves)` |
| `PublishDocumentVersion` | Mono-agrégat (`Document`) | `Draft → Active`, ancienne `Active → Superseded`, mise à jour `current_version_id` |
| `AcceptProposal` | **Composite** (`AIProposal`, entité cible, `Provenance`) | Passe `Accepted`, crée l'entité cible, recopie les `Provenance` depuis `ai_proposal_source_ref` |
| `CreateSnapshot` | Mono-agrégat (`Snapshot`) | Fige un état synthétique |
| `PurgeSource` | **Purge physique** (`Source` + dérivés) | Efface définitivement contenu, chunks, index FTS5, `file_object` distant et scrubbe les `quote` dans `Provenance` (`source_purged = true`) |

## Suppression, historique et purge physique

- **Suppression logique (`deleted_at`)** par défaut : les entités supprimées sont retirées de la recherche active (FTS5) et masquées par défaut, tout en conservant les références et la propagation par tombstone.
- **Historique** : les entités remplacées restent consultables (`Superseded`, `Historical`), et les révisions de `Decision`/`KnowledgeItem` sont append-only.
- **Purge physique définitive (`PurgeSource`)** : procédure explicite et irréversible (confirmation requise) dédiée au droit à l'effacement (RGPD) ou à l'import accidentel de secrets. Elle supprime physiquement `source`, `source_chunk`, `search_entry` et l'objet distant (`file_object`), efface les extraits (`quote`) correspondants dans `provenance` et `ai_proposal_source_ref` tout en marquant `source_purged = true` pour ne pas casser les décisions déjà validées.

## Points ouverts (Phase 0.1)

1. Valider la frontière exacte `Project`/`Milestone` lors du prototype.
2. Spécifier le schéma JSON versionné du `payload` de chaque type d'événement.
3. Décider de la politique de re-chunking (conservation vs régénération des `SourceChunk` si l'algorithme évolue).
4. Finaliser les scripts de migration SQLite et PostgreSQL.
