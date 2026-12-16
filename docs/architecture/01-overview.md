# 01 — Vue d'ensemble de l'architecture

- **Statut :** Validé
- **Source :** `monority-memory-setup.md` §8–9
- **Décisions liées :** D1, D2, D3, D4, D11
- **Dernière mise à jour :** 2026-12-15

## Contexte

```mermaid
flowchart LR
    U[Utilisateur] --> D[Desktop<br/>Tauri / Rust]
    U --> W[Web<br/>Vite / React]
    D -->|sync optionnelle P1| B[Backend<br/>Node.js / Fastify]
    W --> B
    B --> P[(PostgreSQL)]
    B --> S[(Stockage objet)]
    D -->|IA locale ou BYOK via Rust| A[Couche IA<br/>fournisseurs]
    B -->|IA managée P5| A
    D --- L[(SQLite locale)]
```

Le Desktop fonctionne **sans** backend, **sans** compte et **sans** IA. L'IA (Phase 2) et le Cloud (P1 / Phase 3) sont des capacités additionnelles, pas des dépendances du socle local.

## Séparation des responsabilités

L'architecture distingue six préoccupations, chacune avec une frontière claire :

| # | Préoccupation | Responsabilité | Ne fait pas |
|---|---|---|---|
| 1 | Domaine métier | Entités, invariants, commandes, statuts | I/O, réseau, UI |
| 2 | Persistance | SQLite (local), PostgreSQL (distant), migrations | Règles métier |
| 3 | Synchronisation | Outbox, révisions, pull, conflits, tombstones | Décisions produit |
| 4 | Interface | Navigation, présentation, formulaires | Accès direct à la base |
| 5 | Intelligence artificielle | Orchestration, prompts, fournisseurs, propositions | Validation finale |
| 6 | Intégrations externes | Imports, fichiers, URL | Logique métier |

**Règle de dépendance :** l'interface et l'infrastructure dépendent du domaine ; le domaine ne dépend de rien d'externe.

## Conteneurs

### Desktop

| Composant | Techno proposée | Rôle |
|---|---|---|
| WebView UI | React + TypeScript | Interface, état de présentation, navigation |
| Core natif | Rust (Tauri 2) | Accès fichiers contrôlé, opérations sensibles, IPC |
| Base locale | SQLite + FTS5 | Données métier, historique, outbox, index de recherche |

L'accès SQL est encapsulé dans une couche contrôlée côté Rust. **Aucun SQL arbitraire n'est exposé à la WebView.**

### Web (P1)

Vite + React + TypeScript + TanStack Router *(évolution tracée le 2026-12-15 depuis l'orientation initiale Next.js pour unifier le build avec Tauri et éviter un SSR superflu)*. Online-first au démarrage, cache de lecture (`TanStack Query`) et opérations optimistes autorisées, sans imposer un offline complet.

### Backend (P1)

Node.js + TypeScript (**Fastify + Kysely**), **monolithe modulaire**, PostgreSQL. Modules métier :

```
workspaces · projects · sources · documents · decisions · knowledge
imports · ai · synchronization · accounts · storage
```

Ne pas introduire de microservices prématurément.

### Stockage fichiers

Stockage objet côté Cloud ; les originaux restent locaux par défaut. La synchronisation des binaires est **distincte** de celle des entités métier (cycle upload → métadonnées → téléchargement différé).

## Flux de données

### Écriture locale

```mermaid
sequenceDiagram
    participant UI as Interface
    participant CMD as Commande métier
    participant DB as SQLite
    UI->>CMD: intention (ex. valider une décision)
    CMD->>CMD: valider les invariants
    CMD->>DB: BEGIN
    CMD->>DB: mise à jour de la projection + index FTS5
    CMD->>DB: insertion dans l'outbox (si sync Cloud active)
    CMD->>DB: COMMIT
    DB-->>UI: résultat canonique local
```

La modification métier, la mise à jour de l'index de recherche et (lorsque le Cloud est actif) l'enregistrement de l'opération de synchronisation réussissent ou échouent **ensemble**.

### Synchronisation (P1)

1. L'outbox envoie les opérations `Pending` → `InFlight` (avec rebase automatique des révisions locales chaînées après chaque `Acknowledged`).
2. Le serveur vérifie auth, appareil non révoqué, permissions, idempotence, révisions (et préconditions composites), puis applique les règles métier et incrémente `workspace_sync_state.last_seq`.
3. Le serveur retourne un résultat canonique ; l'opération passe `Acknowledged` ou `Conflict`.
4. Le client tire les changements depuis un curseur serveur monotone sans trous et met à jour `sync_server_shadow` sans écraser les entités locales *dirty*.
5. Le curseur ne progresse qu'après validation de la transaction locale.

Détail complet : [`03-sync-protocol.md`](03-sync-protocol.md).

## Exigences non fonctionnelles

| Catégorie | Exigence | Vérification |
|---|---|---|
| Offline | Le Desktop fonctionne sans réseau | Tests e2e réseau coupé |
| Durabilité | Une opération locale survit à un crash | Tests de reprise après redémarrage |
| Idempotence | Une opération acceptée n'est jamais appliquée deux fois | Tests de répétition |
| Isolation | Aucun accès croisé entre workspaces | Tests d'autorisation serveur |
| Traçabilité | Provenance et historique conservés | Tests d'intégrité |
| Portabilité | Export/import complet | Test aller-retour |
| Performance | Seuils **mesurés**, jamais supposés | Benchmarks sur jeu de référence |

## Ce qui est détaillé ailleurs ou reste à trancher

- Frontières définitives des agrégats → [`02-domain-model.md`](02-domain-model.md) (à valider en Phase 0.1).
- Schéma relationnel et DDL exécutables → [`06-relational-schema.md`](06-relational-schema.md), [`../specs/sql/001_sqlite.sql`](../specs/sql/001_sqlite.sql), [`../specs/sql/001_postgres.sql`](../specs/sql/001_postgres.sql).
- Contrats IPC Desktop, API Cloud et JSON Schemas → [`07-api-ipc-contracts.md`](07-api-ipc-contracts.md), [`../specs/schemas/`](../specs/schemas/sync-operation.schema.json).
- Arbitrages Phase 0.1 (`Proposé`) → [`ADR-0012`](../adr/ADR-0012-desktop-domain-location.md), [`ADR-0013`](../adr/ADR-0013-local-encryption-at-rest.md), [`ADR-0014`](../adr/ADR-0014-schema-migrations-strategy.md).
- Bibliothèques retenues → [`../engineering/01-tech-stack.md`](../engineering/01-tech-stack.md).
