# Roadmap

- **Statut :** Validé
- **Source :** `monority-memory-setup.md` §17
- **Dernière mise à jour :** 2026-12-15

```mermaid
flowchart LR
    P0[Phase 0<br/>Foundation] --> P01[Phase 0.1<br/>Design & faisabilité]
    P01 --> P1[Phase 1<br/>Local Core / MVP]
    P1 --> P2[Phase 2<br/>Intelligence & capture]
    P2 --> P3[Phase 3<br/>Cloud & Web]
    P3 --> P4[Phase 4<br/>Intelligence avancée]
    P4 --> P5[Phase 5<br/>Commercialisation]
```

Aucune implémentation complète ne s'engage sur la seule base d'une architecture théorique.

## Phase 0 — Foundation

**Objectif :** établir les fondations produit et techniques.

Livrables : vision, spécifications fonctionnelles, modèle de domaine, architecture cible, ADR, direction UX, stratégie de synchronisation, architecture IA, sécurité, stratégie de tests, plan de validation, roadmap.

**État :** **Terminée et validée** (2026-12-15) — zéro conflit inter-documents, 0 lien cassé, vérifié automatiquement par `scripts/verify_docs.py`.

**Critère de sortie :** documentation cohérente, décisions structurantes tracées, aucun conflit entre documents. *(Satisfait)*

## Phase 0.1 — Technical Design & Feasibility

**Objectif :** transformer les orientations en conception technique vérifiable.

| Chantier | Contenu | Preuve attendue & état |
|---|---|---|
| 1. Modèle de domaine | Entités, agrégats, frontières, invariants, relations, `Provenance`, `OpenQuestion`, historique de révisions, suppressions logiques, cas de concurrence | DDL SQLite exécuté + 6 vecteurs de commandes partagés passants (`scripts/verify_docs.py`) ; reste portage Rust/TS pour clore `ADR-0012` |
| 2. Synchronisation | Protocole, contrats d'opération (y compris commandes composites), révisions, rebase d'outbox, curseurs monotones sans trous, tombstones, conflits par entité, bootstrap local→Cloud, fichiers | Spécification validée + JSON Schemas (`docs/specs/schemas/`) |
| 3. Prototype de sync | SQLite ↔ PostgreSQL, outbox, API, upload, pull protégé contre les entités locales dirty, idempotence, révisions, conflits | **20/20 scénarios passants** sur harnais SQLite (`scripts/sync_harness.py`) ; reste validation CI sur PostgreSQL réel |
| 4. Évaluation IA | Ancrage déterministe des extraits, défense injection, équilibre dev / grand public | Jeu annoté v1 (`docs/specs/evals/dataset-v1.json`, 10 sources, 21 citations ancrées) vérifié ; reste benchmark modèles réels |

**Critère de sortie :** la synchronisation démontre un comportement correct en conditions normales, concurrentes et dégradées sur PostgreSQL réel, et les ADR techniques de Phase 0.1 sont tranchés.

**ADR de Phase 0.1 (`Proposé` — en attente de preuve CI Rust/PostgreSQL, règle n°7) :**
- [`ADR-0012`](adr/ADR-0012-desktop-domain-location.md) — emplacement du domaine Desktop ;
- [`ADR-0013`](adr/ADR-0013-local-encryption-at-rest.md) — chiffrement local au repos ;
- [`ADR-0014`](adr/ADR-0014-schema-migrations-strategy.md) — stratégie de migrations de schéma (migration simulée `001 → 002` + `VACUUM INTO` déjà validée en SQLite).

## Phase 1 — Local Core (MVP — Palier 1)

**Objectif :** livrer le Palier 1 du MVP décrit dans [`product/02-mvp-scope.md`](product/02-mvp-scope.md) (E1–E6, E7a, E8–E12, **100 % hors ligne, sans compte et sans IA**).

- Workspace, projets (jalons `Milestone` optionnels).
- Sources (y compris multi-projets) et Inbox locale (E7a).
- Documents versionnés, décisions (avec historique de révisions), connaissances, questions ouvertes (`OpenQuestion`), provenance par extraits.
- Historique append-only, relations.
- Recherche FTS5, imports textuels, export/ré-import JSON & Markdown.
- Reprise de projet manuelle et Snapshots.
- Stockage local, sauvegarde/restauration, purge définitive d'une source sensible.

**Critère de sortie :** la définition « MVP Palier 1 terminé » est satisfaite hors ligne, sans compte et sans clé API.

## Phase 2 — Intelligence & Capture (MVP — Palier 2)

**Objectif :** automatiser la capture avec validation humaine (E7b + synthèse assistée dans [`product/02-mvp-scope.md`](product/02-mvp-scope.md)).

- Fournisseurs IA (mode BYOK + modèles locaux) et couche d'abstraction.
- Extraction structurée (`AIProposal` : décisions, connaissances, questions ouvertes, relations proposées) avec ancrage déterministe des extraits.
- Classification multi-projets, synthèses de reprise assistées.
- Analyse des changements.
- Mesure de qualité et de coût sur jeu annoté.

**Critère de sortie :** la définition « MVP Palier 2 terminé » est satisfaite ; les propositions sont ancrées, validées et mesurées ; le produit reste intégralement utilisable sans IA.

## Phase 3 — Cloud & Web

**Objectif :** continuité entre appareils.

- Comptes, backend, PostgreSQL.
- Synchronisation, gestion des conflits.
- Application Web, gestion des appareils.
- Stockage distant optionnel, sauvegardes.

**Critère de sortie :** aucune perte silencieuse sur la matrice de scénarios ; isolation des workspaces prouvée.

## Phase 4 — Intelligence avancée

- Recherche sémantique.
- Détection de contradictions et d'obsolescence.
- Relations avancées, intégrations.

**Critère de sortie :** chaque capacité apporte une valeur mesurée sans élargir le produit hors de sa promesse.

## Phase 5 — Commercialisation

- Services Cloud et IA, offres, facturation, quotas.
- Documentation publique, support.
- Politique de confidentialité, conditions commerciales.

**Critère de sortie :** modèle économique fondé sur les coûts réels et les usages observés.

## Dépendances critiques

| Dépendance | Bloque |
|---|---|
| Prototype de synchronisation | Phase 3 |
| Modèle de domaine stabilisé | Phases 1–3 |
| Couche IA abstraite | Phase 2 |
| Export/import fiable | Adoption et confiance |
| Mesures de performance | Seuils de release |

## Prochains jalons immédiats

1. Relire et passer en `Validé` le corpus documentaire consolidé (y compris [`07-api-ipc-contracts.md`](architecture/07-api-ipc-contracts.md) et [`docs/specs/`](specs/sql/001_sqlite.sql)).
2. Prototyper 2–3 commandes Desktop + vecteurs de tests partagés pour trancher [`ADR-0012`](adr/ADR-0012-desktop-domain-location.md) et évaluer [`ADR-0013`](adr/ADR-0013-local-encryption-at-rest.md).
3. Construire le harnais de synchronisation SQLite ↔ PostgreSQL sur les 20 scénarios (et valider [`ADR-0014`](adr/ADR-0014-schema-migrations-strategy.md)).
4. Constituer le jeu d'évaluation IA annoté (projets logiciels et non techniques).
5. Démarrer le Local Core (Phase 1).
