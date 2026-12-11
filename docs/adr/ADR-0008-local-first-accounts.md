# ADR-0008 — Utilisation locale sans compte

- **Statut :** Accepté
- **Date :** 2026-12-11
- **Décision liée :** D5 (`monority-memory-setup.md` §11.1)
- **Remplace :** —

## Contexte

Beaucoup d'applications exigent un compte dès le premier lancement, même quand toutes les données restent sur la machine. Cela crée une friction inutile et lie l'usage local à une infrastructure distante.

## Décision

- L'application Desktop est utilisable **sans compte**.
- Un **compte** n'est requis que pour la **synchronisation Cloud** et les services qui en dépendent.
- L'utilisateur ne doit jamais être obligé de créer un compte pour utiliser son application locale.

## Alternatives considérées

| Option | Avantages | Inconvénients |
|---|---|---|
| Compte obligatoire | Identité unifiée, analytics | Friction, dépendance réseau, contradiction offline-first |
| Compte optionnel | Usage immédiat, souveraineté locale | Gestion de la migration local → compte |
| Compte anonyme automatique | Équilibre | Complexité de rattachement et de récupération |

## Conséquences

### Positives
- Adoption immédiate, respect de la propriété des données.
- Le Desktop ne dépend pas du backend.

### Négatives / coûts
- Il faut concevoir le parcours de **rattachement** d'un espace local à un compte (P1).
- Les appareils locaux doivent être identifiés sans compte (`device_id`).

### Neutres
- Les services IA peuvent fonctionner avec une clé personnelle sans compte produit.

## Preuves et suivi

Testé par un parcours e2e « première utilisation hors ligne ». Le parcours de migration local → Cloud sera spécifié en Phase 3.
