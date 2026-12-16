# 02 — Stratégie de tests

- **Statut :** Validé
- **Source :** `monority-memory-setup.md` §16, §17
- **Dernière mise à jour :** 2026-12-15

## Principe

Un test existe pour apporter une **preuve de comportement**, pas pour atteindre un pourcentage de couverture. Les zones critiques (invariants, synchronisation, provenance, export) exigent des preuves, y compris sur des scénarios dégradés.

## Pyramide

```
        ┌──────────────────┐
        │   E2E / Desktop  │  peu, mais sur les parcours critiques
        ├──────────────────┤
        │   Intégration    │  SQLite, PostgreSQL, sync réelle
        ├──────────────────┤
        │ Propriétés / sync│  invariants, concurrence, idempotence
        ├──────────────────┤
        │   Domaine (unit) │  nombreuses, rapides
        └──────────────────┘
```

## Niveaux

| Niveau | Outil proposé | Ce qui est testé |
|---|---|---|
| Domaine | Vitest / `cargo test` | Invariants d'agrégat, machines à états, commandes |
| Propriétés | fast-check / proptest | Révisions, idempotence, commutativité contrôlée, export/import |
| Intégration | Vitest + SQLite/PostgreSQL réels | Transactions, outbox, migrations, FTS5 |
| Contrats | JSON Schema | Enveloppe d'opération, propositions IA, export |
| E2E Desktop | Playwright + tauri-driver | Parcours utilisateur critiques |
| Synchronisation | Harnais dédié + injection de pannes | Matrice de 20 scénarios |
| IA | Jeu d'évaluation annoté | Schéma, ancrage déterministe, précision, coût |
| Performance | Générateur de jeu de données | Seuils **mesurés** |
| Sécurité | Tests ciblés | Imports hostiles (UTF-8 / JSON / binaires), purge physique, isolation, secrets |

## Tests de domaine obligatoires

- Chaque invariant du [`02-domain-model.md`](../architecture/02-domain-model.md) possède au moins un test positif et un test de violation.
- Chaque transition de statut autorisée de [`03-workflows.md`](../product/03-workflows.md#matrice-des-transitions-de-statut) est testée (`Project`, `Milestone`, `Decision`, `KnowledgeItem`, `OpenQuestion`, `DocumentVersion`, `AIProposal`) ; chaque transition interdite est rejetée.
- Toute modification d'une `Decision` `Validated` ou d'un `KnowledgeItem` `Confirmed` crée une entrée append-only dans `decision_revision` / `knowledge_item_revision`.
- Une chaîne `supersedes` cyclique (dans `relation`) est refusée ; deux remplacements concurrents d'une même décision restent tous deux visibles.
- Une seule `DocumentVersion.Active` non supprimée par document.
- Une source partagée entre plusieurs projets apparaît dans la recherche FTS5 de chaque projet rattaché, et disparaît de FTS5 dès sa suppression logique ou sa purge.
- Les événements et révisions sont append-only.

## Harnais de synchronisation

Le harnais simule plusieurs appareils, un serveur, un réseau faillible :

- coupure à un instant arbitraire ;
- redémarrage brutal ;
- duplication et réordonnancement d'opérations ;
- réponses tardives ;
- mutations hors ligne chaînées sur la même entité (rebase d'outbox) ;
- `pull` concurrent sur une entité locale *dirty* ;
- transactions PostgreSQL entrelacées sur `workspace_sync_state` ;
- conflits concurrents (mono-agrégat et commandes composites) ;
- bootstrap local → Cloud interrompu puis repris ;
- incompatibilité de schéma.

Les **20 scénarios** listés dans [`03-sync-protocol.md`](../architecture/03-sync-protocol.md#matrice-de-tests-obligatoire) sont obligatoires avant de déclarer le prototype de sync valide.

**Critère de sortie :** aucun scénario ne produit de perte silencieuse, d'état composite partiel ni de double application.

## Tests d'export / import

- Aller-retour : export JSON → ré-import → état métier identique (entités, `project_sources`, `open_questions`, `decision_revisions`, `knowledge_item_revisions`, `provenances`, `relations`, statuts, historique, `ai_proposal_source_refs`).
- L'export ne contient aucun secret ni table locale de sync.
- Un export corrompu est détecté, pas partiellement importé.

## Tests IA

| Test | Attendu |
|---|---|
| Sortie non conforme au schéma | Rejetée, aucune proposition créée |
| Proposition sans extrait source vérifiable dans le chunk | Rejetée techniquement (calcul d'offsets déterministe) |
| Contenu importé contenant des instructions | Non exécuté comme instruction |
| Fournisseur indisponible | Application utilisable, message clair |
| Comparaison de prompts/modèles | Sur le même jeu annoté, à coût et latence mesurés |

Aucun modèle n'est déclaré « meilleur » sans mesure.

## Tests de performance

Jeu de données représentatif : ≥ 1 workspace, ≥ 5 projets, ≥ 500 sources, ≥ 5 000 entités dérivées.

Mesures : démarrage Desktop, ouverture de projet, recherche locale, import, extraction IA (hors temps réseau), reprise, synchronisation, reprise après interruption.

Les seuils sont définis **après** la première mesure, pas avant.

## Tests de sécurité

- Fichiers hostiles MVP : UTF-8 invalide, octets NUL/binaires déguisés en `.txt`/`.md`, taille excessive, JSON profondément imbriqué, HTML/script embarqué en Markdown.
- Fichiers hostiles P1/P2 : type réel falsifié (*magic bytes*), archives piégées (*zip bomb*).
- Purge physique (`PurgeSource`) : aucune trace du contenu purgé dans `source`, `source_chunk`, `search_fts`, `provenance.quote` ou `file_object`.
- Aucun secret dans les logs, la WebView ni les exports.
- Isolation entre workspaces (P1), y compris pour les éléments de l'Inbox (`project_id IS NULL`).
- Autorisation serveur sur chaque endpoint (P1).
- Permissions Tauri minimales.

## Migrations

- Migration testée sur une base d'une version précédente.
- Rollback ou sauvegarde obligatoire avant migration.
- Les données existantes restent lisibles après migration.

## CI

À chaque pull request :

1. lint + format ;
2. tests domaine et propriétés ;
3. tests d'intégration ;
4. vérification des schémas ;
5. build.

Avant release : e2e, synchronisation, performance, sécurité.

## Definition of Done d'un changement

- [ ] Comportement testé (au moins un test qui échouerait sans le changement).
- [ ] Aucun test existant cassé.
- [ ] Documentation ou ADR mis à jour si une décision change.
- [ ] Pas de secret introduit.
- [ ] Migration fournie si le schéma change.
