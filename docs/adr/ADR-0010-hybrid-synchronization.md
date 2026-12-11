# ADR-0010 — Synchronisation hybride

- **Statut :** Accepté
- **Date :** 2026-12-11
- **Décision liée :** D1 (`monority-memory-setup.md` §9.2)
- **Remplace :** —
- **Complété par :** ADR-0011

## Contexte

Une stratégie unique (Last-Write-Wins global, par exemple) est simple mais écrase silencieusement des modifications importantes. Le domaine combine des agrégats à forte cohérence et des entités indépendantes ; les conflits n'ont pas la même nature selon l'objet.

## Décision

| Dimension | Arbitrage |
|---|---|
| Révisions | Par **entité** et par **agrégat** |
| Historique | **Mixte** |
| Conflits | Résolution **sélective** selon le type d'information |
| Web | **Online-first** |
| Appareils | **Appareils enregistrés** |

Il n'y a **pas** de stratégie globale Last-Write-Wins. La synchronisation prend en compte la cohérence métier des agrégats autant que l'évolution des entités individuelles.

## Alternatives considérées

| Option | Avantages | Inconvénients |
|---|---|---|
| Last-Write-Wins global | Très simple | Perte silencieuse de données |
| CRDT complets | Fusion automatique | Complexité, sémantique métier difficile à préserver |
| Serveur autoritaire strict | Cohérence forte | Hors ligne limité, conflits bloquants |
| Hybride sélectif | Adapté au domaine | Plus complexe à spécifier et tester |

## Conséquences

### Positives
- Aucune perte silencieuse pour les décisions et connaissances.
- Les entités immuables n'ont pas besoin de fusion.

### Négatives / coûts
- Le protocole et les politiques de conflits par entité doivent être spécifiés et testés.
- L'expérience de résolution de conflit fait partie du produit.

### Neutres
- Les événements sont append-only et ne génèrent pas de conflits.

## Preuves et suivi

Détaillé dans [`03-sync-protocol.md`](../architecture/03-sync-protocol.md) et validé par les 16 scénarios de test du prototype de Phase 0.1.
