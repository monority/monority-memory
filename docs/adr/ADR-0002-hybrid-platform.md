# ADR-0002 — Plateforme hybride Desktop + Web

- **Statut :** Accepté
- **Date :** 2026-12-11
- **Décision liée :** D8 (`monority-memory-setup.md` §2.2)
- **Remplace :** —

## Contexte

Le produit doit fonctionner hors ligne, accéder aux fichiers locaux et rester utilisable sans compte. Il doit aussi permettre de retrouver ses projets depuis un autre appareil. Un Desktop seul limite la continuité ; un Web seul abandonne l'offline et l'accès local.

## Décision

Deux environnements complémentaires :

- **Desktop** : application principale, locale et hors ligne, stockage local des originaux, expérience complète **sans compte**.
- **Web** : accès aux projets synchronisés, consultation, modification autorisée, recherche, reprise de contexte ; **online-first** au démarrage.

Le Web n'impose pas immédiatement une architecture offline complète comparable au Desktop.

## Alternatives considérées

| Option | Avantages | Inconvénients |
|---|---|---|
| Desktop uniquement | Une seule cible, offline natif | Pas de continuité multi-appareils |
| Web uniquement | Déploiement simple | Pas d'offline, accès fichiers limité |
| PWA uniquement | Une base de code | Capacités natives et stockage local limités |
| Desktop + Web + backend | Couvre les deux promesses | Plus de surface, synchronisation nécessaire |

## Conséquences

### Positives
- Offline-first là où il compte, continuité là où elle est utile.
- Le socle local reste indépendant du Cloud.

### Négatives / coûts
- Deux interfaces et un backend à maintenir.
- La synchronisation devient un composant critique (voir ADR-0010, ADR-0011).

### Neutres
- Le domaine et les schémas peuvent être partagés entre Desktop, Web et serveur.

## Preuves et suivi

La viabilité de la synchronisation est démontrée par le prototype de Phase 0.1 avant toute implémentation complète du Web.
