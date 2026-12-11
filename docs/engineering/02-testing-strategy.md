# 02 — Stratégie de tests

- **Statut :** Draft
- **Source :** `monority-memory-setup.md` §16, §17
- **Dernière mise à jour :** 2026-12-11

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
| Synchronisation | Harnais dédié + injection de pannes | Matrice de 16 scénarios |
| IA | Jeu d'évaluation annoté | Schéma, ancrage, précision, coût |
| Performance | Générateur de jeu de données | Seuils **mesurés** |
| Sécurité | Tests ciblés | Imports hostiles, isolation, secrets |

## Tests de domaine obligatoires

- Chaque invariant du [`02-domain-model.md`](../architecture/02-domain-model.md) possède au moins un test positif et un test de violation.
- Chaque transition de statut autorisée est testée ; chaque transition interdite est rejetée.
- Une décision `Validated` ne peut pas être modifiée sans nouvelle révision.
- Une chaîne `supersedes` cyclique est refusée.
- Une seule `DocumentVersion.Active` par document.
- Les événements sont append-only.

## Harnais de synchronisation

Le harnais simule plusieurs appareils, un serveur, un réseau faillible :

- coupure à un instant arbitraire ;
- redémarrage brutal ;
- duplication et réordonnancement d'opérations ;
- réponses tardives ;
- conflits concurrents ;
- incompatibilité de schéma.

Les **16 scénarios** listés dans [`03-sync-protocol.md`](../architecture/03-sync-protocol.md#matrice-de-tests-obligatoire) sont obligatoires avant de déclarer le prototype de sync valide.

**Critère de sortie :** aucun scénario ne produit de perte silencieuse ni de double application.

## Tests d'export / import

- Aller-retour : export JSON → ré-import → état métier identique (entités, relations, statuts, historique, provenance).
- L'export ne contient aucun secret.
- Un export corrompu est détecté, pas partiellement importé.

## Tests IA

| Test | Attendu |
|---|---|
| Sortie non conforme au schéma | Rejetée, aucune proposition créée |
| Proposition sans extrait source | Rejetée techniquement |
| Contenu importé contenant des instructions | Non exécuté comme instruction |
| Fournisseur indisponible | Application utilisable, message clair |
| Comparaison de prompts/modèles | Sur le même jeu annoté, à coût et latence mesurés |

Aucun modèle n'est déclaré « meilleur » sans mesure.

## Tests de performance

Jeu de données représentatif : ≥ 1 workspace, ≥ 5 projets, ≥ 500 sources, ≥ 5 000 entités dérivées.

Mesures : démarrage Desktop, ouverture de projet, recherche locale, import, extraction IA (hors temps réseau), reprise, synchronisation, reprise après interruption.

Les seuils sont définis **après** la première mesure, pas avant.

## Tests de sécurité

- Fichiers hostiles : type réel falsifié, taille excessive, JSON profond, archive piégée.
- Aucun secret dans les logs ni les exports.
- Isolation entre workspaces (P1).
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
