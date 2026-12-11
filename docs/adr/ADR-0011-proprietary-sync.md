# ADR-0011 — Synchronisation propriétaire applicative

- **Statut :** Accepté
- **Date :** 2026-12-11
- **Décision liée :** D11 (`monority-memory-setup.md` §9.1, §9.11)
- **Remplace :** —
- **Complète :** ADR-0010

## Contexte

Plusieurs moteurs de synchronisation existants ont été étudiés : PowerSync, Turso Sync, Electric Sync, SQLite Session Extension, Tauri SQL Plugin. Chacun couvre une partie du problème mais impose des dépendances, des politiques de conflit ou une architecture qui ne correspond pas au modèle retenu (SQLite local, PostgreSQL distant, agrégats métier, conflits sélectifs).

## Décision

Adopter une **synchronisation propriétaire applicative**, indépendante d'un moteur tiers, avec :

- SQLite local et PostgreSQL distant ;
- un protocole de synchronisation métier ;
- l'historique et les révisions ;
- une gestion sélective des conflits ;
- des appareils enregistrés ;
- une synchronisation contrôlée.

La logique et les **contrats** de synchronisation appartiennent à PROJECT MEMORY. Cela ne signifie pas réécrire tous les composants techniques : des bibliothèques peuvent être réutilisées pour des responsabilités ciblées.

## Alternatives considérées

| Option | Limite constatée |
|---|---|
| PowerSync | SDK Tauri en alpha, intégration et maturité à surveiller |
| Turso Sync | Forte dépendance à Turso Cloud, Last-Push-Wins, éloigné de PostgreSQL |
| Electric Sync | Orienté lecture/shapes, write-path à construire séparément |
| SQLite Session Extension | Changesets utiles, mais pas de protocole réseau, d'auth ni de logique métier |
| Tauri SQL Plugin | Accès base, pas un moteur de synchronisation |

## Conséquences

### Positives
- Maîtrise du modèle de données, des règles métier et de l'évolution du protocole.
- Politiques de conflits adaptées au domaine.

### Négatives / coûts
- Le protocole doit être conçu, implémenté et éprouvé.
- La charge de test (concurrence, reprise, idempotence) repose sur le projet.

### Neutres
- Les composants existants peuvent être réévalués pour des responsabilités ciblées.

## Preuves et suivi

Un prototype SQLite ↔ PostgreSQL doit démontrer le comportement sur les 16 scénarios avant toute implémentation complète. Si le prototype échoue, cet ADR est révisé.
