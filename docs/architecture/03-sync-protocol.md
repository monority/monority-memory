# 03 — Protocole de synchronisation

- **Statut :** Validé *(harnais 20/20 scénarios passant en SQLite ; validation CI PostgreSQL réel en Phase 0.1)*
- **Source :** `monority-memory-setup.md` §9
- **Décisions liées :** D1 (sync hybride), D11 (sync propriétaire applicative)
- **Dernière mise à jour :** 2026-12-15

## Objectifs

1. Aucune perte silencieuse de modification.
2. Idempotence : une opération acceptée n'est jamais appliquée deux fois.
3. Reprise après coupure réseau, redémarrage ou réponse tardive.
4. Conflits **visibles** et résolus selon la nature de l'entité.
5. Le Desktop reste pleinement utilisable hors ligne (y compris sans compte).

## Non-objectifs (P1)

- Synchronisation temps réel de type collaboratif.
- Résolution automatique globale par Last-Write-Wins.
- Offline complet côté Web (online-first).

## Modèle de révisions

| Révision | Portée | Rôle |
|---|---|---|
| `entity_revision` | Une entité | Détecter une modification concurrente de la même entité |
| `aggregate_revision` | Un agrégat | Protéger les invariants métier multi-entités (ex. une seule version `Active` dans `Document`) |

- Le **serveur** attribue les révisions canoniques (incrément monotone strict par entité / agrégat).
- Pour un agrégat mono-entité (ex. `OpenQuestion`), `entity_revision == aggregate_revision`.
- Le client envoie `expected_entity_revision` et `expected_aggregate_revision` : la dernière révision serveur connue sur laquelle il a construit sa modification.
- Si la révision attendue ≠ révision serveur → **conflit** (`409`), sauf politique de fusion 3-voies explicitement autorisée pour les métadonnées.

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
  "operation_type": "command | create | update | composite | delete",
  "command": "ValidateDecision",
  "expected_entity_revision": 4,
  "expected_aggregate_revision": 7,
  "preconditions": [
    { "aggregate_type": "decision", "aggregate_id": "uuid-old", "expected_aggregate_revision": 3 }
  ],
  "base_fields": {},
  "payload": {},
  "schema_version": 1,
  "created_at": "2026-12-12T10:00:00Z"
}
```

- `created_at` est **diagnostique**, jamais une autorité d'ordre.
- `operation_id` est généré côté client et garantit l'idempotence.
- `preconditions` est utilisé pour les opérations `composite` (multi-agrégats).
- `base_fields` (optionnel, pour `update` sur métadonnées fusionnables) contient les valeurs avant modification afin de permettre une fusion 3-voies déterministe côté serveur.

## Types d'opérations

| Type | Usage |
|---|---|
| `create` | Création d'une entité |
| `update` | Modification de métadonnées sans transition métier (ex. titre, description, phase) |
| `command` | Transition métier mono-agrégat validée par le domaine (`ValidateDecision`, `PublishDocumentVersion`…) |
| `composite` | Commande métier atomique touchant plusieurs agrégats (`ImportSource`, `SupersedeDecision`, `AcceptProposal`) |
| `delete` | Suppression logique (tombstone) |

Les transitions d'état passent par des **commandes**, pas par des `update` génériques : le serveur ré-applique les invariants métier.

### Commandes composites (multi-agrégats)

Les trois commandes atomiques `ImportSource`, `SupersedeDecision` et `AcceptProposal` emploient `operation_type = "composite"` :

1. Le client liste dans `preconditions` tous les agrégats existants touchés et leur `expected_aggregate_revision`.
2. Côté serveur, la transaction PostgreSQL verrouille les agrégats concernés (`SELECT ... FOR UPDATE`) dans un **ordre déterministe trié par `(aggregate_type, aggregate_id)`** afin d'empêcher tout deadlock.
3. Si une seule précondition échoue ou qu'un invariant est violé, **toute la transaction est annulée** (`409 Conflict` avec l'état canonique de chaque agrégat impliqué) : aucun état partiel n'est jamais persisté.

## Outbox locale et chaînage hors ligne

```mermaid
stateDiagram-v2
    [*] --> Pending
    Pending --> InFlight: envoi
    InFlight --> Acknowledged: succès (+ rebase suite)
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
- Une opération restée `InFlight` après un crash est renvoyée au redémarrage (idempotence serveur).
- Les opérations d'un même agrégat sont envoyées **strictement une par une dans l'ordre**.
- Les agrégats indépendants peuvent être envoyés en parallèle.
- Backoff exponentiel avec jitter ; les erreurs 4xx non réessayables → `Rejected`.

### Chaînage de modifications hors ligne (rebase d'outbox)

Lorsqu'un utilisateur effectue plusieurs opérations hors ligne d'affilée sur le même agrégat (`op1` puis `op2`, toutes deux construites sur la dernière révision serveur connue `R = 4`) :

1. `op1` est envoyée en premier avec `expected_revision = 4`.
2. Si le serveur accepte `op1` et retourne la nouvelle révision canonique `R = 5`, le client **met à jour dans la même transaction SQLite** :
   - le statut d'`op1` → `Acknowledged` ;
   - `sync_server_shadow` avec l'état canonique retourné (`R = 5`) ;
   - le champ `expected_entity_revision` / `expected_aggregate_revision` de la prochaine opération `Pending` sur la même entité/agrégat (`op2`) : `4 → 5`.
3. `op2` peut ensuite être envoyée sans déclencher de faux conflit `409`.
4. Si `op1` passe en `Conflict`, les opérations suivantes sur le même agrégat restent bloquées en `Pending` jusqu'à résolution utilisateur d'`op1`.

## Transaction locale

À chaque modification (lorsque la synchronisation Cloud est activée) :

```
BEGIN
  valider la commande (domaine)
  appliquer la projection locale + index FTS5
  insérer l'opération dans sync_outbox
COMMIT
```

Si l'une des étapes échoue, rien n'est conservé. En mode 100 % local sans compte, `sync_outbox` n'est **pas** alimentée (voir section Bootstrap ci-dessous).

## Push — traitement serveur

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Serveur
    participant DB as PostgreSQL
    C->>S: POST /sync/push [operations]
    S->>S: authentification + révocation appareil
    S->>S: permissions workspace
    S->>DB: déduplication (server_operation_receipt)
    S->>S: validation schéma & payload
    S->>DB: BEGIN / verrou agrégat(s) + workspace_sync_state FOR UPDATE
    S->>DB: vérifier expected_revision / preconditions
    alt révision valide
        S->>DB: appliquer règles métier / révisions++ / seq++ / server_change / receipt / COMMIT
        S-->>C: Acknowledged + état canonique + new_seq
    else révision divergente
        S->>DB: ROLLBACK
        S-->>C: 409 Conflict + état canonique serveur
    end
```

Ordre de vérification : authentification → statut de l'appareil (non révoqué) → permissions workspace → idempotence (`server_operation_receipt`) → `schema_version` → validation payload → verrous + révisions → règles métier → incrément `workspace_sync_state.last_seq` → écriture `server_change` + reçu → `COMMIT` → réponse.

## Pull et protection contre les trous de séquence

```json
POST /sync/pull { "workspace_id": "...", "cursor": "opaque", "limit": 200 }
→ {
  "changes": [
    {
      "seq": 1042,
      "origin_operation_id": "uuidv7",
      "entity_type": "decision",
      "entity_id": "...",
      "entity_revision": 5,
      "aggregate_revision": 8,
      "deleted": false,
      "data": { }
    }
  ],
  "next_cursor": "opaque",
  "has_more": true
}
```

### Garantie « zéro trou » côté PostgreSQL

En PostgreSQL, une séquence `BIGSERIAL` est attribuée hors ordre de commit : une transaction lente qui obtient `seq = 100` peut committer après une transaction rapide qui a obtenu `seq = 101`, provoquant une perte silencieuse pour un client qui `pull` entre-temps.

Pour éliminer ce risque :
- Chaque workspace dispose d'une ligne `workspace_sync_state(workspace_id, last_seq)`.
- Toute transaction d'écriture verrouille cette ligne via `SELECT last_seq FROM workspace_sync_state WHERE workspace_id = $1 FOR UPDATE`, incrémente `last_seq` et insère ses lignes `server_change` avec ce `seq` avant le `COMMIT`.
- Ainsi, les numéros `seq` sont visibles aux lecteurs **strictement dans l'ordre de commit**, sans aucun trou.

### Protection des entités locales *dirty* lors du Pull

Lorsqu'un lot de `pull` est reçu, le client l'applique dans **une** transaction SQLite selon la règle suivante pour chaque changement `(entity_type, entity_id)` :

1. **Mettre à jour `sync_server_shadow`** avec le dernier état canonique serveur (`server_revision`, `server_state_json`).
2. **Vérifier l'existence d'opérations locales en attente** (`state IN ('Pending','InFlight','Conflict')`) sur `(entity_type, entity_id)` dans `sync_outbox` :
   - **Aucune opération locale en attente** → appliquer directement le changement (ou le tombstone) à la projection locale et à l'index FTS5.
   - **Écho de notre propre opération déjà confirmée** (`origin_operation_id` déjà `Acknowledged`) → ignorer si la révision locale est déjà ≥ `entity_revision`.
   - **Opérations locales en attente et changement externe** → **ne jamais écraser la projection locale**. Conserver la projection locale telle quelle ; le prochain `push` (ou l'évaluation immédiate du conflit local) présentera le diff 3-voies (`base = ancien shadow`, `local = projection locale`, `serveur = nouveau shadow`).
3. **N'enregistrer `next_cursor` qu'après `COMMIT`** : une interruption rejoue le lot de façon idempotente.

## Bootstrap local → Cloud (premier rattachement)

Conformément à [`ADR-0008`](../adr/ADR-0008-local-first-accounts.md), un utilisateur peut travailler des mois en local sans compte ni `sync_outbox`. Lorsqu'il active la synchronisation Cloud pour la première fois :

1. **Cas A — Publication d'un workspace local vers un nouveau workspace Cloud :**
   - Le client exécute un **bootstrap ordonné par graphe de dépendances** (`workspace` → `projects` → `milestones` → `sources` + `source_chunks` → `project_sources` → `documents` + `document_versions` → `decisions` + `decision_revisions` → `knowledge_items` + `knowledge_item_revisions` → `open_questions` → `import_jobs` → `ai_proposals` + `ai_proposal_source_refs` → `provenances` → `relations` → `snapshots` → `events`).
   - Chaque lot utilise des `operation_id` déterministes ou persistés pour garantir la reprise idempotente en cas de coupure en plein bootstrap.
   - Une fois le bootstrap terminé, le serveur retourne le `initial_cursor`, le client initialise `sync_server_shadow` et active l'enregistrement dans `sync_outbox` pour toutes les mutations ultérieures.
2. **Cas B — Connexion d'un appareil vierge à un workspace Cloud existant :**
   - `pull` complet depuis le curseur `0` par lots paginés, puis activation de `sync_outbox`.
3. **Cas C — Appareil local non vide connecté à un compte possédant déjà un workspace distant :**
   - Ne jamais fusionner silencieusement deux workspaces distincts : l'utilisateur choisit de créer un **nouveau workspace Cloud distinct** pour ses données locales (comportement par défaut recommandé) ou de déclencher un import/fusion explicite.

## Tombstones, suppressions logiques et purge physique

- **Suppression logique** : `deleted_at` + tombstone synchronisé dans `server_change(deleted = true)`.
- **Anti-résurrection** : un tombstone ne peut pas être ressuscité par un `update` ou une `command` tardive ; le serveur renvoie `410 Gone` ou `409 Conflict` avec l'état supprimé.
- **Purge physique (`PurgeSource`)** : transmise comme une opération dédiée `PurgeSource` qui supprime physiquement le contenu et les chunks côté serveur + stockage objet, et diffuse un événement de purge dans `server_change` afin que chaque appareil local efface sa copie et marque `source_purged = true` sur les provenances liées.
- Les tombstones sont conservés côté serveur pour l'ensemble des appareils enregistrés ; leur purge est une opération d'administration distincte, jamais automatique sans garantie de fenêtre d'inactivité.

## Politique de conflits par entité

| Entité | Politique |
|---|---|
| `Source` | Immuable : conflit impossible sur le contenu ; les rattachements `ProjectSource` se fusionnent ensemblistement (union des liens actifs, suppression logique explicite) |
| `DocumentVersion` | Contenu immuable ; en cas de publication concurrente (`Draft → Active`), une seule réussit et l'autre passe en conflit explicite (l'utilisateur choisit quelle version reste `Active`) |
| `Decision` | Nouvelle révision + revue explicite par l'utilisateur ; deux remplacements concurrents d'une même décision produisent deux `Relation(supersedes)` visibles sans écrasement |
| `KnowledgeItem` | Révision + détection de conflit explicite |
| `OpenQuestion` | Révision + détection de conflit explicite (ex. résolue différemment sur deux appareils) |
| `Event`, `DecisionRevision`, `KnowledgeItemRevision`, `Snapshot` | Append-only / immuables : jamais de conflit, déduplication par `operation_id` / `id` |
| Métadonnées (titres, description, phase, préférences) | Fusion 3-voies champ par champ à partir de `base_fields` / `sync_server_shadow` ; conflit si le **même champ** a été modifié différemment des deux côtés |
| `Relation` & `Provenance` | Identifiants stables + unicité sur `(workspace_id, from, to, type)` actif + contrôle d'intégrité |
| `AIProposal` | Statut géré par actions humaines ; conflit si transitions divergentes (ex. `Accepted` vs `Rejected` sur deux appareils) |

Un conflit doit toujours permettre de **consulter la base, la version locale et la version serveur**, et de choisir : garder la mienne, prendre la serveur, ou fusionner manuellement.

## Synchronisation des fichiers

Les binaires ne passent **pas** dans le flux des mutations métier.

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Serveur
    participant O as Stockage objet
    C->>C: checksum SHA-256
    C->>S: demander upload (workspace, source_id, taille, checksum)
    S-->>C: URL signée / session multipart
    C->>O: upload par morceaux (repris si coupure)
    C->>S: finaliser & vérifier checksum (file_object)
    S-->>C: métadonnées synchronisées
    Note over C,S: les autres appareils téléchargent à la demande
```

- Upload par morceaux et **reprise** après interruption.
- Vérification du checksum SHA-256 après upload.
- Les fichiers distants sont optionnels ; les originaux restent locaux.

## Codes d'erreur

| Code | Sens | Comportement client |
|---|---|---|
| 401 | Non authentifié | Re-login |
| 403 | Accès workspace refusé ou appareil révoqué | Rejet permanent / déconnexion appareil |
| 404 | Entité inconnue | Rejet ou pull |
| 409 | Conflit de révision ou de précondition composite | `Conflict` + état serveur + UI |
| 410 | Entité supprimée ou purgée | Appliquer tombstone / purge |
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

Reprise des 16 scénarios initiaux, complétés par les 4 scénarios de concurrence avancée identifiés lors de l'audit :

1. Modification sur un appareil puis synchronisation.
2. Modification hors ligne puis reconnexion.
3. Interruption pendant un upload.
4. Redémarrage pendant une synchronisation (reprise d'opérations `InFlight`).
5. Répétition d'une opération déjà acceptée (idempotence via `server_operation_receipt`).
6. Modification concurrente d'une même entité (conflit `409`).
7. Modification de deux entités indépendantes (parallélisme).
8. Suppression logique et propagation du tombstone.
9. Conflit entre deux appareils et résolution utilisateur (garder local / serveur / fusionner).
10. Reprise après erreur serveur `5xx` (backoff exponentiel).
11. **Pull interrompu avant commit du curseur** : rejouer le lot sans doublon ni perte.
12. **Opérations reçues dans le désordre entre agrégats** : pas d'incohérence.
13. **Mise à jour tardive d'une entité supprimée** : pas de résurrection (`410` / `409`).
14. **Incompatibilité de `schema_version`** : refus propre (`426`).
15. **Isolation workspace** : une opération d'un workspace ne modifie jamais un autre (`403`).
16. **Upload de fichier volumineux interrompu puis repris** avec vérification checksum.
17. **Chaînage de mutations hors ligne sur une même entité** (`op1` puis `op2`) : rebase automatique de `expected_revision` sans faux `409`.
18. **Pull arrivant sur une entité locale *dirty*** : mise à jour du shadow sans écrasement silencieux de la projection locale.
19. **Concurrence PostgreSQL sur `server_change.seq`** (transactions rapides/lentes entrelacées) : zéro trou de séquence sur un `pull` concurrent.
20. **Commande composite en conflit partiel (`SupersedeDecision` / `AcceptProposal`) + Bootstrap local → Cloud interrompu** : atomicité totale (aucun état partiel) et reprise idempotente du bootstrap.

Le prototype de Phase 0.1 doit fournir des **preuves automatisées** sur ces 20 scénarios, pas seulement une démo.

## Points ouverts

- Taille maximale d'un lot d'opérations (`push` / `pull`).
- Compression des payloads sur les lots volumineux.
- Fenêtre de rétention des tombstones et de `server_change` pour appareils longtemps inactifs (forcer un re-bootstrap complet si curseur expiré).
- Parcours UX détaillé de révocation d'un appareil et sort de ses opérations `Pending` locales.
