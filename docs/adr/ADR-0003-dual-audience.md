# ADR-0003 — Double public : développeurs et grand public

- **Statut :** Accepté
- **Date :** 2026-12-11
- **Décision liée :** D9 (`monority-memory-setup.md` §2.3)
- **Remplace :** —

## Contexte

Les besoins de mémoire de projet existent chez les développeurs (décisions d'architecture, conversations avec des agents IA, documentation technique) comme chez un public plus large (projets personnels, créatifs, recherche, études, organisation de connaissances). Se limiter aux développeurs réduirait le marché ; se limiter au grand public appauvrirait les cas d'usage techniques.

## Décision

Le produit vise **les deux publics**. En conséquence :

- Le modèle de données n'est **pas** limité aux concepts du génie logiciel.
- Les concepts centraux restent génériques : projet, source, document, décision, connaissance, relation, historique.
- L'interface n'expose pas de jargon technique.
- L'IA doit fonctionner sur des contenus variés, pas seulement du code.

## Alternatives considérées

| Option | Avantages | Inconvénients |
|---|---|---|
| Développeurs uniquement | Modèle et UX ciblés | Marché restreint, sur-spécialisation |
| Grand public uniquement | Large audience | Perte des cas d'usage techniques à forte valeur |
| Deux publics | Potentiel maximal | Modèle et UX plus généraux, plus exigeants |

## Conséquences

### Positives
- Un domaine générique et durable.
- Les cas d'usage techniques restent couverts par les mêmes primitives.

### Négatives / coûts
- Les prompts, catégories et exemples doivent être diversifiés et évalués sur les deux publics.
- Risque de produit « moyen partout » : la promesse mémoire/compréhension/continuité doit rester le filtre.

### Neutres
- Les catégories de `KnowledgeItem` couvrent des notions non techniques (concept, principe, contrainte…).

## Preuves et suivi

Les tests d'usage et le jeu d'évaluation IA doivent inclure des projets non logiciels. Révision si l'un des publics s'avère non servi sans dégrader l'autre.
