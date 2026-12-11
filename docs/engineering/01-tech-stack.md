# 01 — Stack technique

- **Statut :** Draft
- **Source :** `monority-memory-setup.md` §8
- **Dernière mise à jour :** 2026-12-11

> Convention : **Validé** = tranché par le document de référence ; **Proposé** = orientation à confirmer par prototype ou ADR.

## Tableau récapitulatif

| Domaine | Choix | Statut | Justification |
|---|---|---|---|
| Desktop shell | Tauri 2 | Proposé | Léger, Rust natif, multiplateforme |
| UI Desktop | React + TypeScript | Proposé | Écosystème, partage avec le Web |
| Natif Desktop | Rust | Proposé | Accès fichiers, IPC, persistance contrôlée |
| Base locale | SQLite | **Validé** (D11) | Embarqué, transactionnel, éprouvé |
| Recherche locale | SQLite FTS5 | Proposé | Index plein texte natif, hors ligne |
| Web | Next.js + React + TypeScript | Proposé | Rendu, routage, écosystème |
| Backend | Node.js + TypeScript | Proposé | Partage des types et du domaine |
| Architecture backend | Monolithe modulaire | **Validé** (orientation) | Éviter les microservices prématurés |
| Base distante | PostgreSQL | **Validé** (D11) | Référence distante |
| Stockage fichiers | Stockage objet (S3-compatible) | Proposé | Standard, URL signées |
| Synchronisation | Protocole propriétaire | **Validé** (D11) | Maîtrise du modèle et des conflits |
| IA | Couche d'abstraction fournisseur | **Validé** (D4) | Indépendance des fournisseurs |
| Gestionnaire de paquets | pnpm | Proposé | Rapide, workspaces |
| Monorepo | pnpm workspaces | Proposé | Partage du domaine et des schémas |
| Tests unitaires | Vitest (TS), `cargo test` (Rust) | Proposé | Rapide, standard |
| Tests e2e | Playwright + tauri-driver | Proposé | À valider (support Tauri variable) |
| Tests de propriétés | fast-check (TS), proptest (Rust) | Proposé | Invariants de synchro et révisions |
| Lint / format | Biome | Proposé | Rapide, un seul outil (alternative : ESLint + Prettier) |
| CI | GitHub Actions | Proposé | Standard |

## Monorepo proposé

```
monority-memory/
├── apps/
│   ├── desktop/          # Tauri (src-tauri Rust + UI React)
│   ├── web/              # Next.js
│   └── server/           # Node.js / PostgreSQL
├── packages/
│   ├── domain/           # Entités, invariants, commandes (TypeScript)
│   ├── contracts/        # Schémas JSON, types d'API, enveloppe de sync
│   ├── ui/               # Composants partagés Desktop/Web
│   └── config/           # Lint, TS, build
├── docs/
└── package.json
```

## Question structurante ouverte : où vit le domaine sur Desktop ?

| Option | Principe | Avantages | Inconvénients |
|---|---|---|---|
| A. Domaine en Rust | Les commandes métier sont implémentées dans le core natif | Invariants locaux garantis, pas de contournement par la WebView | Règles dupliquées avec le backend TS, développement Rust plus lourd |
| B. Domaine en TypeScript | Domaine partagé entre UI, Web et backend ; Rust ne fournit que persistance et I/O | Une seule implémentation des règles, partage avec le serveur | La WebView applique les règles métier ; Rust doit vérifier les invariants techniques |
| C. Hybride | Invariants techniques en Rust, règles métier en TS partagé | Compromis pragmatique | Frontière à définir précisément |

**Recommandation provisoire :** option C. Rust expose une API de commandes étroites (pas de SQL arbitraire) qui garantit l'atomicité transaction + outbox et l'intégrité référentielle ; les règles métier vivent dans `packages/domain` et sont revalidées côté serveur en P1.

**À trancher par un ADR en Phase 0.1**, après un prototype.

## Principes de choix technologique

1. Une technologie n'est **validée** qu'après expérimentation (règle de gouvernance n°7).
2. Préférer les formats ouverts et les données exportables.
3. Éviter les dépendances propriétaires dans le chemin critique.
4. Une bibliothèque peut être réutilisée pour une responsabilité ciblée sans céder la logique métier.
5. Toute nouvelle dépendance majeure justifie un ADR.

## Points ouverts

- Chiffrement au repos de SQLite.
- Bibliothèque de découpage/parsing des documents.
- Choix du stockage objet.
- Faisabilité des tests e2e Tauri.
- Stratégie de migrations (SQLite et PostgreSQL).
