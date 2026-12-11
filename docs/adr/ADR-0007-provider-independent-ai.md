# ADR-0007 — IA indépendante des fournisseurs

- **Statut :** Accepté
- **Date :** 2026-12-11
- **Décision liée :** D4 (`monority-memory-setup.md` §10.1)
- **Remplace :** —

## Contexte

Les modèles et fournisseurs d'IA évoluent vite, changent de prix et de capacités. Lier le domaine à un fournisseur unique exposerait le produit à un verrouillage technique et rendrait tout changement de modèle coûteux.

## Décision

Le système IA est **indépendant des fournisseurs**. Il doit pouvoir utiliser :

- des modèles Cloud ;
- des modèles locaux ;
- plusieurs fournisseurs ;
- des modèles différents selon les tâches.

L'architecture sépare : domaine métier, orchestration IA, fournisseurs, modèles, prompts, sorties structurées, validation des résultats. Un fournisseur n'impose pas son format à l'ensemble du produit.

## Alternatives considérées

| Option | Avantages | Inconvénients |
|---|---|---|
| SDK d'un fournisseur unique | Développement rapide, fonctionnalités natives | Verrouillage, dépendance tarifaire |
| Modèles locaux uniquement | Confidentialité, coût prévisible | Qualité et matériel variables |
| Couche d'abstraction multi-fournisseurs | Liberté, coût maîtrisable | Plus de code, dénominateur commun |

## Conséquences

### Positives
- Le choix du modèle évolue sans refonte du domaine.
- Les contenus sensibles peuvent rester en local.
- Les coûts peuvent être arbitrés tâche par tâche.

### Négatives / coûts
- Certaines fonctionnalités propriétaires ne sont pas exploitables.
- Un jeu d'évaluation est nécessaire pour comparer prompts et modèles.

### Neutres
- Les réponses sont toujours converties en **sorties structurées** validées.

## Preuves et suivi

Détaillé dans [`04-ai-architecture.md`](../architecture/04-ai-architecture.md). Tout ajout de fournisseur passe par l'adaptateur, jamais par le domaine.
