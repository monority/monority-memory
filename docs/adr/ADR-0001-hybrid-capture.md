# ADR-0001 — Capture hybride

- **Statut :** Accepté
- **Date :** 2026-12-11
- **Décision liée :** D7 (`monority-memory-setup.md` §2.1)
- **Remplace :** —

## Contexte

Les informations d'un projet arrivent de sources très différentes : notes prises à la main, conversations copiées, documents importés, liens. Un mode de capture unique exclurait une partie des usages et obligerait l'utilisateur à reformater son travail. À l'inverse, une capture entièrement automatique par IA produirait une mémoire peu fiable.

## Décision

Trois modes de capture coexistent :

1. **Manuelle** : notes, décisions, connaissances, documents, liens.
2. **Import** : conversations, documents, fichiers, textes, liens.
3. **Assistée par IA** : extraction de décisions, connaissances, questions ouvertes, changements, relations, synthèses.

L'IA **propose** ; l'utilisateur **valide**. Aucune extraction automatique ne devient une décision ou une connaissance confirmée sans validation humaine.

## Alternatives considérées

| Option | Avantages | Inconvénients |
|---|---|---|
| Capture manuelle uniquement | Simple, fiable | Lente, adoption faible, perte d'information |
| Import uniquement | Rapide | Ne couvre pas les informations non écrites |
| Extraction IA automatique | Effort minimal | Mémoire non fiable, perte de confiance |

## Conséquences

### Positives
- Couvre les usages réels sans imposer un seul workflow.
- Le produit reste utilisable sans IA.
- La mémoire reste fiable grâce à la validation humaine.

### Négatives / coûts
- Trois chemins à concevoir, tester et maintenir.
- La provenance et le statut de validation deviennent obligatoires dans le modèle.

### Neutres
- Chaque mode partage les mêmes entités cibles (`Decision`, `KnowledgeItem`, `Source`…).

## Preuves et suivi

Les workflows [`WF-01` à `WF-06`](../product/03-workflows.md) et l'architecture IA ([`04-ai-architecture.md`](../architecture/04-ai-architecture.md)) décrivent l'implémentation. Révision si la validation humaine s'avère trop coûteuse en usage réel.
