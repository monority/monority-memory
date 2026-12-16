# 01 — Stack technique

- **Statut :** Validé *(chaque brique conserve son statut individuel Validé / Proposé ci-dessous — règle n°7)*
- **Source :** `monority-memory-setup.md` §8
- **Dernière mise à jour :** 2026-12-15

> Convention : **Validé** = tranché par décision d'architecture ou vérifié ; **Proposé** = choix cible optimisé, confirmé en Phase 0.1 par prototype et mesure.

## Orientation d'ensemble : Rust natif sur le chemin critique Desktop + Full-Stack TypeScript optimisé

- **Rust (Tauri 2)** porte tout le chemin critique local à forte exigence de performance et de sécurité : SQLite (`rusqlite`), FTS5, transactions atomiques + outbox, hashing SHA-256, chunking de gros imports, coffre système (`keyring`) et appels réseau BYOK (`reqwest`).
- **TypeScript (`strict`)** est partagé entre l'UI Desktop, l'application Web et le Backend (monolithe modulaire) via `packages/domain`, `packages/contracts` et `packages/ui`, évitant une double implémentation complète du domaine métier (voir [`ADR-0012`](../adr/ADR-0012-desktop-domain-location.md)).

## Tableau récapitulatif

| Domaine | Choix retenu | Statut | Justification (performance & maintenabilité) |
|---|---|---|---|
| Desktop shell | **Tauri 2** | Proposé | Binaire léger, WebView native, permissions granulaires |
| Natif Desktop | **Rust** (`rusqlite`, `keyring`, `reqwest`, `sha2`) | Proposé | Zéro GC, SQLite/FTS5 natif, clés isolées hors WebView, IPC étroit |
| Base locale | **SQLite** (`WAL`, `FULL`, `mmap_size`, `cache_size`) | **Validé** (D11) | Embarqué, transactionnel, DDL vérifié (`001_sqlite.sql`) |
| Recherche locale | **SQLite FTS5** (`bm25()` + `snippet()`) | **Validé** | Index plein texte natif hors ligne, vérifié par triggers |
| UI partagée (Desktop + Web) | **React 19 + TypeScript (`strict`)** | Proposé | Partage 100 % des écrans entre Desktop et Web |
| Styles & Accessibilité | **Tailwind CSS v4 + Radix UI (headless) + Lucide** | Proposé | Zéro lock-in visuel, WCAG 2.2 AA (clavier/focus/ARIA) natif |
| État & Virtualisation UI | **TanStack Query + `@tanstack/react-virtual`** | Proposé | Cache/invalidation IPC & API propre, listes longues à 60 fps |
| Éditeur de documents (E3) | **CodeMirror 6** (Markdown pur + barre d'outils + aperçu sanitisé) | Proposé | Virtualisé par design, léger, diff trivial entre `DocumentVersion`, 100 % portable |
| App Web (P1) | **Vite + TanStack Router** *(remplace Next.js)* | Proposé | Même bundler exact que Tauri, déploiement statique CDN ultra-rapide, zéro surcoût SSR |
| Site marketing (Phase 5) | Site statique séparé *(ex. Astro)* | Proposé | Découplé de l'app authentifiée pour un SEO/LCP maximal |
| Backend (P1) | **Node.js (LTS) + TypeScript + Fastify** | Proposé | Monolithe modulaire par plugins encapsulés, validation JSON Schema native (AJV), partage `packages/domain` |
| Architecture backend | **Monolithe modulaire** | **Validé** | Éviter les microservices prématurés |
| Base distante (P1) | **PostgreSQL** (`tsvector` + GIN pour recherche Web) | **Validé** (D11) | Référence distante, verrouillage strict `workspace_sync_state` |
| Accès SQL serveur (P1) | **Kysely** (sur `pg` / `postgres.js`) | Proposé | SQL explicite typé à la compilation, zéro surcharge d'ORM, compatible `ADR-0014` |
| Auth & Appareils (P1) | **JWT courts + Refresh tokens rotatifs hashés + Argon2id** | Proposé | Révocation instantanée par `device_id` (`403`) |
| Stockage fichiers (P1) | **S3-compatible (`@aws-sdk/client-s3`)** — R2 prod / MinIO dev | Proposé | Standard, URL signées multipart, zéro frais d'egress sur R2 |
| Synchronisation | **Protocole propriétaire applicatif** (`zstd`/`gzip`) | **Validé** (D11) | 20/20 scénarios passants sur harnais (`scripts/sync_harness.py`) |
| IA (Phase 2) | **Couche d'abstraction maison** (3 adaptateurs HTTP légers) | **Validé** (D4) | OpenAI-compatible (inclut Ollama / llama.cpp), Anthropic, Gemini — aucun framework lourd |
| Contrats & schémas | **Zod + JSON Schema Draft 2020-12** (`docs/specs/schemas/`) | Proposé | Source unique de validation partagée TS / Rust / API |
| Parsing & Chunking MVP | **Parseurs maison déterministes** (`.md`, `.txt`, `.json`) | Proposé | Offsets `char_start`/`char_end` exacts, zéro dépendance opaque |
| Monorepo | **pnpm workspaces** | Proposé | Rapide, strict, partage natif de `packages/*` |
| Lint / format | **Biome** (TS/JSON) + `cargo fmt` / `cargo clippy` (Rust) | Proposé | Ultra-rapide, outillage unifié |
| Tests | **Vitest + fast-check** (TS), **`cargo test` + `proptest`** (Rust), **Playwright** (E2E) | Proposé | Invariants, vecteurs partagés (`commands-v1.json`) et propriétés |
| CI | **GitHub Actions** | Proposé | Exécute `verify_docs.py`, `sync_harness.py`, PostgreSQL réel, Vitest et Cargo |

## Monorepo cible

```
monority-memory/
├── apps/
│   ├── desktop/          # Tauri 2 (src-tauri Rust + UI React/Vite)
│   ├── web/              # Vite + React + TanStack Router (P1)
│   └── server/           # Node.js + Fastify + Kysely / PostgreSQL (P1)
├── packages/
│   ├── domain/           # Entités, invariants, machines à états, commandes (TS pur)
│   ├── contracts/        # Types, schémas Zod & JSON Schema, enveloppe de sync
│   ├── ui/               # Composants accessibles partagés Desktop/Web (Tailwind + Radix)
│   └── config/           # Biome, TypeScript, Vite
├── docs/
│   └── specs/            # DDL SQL, JSON Schemas, vecteurs de tests, jeu d'éval IA
├── scripts/              # verify_docs.py, sync_harness.py
└── package.json
```

## Budget d'optimisation (règles non négociables)

1. **Projections légères sur l'IPC :** les listes (`project_list`, `inbox_list`, `search_query`) renvoient des résumés sans `Source.original_content` ni `DocumentVersion.content` complets.
2. **Recherche 100 % en base :** FTS5 (`bm25()` + `snippet()`) côté Desktop, `tsvector` + index GIN côté PostgreSQL — jamais de recherche plein texte en mémoire JS.
3. **Virtualisation UI :** `@tanstack/react-virtual` sur la Timeline, l'Inbox et les résultats de recherche, plus debounce ~80–100 ms sur la saisie.
4. **Compression & lots bornés en sync :** payloads HTTP compressés (`zstd`/`gzip`), lots `push` ≤ 100 opérations, `pull` ≤ 200 changements.
5. **Mesure avant micro-optimisation :** tout réglage fin (`synchronous`, `mmap_size`, seuils de chunking) est validé sur le jeu de benchmark de [`02-testing-strategy.md`](02-testing-strategy.md) (≥ 500 sources, ≥ 5 000 entités).

## Emplacement du domaine sur Desktop (`ADR-0012`)

| Option | Principe | Avantages | Inconvénients |
|---|---|---|---|
| A. Domaine 100 % Rust | Commandes métier dans le core natif | Perf maximale, zéro contournement WebView | Duplication métier avec le backend TS (sauf backend Rust) |
| B. Domaine 100 % TypeScript | Domaine partagé UI/Web/serveur ; Rust = I/O | Zéro duplication métier | WebView porte les règles métier |
| C. Hybride *(recommandé)* | Invariants techniques & perfs critiques en Rust, règles métier en `packages/domain` TS | Meilleur équilibre perf / vélocité | Parité vérifiée par vecteurs partagés (`commands-v1.json`) |

**Formalisé dans [`ADR-0012`](../adr/ADR-0012-desktop-domain-location.md)** (`Proposé`, à trancher en Phase 0.1 après prototype Rust/TS). *(Note : si l'équipe choisit à terme un backend également en Rust/Axum, l'option A devient naturellement privilégiée via un crate `domain` partagé).*

## Principes de choix technologique

1. Une technologie n'est déclarée **Validé** qu'après expérimentation suffisante (règle de gouvernance n°7).
2. Préférer les formats ouverts et les données exportables.
3. Éviter les dépendances propriétaires dans le chemin critique.
4. Une bibliothèque peut être réutilisée pour une responsabilité ciblée sans céder la logique métier.
5. Toute nouvelle dépendance majeure justifie un ADR.

## Points ouverts suivis par ADR

- Chiffrement au repos de SQLite → [`ADR-0013`](../adr/ADR-0013-local-encryption-at-rest.md) (`Proposé`).
- Stratégie de migrations SQLite / PostgreSQL → [`ADR-0014`](../adr/ADR-0014-schema-migrations-strategy.md) (`Proposé`).
- Emplacement du domaine Desktop → [`ADR-0012`](../adr/ADR-0012-desktop-domain-location.md) (`Proposé`).
- Faisabilité CI des tests E2E Tauri (`tauri-driver` selon OS).

## Journal des évolutions

- **2026-12-15 :** Précision de la stack optimisée (Rust `rusqlite`/`keyring`/`reqwest` côté Desktop ; `Vite + TanStack Router` à la place de `Next.js` pour l'app Web P1 afin d'unifier le build et éliminer le surcoût SSR ; `Fastify + Kysely` côté serveur ; `CodeMirror 6` pour l'éditeur Markdown ; `Tailwind v4 + Radix UI + TanStack Query/Virtual` pour l'UI).
