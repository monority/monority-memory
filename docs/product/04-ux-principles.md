# 04 — Principes d'expérience utilisateur

- **Statut :** Validé
- **Source :** `monority-memory-setup.md` §15
- **Dernière mise à jour :** 2026-12-15

## Principe directeur

L'interface doit rendre la mémoire **compréhensible et exploitable**. Elle ne doit pas exposer inutilement la complexité technique du modèle de données (agrégats, révisions, tombstones).

L'utilisateur doit comprendre en quelques secondes :

- ce qui est **confirmé** ;
- ce qui est **proposé** ;
- ce qui a **changé** ;
- ce qui est **obsolète** ;
- ce qui reste **à examiner** ;
- **d'où provient** une information.

## Concepts visibles

La navigation repose sur les concepts métier, pas sur les entités techniques :

| Concept | Écran principal |
|---|---|
| Projets | Liste, tableau de bord |
| Sources | Onglet du projet, origine et extraits |
| Documents | Onglet du projet, versions |
| Décisions | Onglet du projet, fiche décision |
| Connaissances | Onglet du projet, fiche knowledge |
| Historique | Timeline du projet et de chaque entité |
| Recherche | Barre globale + résultats |
| Reprise | Page « Resume » |
| Inbox | File d'intégration |

Les entités techniques (Revision, Outbox, Relation interne, AIProposal) ne sont pas des entrées de menu. Les relations apparaissent **dans le contexte** de l'objet concerné.

## Architecture de navigation (« 3 niveaux »)

```
Workspace
├── Inbox
├── Recherche
├── Projets
│   └── Projet
│       ├── Reprise        ← entrée par défaut à l'ouverture
│       ├── Décisions
│       ├── Connaissances
│       ├── Sources
│       ├── Documents
│       ├── Questions ouvertes
│       └── Historique
└── Paramètres
```

- La page de reprise est la **page d'accueil** d'un projet : c'est le point d'entrée de la continuité.
- L'Inbox reste accessible en un clic depuis partout.
- La recherche est globale et contextuelle au projet.

## Langage des statuts

Chaque statut possède un libellé, un style et une signification constante dans toute l'application.

| Statut domaine | Libellé UI | Style | Signification |
|---|---|---|---|
| `Proposed` | Proposé | Pointillés / teinte neutre | Non validé par l'utilisateur |
| `Validated` (Decision) / `Confirmed` (KnowledgeItem) | Validé / Confirmé | Plein, contraste fort | Fait établi par l'utilisateur |
| `Open` (OpenQuestion) | Ouverte | Bordure accentuée + icône question | Point en suspens nécessitant réponse |
| `Answered` (OpenQuestion) | Résolue | Plein discret + lien réponse | Question tranchée (liée à une décision ou connaissance) |
| `Deferred` | Différé | Neutre atténué + icône horloge | Reporté volontairement |
| `Historical` | Historique | Atténué | Conservé pour mémoire |
| `Superseded` | Remplacé | Barré léger + lien vers le remplaçant | N'est plus la version courante |
| `Rejected` / `Dismissed` | Rejeté / Écarté | Atténué, masqué par défaut | Explicitement écarté |
| `Archived` | Archivé | Replié | Hors du flux actif |

**Règle :** un élément `Proposed` ne doit jamais avoir l'apparence visuelle d'un élément `Validated` / `Confirmed`. La terminologie distincte côté domaine (`Validated` pour une décision, `Confirmed` pour une connaissance) est assumée et reflétée avec cohérence dans l'interface.

## Provenance

- La provenance est accessible en un clic (extrait source, date, méthode).
- Elle ne s'affiche pas en permanence : un indicateur discret (icône, badge) suffit.
- Chaque affirmation importée peut être reliée à son extrait exact (surlignage).
- Une synthèse de reprise liste ses sources utilisées et sa date.

## Validation explicite

- Les actions `Accepter`, `Modifier`, `Rejeter`, `Différer` sont explicites et distinctes.
- Aucune acceptation par simple navigation ou par défaut.
- Une confirmation est demandée pour les actions destructrices (suppression logique, remplacement).
- Les actions réversibles privilégient l'undo ; les actions irréversibles exigent une confirmation.

## États et messages

| État | Exigence |
|---|---|
| Vide | Explique quoi faire ensuite, propose une action primaire (créer, importer) |
| Chargement | Squelette ou indicateur non bloquant |
| Erreur | Message clair, cause lisible, action de reprise |
| Hors ligne | Indicateur discret ; le travail continue en local |
| IA indisponible | Bandeau informatif, pas de blocage |
| Import en échec | ImportJob visible avec erreur et relance possible |

## Accessibilité

- Contrastes conformes WCAG 2.2 AA (4.5:1 texte normal, 3:1 grand texte).
- Navigation complète au clavier, ordre de focus logique, focus visible.
- Le statut n'est jamais communiqué par la couleur seule (libellé + icône).
- Formulaires avec labels explicites et messages d'erreur associés.
- Respect de `prefers-reduced-motion`.
- Cibles tactiles ≥ 44×44 px sur les écrans concernés.

## Performance perçue

- Ouverture d'un projet < 1 s sur un jeu de données de référence (à mesurer).
- Recherche avec résultats progressifs (< 300 ms perçu sur le local).
- Les opérations IA sont asynchrones, avec progression et possibilité de continuer à travailler.

## Anti-objectifs UX

- Un graphe de connaissances décoratif.
- Un dashboard surchargé de métriques.
- Des modales empilées pour valider une proposition.
- Des termes techniques (`agrégat`, `révision`, `tombstone`) exposés à l'utilisateur.
- Une IA qui agit sans consentement explicite.
