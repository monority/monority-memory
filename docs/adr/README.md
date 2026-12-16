# Architecture Decision Records

Chaque ADR capture **une** décision, son contexte, les alternatives et ses conséquences. Un ADR accepté est immuable : toute évolution crée un nouvel ADR qui le remplace.

## Statuts

`Proposé` · `Accepté` · `Remplacé par ADR-XXXX` · `Abandonné`

## Index

| ID | Sujet | Décision de référence | Statut |
|---|---|---|---|
| [ADR-0001](ADR-0001-hybrid-capture.md) | Capture hybride | D7 | Accepté |
| [ADR-0002](ADR-0002-hybrid-platform.md) | Plateforme Desktop + Web | D8 | Accepté |
| [ADR-0003](ADR-0003-dual-audience.md) | Public développeurs + grand public | D9 | Accepté |
| [ADR-0004](ADR-0004-independent-product.md) | Produit indépendant commercialisable | D10 | Accepté |
| [ADR-0005](ADR-0005-hybrid-domain-model.md) | Modèle de données hybride | D2 | Accepté |
| [ADR-0006](ADR-0006-local-cloud-storage.md) | Stockage local + Cloud | D3 | Accepté |
| [ADR-0007](ADR-0007-provider-independent-ai.md) | IA indépendante des fournisseurs | D4 | Accepté |
| [ADR-0008](ADR-0008-local-first-accounts.md) | Utilisation locale sans compte | D5 | Accepté |
| [ADR-0009](ADR-0009-distribution-model.md) | Distribution Desktop gratuite, Cloud/IA monétisables | D6 | Accepté |
| [ADR-0010](ADR-0010-hybrid-synchronization.md) | Synchronisation hybride | D1 | Accepté |
| [ADR-0011](ADR-0011-proprietary-sync.md) | Synchronisation propriétaire applicative | D11 | Accepté |
| [ADR-0012](ADR-0012-desktop-domain-location.md) | Emplacement du domaine métier sur Desktop | D2, D11 | Proposé |
| [ADR-0013](ADR-0013-local-encryption-at-rest.md) | Chiffrement local au repos sur Desktop | D3, D5 | Proposé |
| [ADR-0014](ADR-0014-schema-migrations-strategy.md) | Stratégie de migrations de schéma (SQLite & PostgreSQL) | D2, D11 | Proposé |

## Template

```md
# ADR-XXXX — Titre court

- **Statut :** Proposé
- **Date :** YYYY-MM-DD
- **Décideurs :** …
- **Décision liée :** D? (setup §?)
- **Remplace :** ADR-XXXX / Remplacé par : ADR-XXXX

## Contexte

Quel problème ? Quelles contraintes ?

## Décision

Ce qui est décidé, de façon affirmative.

## Alternatives considérées

| Option | Avantages | Inconvénients |
|---|---|---|

## Conséquences

### Positives
### Négatives / coûts
### Neutres

## Preuves et suivi

Comment la décision sera vérifiée, et à quelles conditions elle sera révisée.
```
