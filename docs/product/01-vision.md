# 01 — Vision produit

- **Statut :** Validé
- **Source :** `monority-memory-setup.md` §1–3
- **Dernière mise à jour :** 2026-12-15

## Problème

Les informations d'un projet sont dispersées entre conversations, documents, fichiers, notes, décisions et applications. Avec le temps, il devient impossible de savoir :

- pourquoi une décision a été prise ;
- quelle version d'une information fait encore foi ;
- ce qui a changé depuis la dernière session ;
- quelles hypothèses ont été confirmées ou abandonnées ;
- où en était réellement le projet ;
- comment reprendre un travail interrompu.

## Positionnement

PROJECT MEMORY est un **Project Context & Memory System** : il construit une mémoire structurée, durable, traçable et exploitable d'un projet.

Ce n'est **pas** : un clone de Notion, un gestionnaire de tâches généraliste, un simple gestionnaire de documents, un chatbot connecté à des fichiers, un outil de notes classique, ni un résumeur de conversations.

## Promesse

> Ne plus perdre le fil d'un projet, même après plusieurs mois, de nombreuses conversations et des dizaines de documents.

L'utilisateur doit retrouver rapidement : l'objectif, l'état actuel, les décisions importantes, les connaissances établies, les sources de référence, les évolutions récentes, les questions ouvertes et les prochaines étapes.

## Publics

| Public | Usages typiques |
|---|---|
| Développeurs | Projets logiciels, conversations avec des agents IA, décisions d'architecture, documentation technique, historique de développement |
| Grand public | Projets personnels, créatifs, recherche, études, organisation de connaissances, projets professionnels non techniques |

Le modèle de données ne doit donc pas être limité aux concepts du génie logiciel.

## Principes non négociables

1. **Propriété des données** : exportables, lisibles, structurées, indépendantes d'un fournisseur IA, accessibles sans abonnement pour les données locales.
2. **Traçabilité** : toute information importante est reliée à son origine (source, date, méthode d'extraction, validation).
3. **Validation humaine** : l'IA propose, l'utilisateur valide. Aucune proposition ne devient un fait sans acceptation.
4. **Conservation de l'historique** : rien de remplacé ne disparaît silencieusement.
5. **Indépendance de l'IA** : le produit reste pleinement utile sans IA.
6. **Offline-first Desktop** : les opérations locales sont persistées avant toute synchronisation.
7. **Synchronisation sans perte silencieuse** : pas de Last-Write-Wins global, conflits visibles.
8. **Simplicité fonctionnelle** : chaque fonctionnalité améliore la mémoire, la compréhension ou la continuité.

## Test de valeur d'une fonctionnalité

Une fonctionnalité n'entre dans le produit que si elle améliore au moins un de ces trois axes :

| Axe | Question de contrôle |
|---|---|
| Mémoire | Est-ce que cela conserve une information utile dans le temps ? |
| Compréhension | Est-ce que cela aide à comprendre l'état du projet ? |
| Continuité | Est-ce que cela permet de reprendre plus vite ? |

Sinon : hors périmètre.
