# 03 — Protocole de synchronisation

- **Statut :** Draft (protocole à démontrer par prototype en Phase 0.1)
- **Source :** `monority-memory-setup.md` §9
- **Décisions liées :** D1 (sync hybride), D11 (sync propriétaire applicative)
- **Dernière mise à jour :** 2026-12-11

## Objectifs

1. Aucune perte silencieuse de modification.
2. Idempotence : une opération acceptée n'est jamais appliquée deux fois.
3. Reprise après coupure réseau, redémarrage ou réponse tardive.
4. Conflits **visibles** et résolus selon la nature de l'entité.
5. Le Desktop reste pleinement utilisable hors ligne.

## Non-objectifs (P1)

- Synchronisation temps réel de type collaboratif.
- Résolution automatique globale par Last-Write-Wins.
- Offline complet côté Web (online-first).

## Modèle de révisions

| Révision | Portée | Rôle |
|---|---|---|
| `entity_revision` | Une entité | Détecter une modification concurrente de la même entité |
| `aggregate_revision` | Un agrégat | Protéger les invariants métier multi-entités (ex. une seule version `Active`) |

- Le **serveur** attribue les révisions canoniques.
- Le client envoie `expected_revision` : la révision sur laquelle il a construit sa modification.
- Si `expected_revision` ≠ révision serveur → **conflit** (sauf politique de merge explicite).

## Enveloppe d'opération

```json
{
  "operation_id": "uuidv7",
  "device_id": "uuid",
  "workspace_id": "uuid",
  "project_id": "uuid?",
  "aggregate_type": "decision",
  "aggregate_id": "uuid",
  "entity_type": "decision",
  "entity_id": "uuid",
  "operation_type": "command | create | update | delete",
  "command": "ValidateDecision",
  "expected_entity_revision": 4,
  "expected_aggregate_revision": 7,
  "payload": {},
  "schema_version": 1,
  "created_at": "2026-12-11T10:00:00Z"
}
```

- `created_at` est **diagnostique**, jamais une autorité d'ordre.
- `operation_id` est généré côté client et garantit l'idempotence.

## Types d'opérations

| Type | Usage |
|---|---|
| `create` | Création d'une entité |
| `update` | Modification de métadonnées sans transition métier |
| `command` | Transition métier validée par le domaine (`ValidateDecision`, `PublishDocumentVersion`, `SupersedeDecision`…) |
| `delete` | Suppression logique (tombstone) |

Les transitions d'état passent par des **commandes**, pas par des `update` génériques : le serveur applique les invariants métier.

## Outbox locale

```mermaid
stateDiagram-v2
    [*] --> Pending
    Pending --> InFlight: envoi
    InFlight --> Acknowledged: succès
    InFlight --> Conflict: révision divergente
    InFlight --> Rejected: erreur permanente
    InFlight --> Pending: erreur réseau / 5xx (backoff)
    Conflict --> Pending: résolution utilisateur
    Acknowledged --> [*]
    Rejected --> [*]
```

| État | Signification |
|---|---|
| Pending | En attente d'envoi |
| InFlight | En cours d'envoi |
| Acknowledged | Confirmée par le serveur |
| Conflict | Conflit détecté, résolution requise |
| Rejected | Refusée définitivement |

**Règles**
- Une opération reste `InFlight` après un crash : au redémarrage, elle est renvoyée (idempotence serveur).
- Les opérations d'un même agrégat sont envoyées dans l'ordre.
- Les agrégats indépendants peuvent être envoyés en parallèle.
- Backoff exponentiel avec jitter ; les erreurs 4xx non réessayables → `Rejected`.

## Transaction locale

À chaque modification :

```
BEGIN
  valider la commande (domaine)
  appliquer la projection locale
  insérer l'opération dans l'outbox
COMMIT
```

Si l'une des étapes échoue, rien n'est conservé.

## Push — traitement serveur

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Serveur
    participant DB as PostgreSQL
    C->>S: POST /sync/push [operations]
    S->>S: authentification
    S->>S: permissions workspace
    S->>S: déduplication (operation_id)
    S->>S: validation du payload
    S->>DB: vérifier expected_revision
    alt révision valide
        S->>DB: BEGIN / appliquer règles métier / révisions++ / COMMIT
        S-->>C: Acknowledged + état canonique
    else révision divergente
        S-->>C: Conflict + état serveur
    end
```

Ordre de vérification : authentification → permissions → idempotence → validation → révisions → règles métier → enregistrement canonique → incrément des révisions → réponse.

## Pull

```json
POST /sync/pull { "workspace_id": "...", "cursor": "opaque", "limit": 200 }
→ {
  "changes": [
    { "seq": 1042, "entity_type": "decision", "entity_id": "...", "revision": 5,
      "deleted": false, "data": { } }
  ],
  "next_cursor": "opaque",
  "has_more": true
}
```

**Règles**
- Le curseur est **opaque** côté client (séquence serveur monotone par workspace).
- Les changements contiennent l'état canonique de l'entité, pas un delta fragile.
- Le client applique le lot dans **une** transaction locale.
- Le curseur n'est enregistré qu'**après** commit : une interruption rejoue le lot sans perte.
- Les suppressions logiques (tombstones) sont transmises comme des changements.

## Tombstones et suppressions

- Suppression logique : `deleted_at` + tombstone synchronisé.
- Un tombstone ne peut pas être « ressuscité » par un update tardif : le serveur rejette ou transforme en conflit.
- Les tombstones sont conservés côté serveur pour l'ensemble des appareils enregistrés.
- La purge des tombstones est une opération d'administration distincte, jamais automatique sans garantie.

## Politique de conflits par entité

| Entité | Politique |
|---|---|
| Source | Immuable : conflit impossible sur le contenu ; seul le rattachement au projet peut être mergé |
| DocumentVersion | Immuable : nouvelle version plutôt que modification |
| Decision | Nouvelle révision + revue explicite par l'utilisateur |
| KnowledgeItem | Révision + détection de conflit |
| Event | Append-only : jamais de conflit, seulement des doublons évités par `operation_id` |
| Métadonnées (titres, tags) | Merge contrôlé champ par champ |
| Relation | Identifiants stables + contrôle d'intégrité |
| AIProposal | Statut géré par actions humaines ; conflit si statut divergent |

Un conflit doit permettre de **consulter les deux versions** et de choisir : garder la mienne, prendre la serveur, fusionner manuellement.

## Synchronisation des fichiers

Les binaires ne passent **pas** dans le flux des mutations métier.

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Serveur
    participant O as Stockage objet
    C->>C: checksum
    C->>S: demander upload (workspace, taille, checksum)
    S-->>C: URL signée / session
    C->>O: upload (repris si coupure)
    C->>S: enregistrer métadonnées (source_id, checksum, taille)
    S-->>C: métadonnées synchronisées
    Note over C,S: les autres appareils téléchargent à la demande
```

- Upload par morceaux et **reprise** après interruption.
- Vérification du checksum après upload.
- Les fichiers distants sont optionnels ; les originaux restent locaux.

## Codes d'erreur

| Code | Sens | Comportement client |
|---|---|---|
| 401 | Non authentifié | Re-login |
| 403 | Accès workspace refusé | Rejet permanent |
| 404 | Entité inconnue | Rejet ou pull |
| 409 | Conflit de révision | `Conflict` + UI |
| 410 | Entité supprimée | Appliquer tombstone |
| 422 | Validation métier échouée | `Rejected` + raison |
| 426 | Schéma non supporté | Mise à jour requise |
| 429 | Limite de débit | Backoff |
| 5xx | Erreur serveur | Retry avec backoff |

## Versionnement du schéma

- Chaque opération porte `schema_version`.
- Le serveur refuse (`426`) une version inconnue ; le client refuse un changement de pull incompatible.
- Migrations client et serveur testées ensemble sur des bases de référence.
- Un changement incompatible nécessite une stratégie explicite (migration, blocage temporaire).

## Matrice de tests obligatoire

Reprise des 10 scénarios du document de référence, complétés :

1. Modification sur un appareil puis synchronisation.
2. Modification hors ligne puis reconnexion.
3. Interruption pendant un upload.
4. Redémarrage pendant une synchronisation.
5. Répétition d'une opération déjà acceptée (idempotence).
6. Modification concurrente d'une même entité (conflit).
7. Modification de deux entités indépendantes (parallélisme).
8. Suppression et propagation du tombstone.
9. Conflit entre deux appareils.
10. Reprise après erreur serveur.
11. **Pull interrompu avant commit du curseur** : rejouer le lot.
12. **Opérations reçues dans le désordre entre agrégats** : pas d'incohérence.
13. **Mise à jour tardive d'une entité supprimée** : pas de résurrection.
14. **Incompatibilité de `schema_version`** : refus propre.
15. **Isolation workspace** : une opération d'un workspace ne modifie jamais un autre.
16. **Upload de fichier volumineux interrompu puis repris.**

Le prototype de Phase 0.1 doit fournir des **preuves de comportement**, pas seulement une démo.

## Points ouverts

- Taille maximale d'un lot d'opérations.
- Compression et pagination du pull.
- Politique exacte de fusion des métadonnées.
- Rétention et purge des tombstones.
- Gestion des appareils révoqués et de leurs opérations en attente.
