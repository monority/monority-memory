# ADR-0006 — Stockage local + Cloud

- **Statut :** Accepté
- **Date :** 2026-12-11
- **Décision liée :** D3 (`monority-memory-setup.md` §8.5)
- **Remplace :** —

## Contexte

L'utilisateur doit pouvoir travailler sans compte et sans réseau, tout en retrouvant ses projets sur d'autres appareils. Un stockage uniquement local empêche la continuité ; un stockage uniquement Cloud contredit l'offline-first et la propriété des données.

## Décision

Modèle **local + Cloud** :

**Local**
- Les originaux sont conservés localement.
- Les données du projet sont disponibles hors ligne.
- Les opérations locales sont persistées **avant** toute synchronisation.

**Cloud**
- Les données synchronisées sont disponibles sur les appareils autorisés.
- Les fichiers distants sont optionnels.
- La synchronisation des métadonnées est contrôlée.
- Les fichiers peuvent être téléchargés à la demande.

La synchronisation des fichiers binaires est **distincte** de celle des entités métier.

## Alternatives considérées

| Option | Avantages | Inconvénients |
|---|---|---|
| Local uniquement | Simple, privé | Pas de continuité multi-appareils |
| Cloud uniquement | Accès partout | Dépendance réseau, propriété des données fragilisée |
| Local + Cloud | Offline et continuité | Complexité de cohérence et de conflits |

## Conséquences

### Positives
- Le produit reste utile sans abonnement.
- Les originaux ne quittent pas la machine sans action de l'utilisateur.

### Négatives / coûts
- Gestion des conflits, des tombstones et de la reprise après coupure.
- Coûts d'infrastructure et de stockage.

### Neutres
- L'export complet reste obligatoire pour éviter l'enfermement.

## Preuves et suivi

Testée par les scénarios de synchronisation et le test d'export/ré-import. La politique de stockage distant des fichiers sera affinée avec les coûts réels.
