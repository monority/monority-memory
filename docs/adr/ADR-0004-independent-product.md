# ADR-0004 — Produit indépendant et commercialisable

- **Statut :** Accepté
- **Date :** 2026-12-11
- **Décision liée :** D10 (`monority-memory-setup.md` §2.4)
- **Remplace :** —

## Contexte

PROJECT MEMORY pourrait n'être qu'une fonctionnalité d'un éditeur d'IA ou d'un environnement de développement. Cela accélérerait le démarrage mais rendrait le produit dépendant d'une plateforme tierce, de ses règles et de son modèle économique.

## Décision

PROJECT MEMORY est un **produit indépendant**, capable d'évoluer vers :

- une application Desktop ;
- une application Web ;
- des services Cloud ;
- des fonctionnalités IA ;
- des intégrations externes ;
- une API ou des mécanismes d'extension, si leur valeur est démontrée.

Il ne dépend exclusivement d'aucun éditeur, assistant IA ou environnement de développement.

## Alternatives considérées

| Option | Avantages | Inconvénients |
|---|---|---|
| Extension d'un outil existant | Distribution immédiate | Dépendance, contrôle limité, valeur captée par la plateforme |
| Produit indépendant | Maîtrise du produit et du modèle | Acquisition, infrastructure, développement plus long |

## Conséquences

### Positives
- Liberté du modèle de données, du protocole de synchronisation et des fournisseurs IA.
- Les données restent la propriété de l'utilisateur.

### Négatives / coûts
- Il faut construire soi-même la synchronisation, l'infrastructure et la distribution.
- La concurrence avec des outils intégrés est réelle.

### Neutres
- Les intégrations restent possibles, mais comme extensions d'un produit autonome.

## Preuves et suivi

Chaque ajout de dépendance majeure doit démontrer qu'il ne transfère pas la valeur ou les données du produit à un tiers.
