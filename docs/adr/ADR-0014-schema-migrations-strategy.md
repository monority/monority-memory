# ADR-0014 — Stratégie de migrations de schéma (SQLite et PostgreSQL)

- **Statut :** Proposé (à valider sur le prototype Phase 0.1)
- **Date :** 2026-12-15
- **Décideurs :** Fondateur / Architecture (à confirmer)
- **Décision liée :** D2, D11, [`06-relational-schema.md`](../architecture/06-relational-schema.md), [`03-sync-protocol.md`](../architecture/03-sync-protocol.md)
- **Remplace :** —
- **Affecte :** [`../architecture/06-relational-schema.md`](../architecture/06-relational-schema.md), [`../engineering/02-testing-strategy.md`](../engineering/02-testing-strategy.md)

## Contexte

PROJECT MEMORY maintient deux moteurs relationnels alignés sur un même modèle logique : **SQLite** embarqué sur les machines utilisateurs (Desktop) et **PostgreSQL** côté serveur (Cloud P1). De plus, des clients Desktop de versions légèrement différentes peuvent se synchroniser avec le serveur. Une migration ratée sur une base locale utilisateur entraînerait une perte de données inacceptable.

## Décision proposée

Adopter des **migrations SQL explicites, numérotées, transactionnelles et avant-garde (expand-and-contract)**, sans dépendre d'un générateur magique d'ORM :

1. **Format et versionnement :**
   - Fichiers SQL numérotés séquentiellement (`001_*.sql`, `002_*.sql`, …) versionnés dans le dépôt, séparés entre `sqlite/` et `postgres/` mais issus du même modèle logique.
   - Table de suivi `schema_migration(version, name, applied_at)` sur les deux moteurs.
2. **Sécurité sur Desktop (SQLite) :**
   - **Sauvegarde automatique obligatoire avant toute migration** (`backups/pre-migration-v{N}-{timestamp}.db` via `VACUUM INTO` / Online Backup API).
   - Exécution de chaque migration dans **une transaction dédiée** avec `PRAGMA foreign_keys = ON` puis `PRAGMA foreign_key_check` et `PRAGMA integrity_check` avant validation.
   - **Aucun downgrade automatique** : en cas d'échec ou de retour arrière d'application, restauration explicite de la sauvegarde pré-migration.
3. **Compatibilité synchronisation (`schema_version`) :**
   - Distinction stricte entre **version de schéma SQL interne** (`schema_migration.version`, évolutions non cassantes : ajout de colonne nullable, d'index) et **version de contrat de synchronisation** (`schema_version` dans l'enveloppe d'opération).
   - Les évolutions serveur suivent le motif **expand-and-contract** (ajout compatible → mise à jour des clients → nettoyage) ; seule une rupture de contrat incrémente `schema_version` et déclenche `426 Upgrade Required`.

## Alternatives considérées

| Option | Avantages | Inconvénients |
|---|---|---|
| ORM auto-sync (Prisma / Drizzle push) | Rapide au prototypage | Contrôle limité sur triggers FTS5 / append-only, risque de divergence SQLite/PG |
| Migrations SQL explicites + expand-and-contract (proposé) | Contrôle total des triggers/index partiels, auditable, zéro magie | Demande de maintenir deux jeux de scripts SQL synchronisés |
| Down-migrations automatiques | Théoriquement réversible | Souvent non testées, destructives en présence de nouvelles colonnes/données |

## Conséquences

### Positives
- Les triggers critiques (`event` append-only, `source` immuable, `search_fts`) sont maîtrisés à 100 %.
- Une mise à jour Desktop ne peut jamais corrompre silencieusement la base locale grâce à la sauvegarde pré-migration.
- Le serveur peut évoluer sans bloquer immédiatement les appareils Desktop en retard.

### Négatives / coûts
- Chaque évolution de schéma implique deux scripts (`sqlite` et `postgres`) et un test de migration depuis la version précédente (`N-1 → N`).
- Les sauvegardes pré-migration consomment de l'espace disque (politique de rétention locale à borner, ex. garder les 3 dernières).

### Neutres
- Le moteur d'exécution des migrations peut être une bibliothèque légère (ex. `refinery` / `rusqlite_migration` en Rust, runner SQL simple côté Node.js).

## Preuves et suivi

Critères pour passer en `Accepté` en Phase 0.1 :
1. Exécution réussie de [`001_sqlite.sql`](../specs/sql/001_sqlite.sql) et [`001_postgres.sql`](../specs/sql/001_postgres.sql) dans la CI.
2. Test automatisé d'une migration simulée `001 → 002` sur une base SQLite peuplée (sauvegarde auto + vérification `integrity_check` + préservation des données existantes).
3. Test du scénario `426 Upgrade Required` dans le harnais de synchronisation (scénario #14).
