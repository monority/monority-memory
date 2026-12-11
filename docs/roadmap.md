# Roadmap

- **Statut :** Draft
- **Source :** `monority-memory-setup.md` §17
- **Dernière mise à jour :** 2026-12-11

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

**État :** documentation initiale produite (ce dépôt `docs/`). Consolidation et validation technique à poursuivre.

**Critère de sortie :** documentation cohérente, décisions structurantes tracées, aucun conflit entre documents.

## Phase 0.1 — Technical Design & Feasibility

**Objectif :** transformer les orientations en conception technique vérifiable.

| Chantier | Contenu | Preuve attendue |
|---|---|---|
| 1. Modèle de domaine | Entités, agrégats, frontières, invariants, relations, versionnement, suppressions logiques, cas de concurrence | Revue de domaine + tests d'invariants |
| 2. Synchronisation | Protocole, contrats d'opération, révisions, curseurs, tombstones, conflits par entité, reprise, migrations, fichiers | Spécification validée |
| 3. Prototype de sync | SQLite ↔ PostgreSQL, outbox, API, upload, pull, idempotence, révisions, conflits | 16 scénarios de test passants |

**Critère de sortie :** la synchronisation démontre un comportement correct en conditions normales, concurrentes et dégradées. Sinon, révision de l'architecture avant toute implémentation complète.

**ADR attendus :** emplacement du domaine Desktop (Rust / TS / hybride), chiffrement local, migrations.

## Phase 1 — Local Core (MVP)

**Objectif :** livrer le MVP décrit dans [`product/02-mvp-scope.md`](product/02-mvp-scope.md).

- Workspace, projets.
- Sources, documents, décisions, connaissances.
- Historique, relations.
- Recherche FTS5, imports, export.
- Reprise de projet.
- Stockage local.

**Critère de sortie :** la définition « MVP terminé » est satisfaite hors ligne, sans compte.

## Phase 2 — Intelligence & Capture

**Objectif :** automatiser la capture avec validation humaine.

- Fournisseurs IA et couche d'abstraction.
- Extraction structurée (décisions, connaissances, questions ouvertes).
- Classification, synthèses, relations proposées.
- Analyse des changements.
- Mesure de qualité et de coût.

**Critère de sortie :** les propositions sont ancrées, validées et mesurées ; le produit reste utilisable sans IA.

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

1. Valider ce corpus documentaire.
2. Trancher l'ADR « emplacement du domaine Desktop ».
3. Finaliser le schéma relationnel détaillé.
4. Construire le prototype de synchronisation.
5. Démarrer le Local Core.
