# Documentation MONORITY PROJECT MEMORY

Point d'entrée de la documentation du projet.

## Hiérarchie des documents

| Niveau | Emplacement | Rôle |
|---|---|---|
| Vision consolidée | `monority-memory-setup.md` *(hors dépôt ou à importer à la racine)* + [`docs/product/01-vision.md`](product/01-vision.md) | Document source historique (v1.0) ; `docs/` fait désormais foi pour la conception détaillée |
| Spécifications produit | `docs/product/` | Périmètre MVP, workflows, principes d'expérience |
| Architecture | `docs/architecture/` | Vue d'ensemble, modèle de domaine, synchronisation, IA, sécurité, schéma relationnel, contrats API/IPC |
| Spécifications exécutables | `docs/specs/` | DDL SQL exécutables (`sqlite` / `postgres`) et contrats JSON Schema versionnés |
| Ingénierie | `docs/engineering/` | Stack technique, stratégie de tests, conventions |
| Décisions | `docs/adr/` | Architecture Decision Records (une décision par fichier) |
| Roadmap | [`docs/roadmap.md`](roadmap.md) | Phases, livrables et critères de sortie |

## Arborescence

```
docs/
├── README.md
├── roadmap.md
├── product/
│   ├── 01-vision.md
│   ├── 02-mvp-scope.md
│   ├── 03-workflows.md
│   └── 04-ux-principles.md
├── architecture/
│   ├── 01-overview.md
│   ├── 02-domain-model.md
│   ├── 03-sync-protocol.md
│   ├── 04-ai-architecture.md
│   ├── 05-security-privacy.md
│   ├── 06-relational-schema.md
│   └── 07-api-ipc-contracts.md
├── specs/
│   ├── sql/
│   │   ├── 001_sqlite.sql
│   │   └── 001_postgres.sql
│   ├── schemas/
│   │   ├── sync-operation.schema.json
│   │   ├── sync-pull.schema.json
│   │   ├── event-payload.schema.json
│   │   ├── ai-proposal.schema.json
│   │   └── export-v1.schema.json
│   ├── test-vectors/
│   │   └── commands-v1.json
│   └── evals/
│       └── dataset-v1.json
├── engineering/
│   ├── 01-tech-stack.md
│   ├── 02-testing-strategy.md
│   └── 03-conventions.md
└── adr/
    ├── README.md
    └── ADR-0001 … ADR-0014
```

## Vérification automatisée

Les preuves documentaires et de Phase 0.1 sont rejouables en une commande :

```bash
python3 scripts/verify_docs.py && python3 scripts/sync_harness.py
```

Cela vérifie les 5 JSON Schemas, l'intégrité de tous les liens Markdown, l'exécution réelle du DDL SQLite (triggers, index partiels, FTS5), les 6 vecteurs de commandes partagés (`ADR-0012`), la migration simulée `001 → 002` avec sauvegarde `VACUUM INTO` (`ADR-0014`), le jeu IA annoté v1 (`ADR-0003`) et les **20 scénarios** du protocole de synchronisation.

## Statuts documentaires

| Statut | Signification |
|---|---|
| Draft | Rédigé, non relu |
| En revue | En cours de validation |
| Validé | Fait autorité pour l'implémentation |
| Remplacé | Conservé pour l'historique, remplacé par un autre document |
| Abandonné | Écarté, conservé pour la traçabilité |

Chaque document indique son statut en en-tête. Un document `Validé` ne se modifie pas silencieusement.

## Règles de gouvernance

Reprises de la section 22 du document de référence :

1. Ne pas modifier silencieusement une décision validée.
2. Identifier les conséquences d'un nouvel arbitrage.
3. Vérifier les contradictions avec les décisions existantes.
4. Distinguer les faits, hypothèses, propositions et décisions.
5. Conserver l'historique des arbitrages.
6. Relier les décisions techniques à leurs preuves.
7. Ne pas déclarer une technologie validée sans expérimentation suffisante.
8. Ne pas élargir le périmètre sans justification produit.
9. Mettre à jour les sections concernées de manière cohérente.
10. Conserver le document de référence comme source de haut niveau.

## Cycle de vie d'une décision

```
Proposition → Discussion → ADR (Proposé) → Validation → ADR (Accepté)
                                                  │
                                                  └──► Remplacer : nouvel ADR
                                                       (l'ancien passe en « Remplacé »)
```

Un ADR accepté est **immuable**. Toute évolution produit un nouvel ADR qui référence et remplace l'ancien. Les nouveaux ADR renseignent systématiquement le champ `Décideurs` et distinguent les décisions d'orientation produit (acceptables dès Phase 0) des choix technologiques (qui exigent une preuve expérimentale avant validation, règle n°7).

## Conventions

- **Langue** : documentation en français ; identifiants de code, noms d'entités, champs et types en anglais (`Decision`, `KnowledgeItem`, `operation_id`…).
- **Nommage** : `kebab-case` pour les fichiers, préfixe numérique pour l'ordre de lecture.
- **ADR** : `ADR-XXXX-titre-court.md`, numérotation continue, jamais réutilisée.
- **Dates** : ISO 8601 (`2026-12-11`), stockage des horodatages applicatifs en UTC.
- **Diagrammes** : Mermaid, rendus nativement par GitHub et la plupart des éditeurs Markdown.
