# ADR-0005 — Modèle de données hybride : agrégats + entités reliées

- **Statut :** Accepté
- **Date :** 2026-12-11
- **Décision liée :** D2 (`monority-memory-setup.md` §7.2)
- **Remplace :** —

## Contexte

Le domaine contient des objets à forte cohérence interne (une décision et son historique, un document et ses versions) et des objets fortement reliés (sources, relations, propositions). Un agrégat unique rendrait les transactions massives et le développement lent. Des tables totalement indépendantes rendraient les invariants impossibles à garantir.

## Décision

Approche **hybride** :

- des **agrégats métier** qui protègent la cohérence des opérations ;
- des **entités indépendantes** reliées par des identifiants stables.

Ni un agrégat unique pour tout le domaine, ni une indépendance totale. Les frontières exactes sont finalisées en Phase 0.1 et documentées dans [`02-domain-model.md`](../architecture/02-domain-model.md).

## Alternatives considérées

| Option | Avantages | Inconvénients |
|---|---|---|
| Agrégat unique global | Cohérence transactionnelle totale | Couplage massif, conflits de synchronisation permanents |
| Tables totalement indépendantes | Simplicité, parallélisme | Invariants non garantis, données incohérentes |
| Événementiel complet (event sourcing) | Audit natif | Complexité de projection, courbe d'apprentissage |
| Hybride agrégats + entités | Compromis cohérence/complexité | Frontières à définir et à maintenir |

## Conséquences

### Positives
- Les invariants critiques restent locaux à une transaction.
- La synchronisation peut opérer par agrégat sans conflits globaux.

### Négatives / coûts
- Les références inter-agrégats sont éventuellement cohérentes.
- Les frontières doivent être revues quand le domaine évolue.

### Neutres
- Les relations sont des entités de première classe.

## Preuves et suivi

Les frontières seront validées par les tests d'invariants et le prototype de synchronisation. Une frontière mal choisie se manifeste par des conflits artificiels ou des transactions trop larges.
