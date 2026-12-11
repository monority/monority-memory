# Documentation MONORITY PROJECT MEMORY

Point d'entrée de la documentation du projet.

## Hiérarchie des documents

| Niveau | Emplacement | Rôle |
|---|---|---|
| Vision consolidée | [`../monority-memory-setup.md`](../monority-memory-setup.md) | Document de référence : vision, décisions produit, architecture cible (v1.0) |
| Spécifications | `docs/product/` | Périmètre MVP, workflows, principes d'expérience |
| Architecture | `docs/architecture/` | Vue d'ensemble, modèle de domaine, synchronisation, IA, sécurité |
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
│   └── 06-relational-schema.md
├── engineering/
│   ├── 01-tech-stack.md
│   ├── 02-testing-strategy.md
│   └── 03-conventions.md
└── adr/
    ├── README.md
    └── ADR-0001 … ADR-0012
```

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

Un ADR accepté est **immuable**. Toute évolution produit un nouvel ADR qui référence et remplace l'ancien.

## Conventions

- **Langue** : documentation en français ; identifiants de code, noms d'entités, champs et types en anglais (`Decision`, `KnowledgeItem`, `operation_id`…).
- **Nommage** : `kebab-case` pour les fichiers, préfixe numérique pour l'ordre de lecture.
- **ADR** : `ADR-XXXX-titre-court.md`, numérotation continue, jamais réutilisée.
- **Dates** : ISO 8601 (`2026-12-11`), stockage des horodatages applicatifs en UTC.
- **Diagrammes** : Mermaid, rendus nativement par GitHub et la plupart des éditeurs Markdown.
