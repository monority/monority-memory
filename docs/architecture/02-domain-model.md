# 02 — Modèle de domaine

- **Statut :** Draft (frontières d'agrégats à valider en Phase 0.1)
- **Source :** `monority-memory-setup.md` §4, §5, §7
- **Décisions liées :** D2 (agrégats + entités reliées), D1 (révisions)
- **Dernière mise à jour :** 2026-12-11

## Langage ubiquitaire

| Terme | Définition |
|---|---|
| Workspace | Espace de travail contenant des projets et des préférences |
| Project | Périmètre principal de mémoire |
| Source | Origine d'information (conversation, fichier, texte, URL…) |
| SourceChunk | Fragment découpé d'une source, avec positions |
| Document | Contenu éditorial structuré |
| DocumentVersion | Version immuable d'un document |
| Decision | Arbitrage important, justifié et statué |
| KnowledgeItem | Information structurée et réutilisable |
| Event | Évolution significative du projet, append-only |
| Milestone | Jalon du projet |
| Relation | Lien typé entre deux entités |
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
  source_id            : UUID
  source_chunk_id      : UUID?
  quote                : string?       // extrait justificatif
  char_start, char_end : int?          // plage dans la source
  captured_at          : timestamp UTC
  extraction_method    : manual | import | ai
  provider, model      : string?       // si extraction IA
  validation_status    : proposed | confirmed | rejected
  produced_object_id   : UUID?        // entité issue de cette provenance
}
```

Une provenance reste consultable même après plusieurs modifications de la mémoire.

### Horodatages

- `created_at`, `updated_at` : UTC, ISO 8601.
- `server_received_at` : diagnostic de synchronisation uniquement.
- `created_at` **n'est pas** une autorité d'ordre entre modifications concurrentes.

## Agrégats proposés

```mermaid
flowchart TB
    W[Workspace] --> P[Project]
    P --> M[Milestone]
    P --> S[Source]
    S --> SC[SourceChunk]
    P --> D[Document]
    D --> DV[DocumentVersion]
    P --> DEC[Decision]
    P --> K[KnowledgeItem]
    P --> J[ImportJob]
    P --> PR[AIProposal]
    P --> SN[Snapshot]
    P --> E[Event]
    DEC -. Relation .- S
    K -. Relation .- S
    E -. référence .- DEC
```

| Agrégat (racine) | Enfants | Frontière |
|---|---|---|
| Workspace | préférences, paramètres | Isolation et configuration |
| Project | Milestone | Identité et cycle de vie du projet |
| Source | SourceChunk | Immuabilité de l'original et de son découpage |
| Document | DocumentVersion | Versionnement documentaire |
| Decision | historique de révisions | Cohérence d'une décision et de son remplacement |
| KnowledgeItem | historique de révisions | Cohérence d'une connaissance |
| ImportJob | tentatives, erreurs | Suivi d'une opération d'import |
| AIProposal | extraits, statut | Cycle de vie d'une proposition |
| Snapshot | contenu figé | Immuabilité |
| *(entité)* Event | — | Append-only, hors agrégat modifiable |
| *(entité)* Relation | — | Entité indépendante reliée par IDs |

**Principe :** une transaction ne modifie qu'**un seul agrégat**. Les références inter-agrégats se font par identifiant, jamais par objet en mémoire. La cohérence inter-agrégats est assurée par le serveur (P1) et par des vérifications locales (P0).

## Entités et champs fonctionnels

### Project

```
Project {
  id, workspace_id
  name, description, objective
  status      : Active | Paused | Archived
  phase       : string?
  summary     : string?          // synthèse courante
  created_at, updated_at
  deleted_at?
}
```

### Source

```
Source {
  id, project_id?
  kind          : conversation | file | text | url | note | import
  title, origin_ref?, content_hash
  original_content   // immuable
  mime_type?, byte_size?
  captured_at
  deleted_at?
}
```

### Decision

```
Decision {
  id, project_id
  question, context, choice, reasoning
  alternatives      : string[]
  consequences      : string[]
  status            : Proposed | Validated | Superseded | Rejected | Archived
  superseded_by_id?, supersedes_id?
  validated_at?, validated_by?
  entity_revision, aggregate_revision
  created_at, updated_at
  deleted_at?
}
```

### KnowledgeItem

```
KnowledgeItem {
  id, project_id
  category      : objective | constraint | principle | hypothesis | concept
                | business_rule | convention | technical_choice | risk | reference
  title, body
  status        : Proposed | Confirmed | Historical | Superseded | Rejected
  superseded_by_id?
  entity_revision, aggregate_revision
  created_at, updated_at
  deleted_at?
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
  id
  from_type, from_id
  to_type, to_id
  type : justifies | concerns | formalizes | supersedes | produced | modifies | relates_to
  created_at, deleted_at?
}
```

### Snapshot

```
Snapshot {
  id, project_id
  label, content : JSON
  created_at
}
```

## Invariants métier

| Agrégat | Invariant |
|---|---|
| Workspace | Tout projet appartient à exactement un workspace |
| Project | `name` non vide ; un projet archivé est en lecture seule sauf désarchivage |
| Source | `original_content` et `content_hash` immuables après création |
| Document | Au plus **une** version `Active` ; une version publiée est immuable |
| Decision | `question` et `choice` non vides ; validation par un acteur humain ; chaîne `supersedes` sans cycle ; une décision `Validated` ne se modifie que par nouvelle révision |
| KnowledgeItem | Même règles de validation et de chaîne de remplacement |
| AIProposal | Seule une action humaine change son statut ; le contenu proposé n'est pas modifié en place |
| ImportJob | Les états terminaux sont immuables ; une relance crée une nouvelle tentative historisée |
| Snapshot | Immuable après création |
| Event | Append-only : jamais modifié ni supprimé |
| Relation | Les deux extrémités existent ; pas de doublon exact ; suppression logique uniquement |

## Commandes métier principales

| Commande | Agrégat | Effets |
|---|---|---|
| `CreateProject` | Project | Crée le projet + `ProjectCreated` |
| `ChangeProjectPhase` | Project | Met à jour la phase + `PhaseChanged` |
| `ImportSource` | Source / ImportJob | Crée la source, les chunks, l'ImportJob |
| `ValidateDecision` | Decision | `Proposed → Validated` + événement |
| `SupersedeDecision` | Decision | Nouvelle décision + relation + `Superseded` |
| `ConfirmKnowledge` | KnowledgeItem | `Proposed → Confirmed` |
| `PublishDocumentVersion` | Document | `Draft → Active`, l'ancienne `Active → Superseded` |
| `AcceptProposal` | AIProposal + cible | Crée l'entité cible, la relie à la provenance |
| `CreateSnapshot` | Snapshot | Fige un état synthétique |

## Suppression et historique

- Suppression **logique** (`deleted_at`) par défaut ; les références restent valides.
- Suppression physique réservée aux purges explicites (export, suppression demandée, nettoyage technique).
- Les entités remplacées restent consultables (`Superseded`, `Historical`).
- Les événements ne sont jamais supprimés.

## Points ouverts (Phase 0.1)

1. Valider la frontière exacte Project/Milestone et Decision/historique.
2. Décider si `Relation` est validée immédiatement ou de façon différée.
3. Spécifier le format du `payload` d'événement (schéma versionné).
4. Décider de la politique de rétention des `SourceChunk` reconstruits.
5. Finaliser la stratégie de migration de schéma.
