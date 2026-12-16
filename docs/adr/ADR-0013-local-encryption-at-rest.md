# ADR-0013 — Chiffrement local au repos sur Desktop

- **Statut :** Proposé (à trancher après prototype Phase 0.1)
- **Date :** 2026-12-15
- **Décideurs :** Fondateur / Architecture (à confirmer)
- **Décision liée :** D3, D5, [`05-security-privacy.md`](../architecture/05-security-privacy.md)
- **Remplace :** —
- **Affecte :** [`../architecture/05-security-privacy.md`](../architecture/05-security-privacy.md), [`../engineering/01-tech-stack.md`](../engineering/01-tech-stack.md)

## Contexte

La base SQLite locale stocke des informations potentiellement sensibles (conversations, décisions stratégiques, notes personnelles). En même temps, l'application Desktop doit rester simple à installer, multiplateforme (macOS, Windows, Linux), rapide sur FTS5 et exploitable **sans compte** (ADR-0008). Les secrets applicatifs (clés API BYOK, jetons Cloud) ne sont déjà jamais stockés dans SQLite, mais dans le coffre système de l'OS.

Il faut arbitrer la stratégie de chiffrement de la base SQLite locale au repos.

## Décision proposée

Approche **en deux paliers** :

1. **Secrets (Phase 1 / Phase 2 — obligatoire dès le départ) :** toutes les clés API et jetons vivent exclusivement dans le **coffre système** (macOS Keychain, Windows Credential Manager, Linux Secret Service via `keyring`), jamais dans SQLite ni dans la WebView.
2. **Base SQLite (Option B retenue par défaut, Option A évaluée en Phase 0.1) :**
   - **Par défaut en Phase 1 :** s'appuyer sur le chiffrement disque de l'OS (FileVault, BitLocker, LUKS) avec permissions fichier strictes (`0600` sur POSIX, ACL utilisateur sur Windows) et avertissement explicite si l'utilisateur active une sauvegarde sur support externe non chiffré.
   - **Évaluation SQLCipher (Phase 0.1) :** prototyper l'intégration de `rusqlite` + `bundled-sqlcipher` avec clé générée aléatoirement et stockée dans le coffre système OS (zéro mot de passe additionnel obligatoire pour l'utilisateur, mode optionnel à phrase secrète pour les utilisateurs avancés). Si le surcoût de build multiplateforme (CI macOS/Windows/Linux) et l'impact sur FTS5 restent < 15 %, activer SQLCipher par défaut avant la release publique.

## Alternatives considérées

| Option | Avantages | Inconvénients |
|---|---|---|
| A. SQLCipher obligatoire dès le jour 1 | Protection contre la lecture directe du fichier `.db` par un autre processus utilisateur | Complexité de build cross-plateforme (OpenSSL / libcrypto), gestion de récupération de clé sur Linux headless, complexité de debug/backup |
| B. Chiffrement OS uniquement | Zéro friction build, FTS5 natif standard, backups SQLite simples | Ne protège pas contre un autre programme tournant sous la même session utilisateur |
| C. Deux paliers : coffre système obligatoire + prototype SQLCipher avant release (proposé) | Ne bloque pas Phase 1, protège immédiatement les secrets, tranche SQLCipher sur mesures réelles | Demande une migration chiffrée (`sqlcipher_export`) si activé après coup |

## Conséquences

### Positives
- Les secrets critiques (clés IA, jetons) sont protégés dès le premier jour.
- Aucune friction de mot de passe au démarrage en mode local sans compte.
- Le choix SQLCipher repose sur un benchmark réel (build CI + latence FTS5), conformément à la règle de gouvernance n°7.

### Négatives / coûts
- Si SQLCipher est adopté ultérieurement, il faut fournir une commande de migration transparente d'une base en clair vers une base chiffrée (avec sauvegarde préalable).
- Les sauvegardes manuelles exportées doivent préciser clairement si elles sont chiffrées ou en clair.

### Neutres
- Le schéma logique (`001_sqlite.sql`) reste identique avec ou sans SQLCipher.

## Preuves et suivi

Critères pour passer en `Accepté` en Phase 0.1 :
1. Build CI vert de Tauri + `rusqlite` (avec et sans `bundled-sqlcipher`) sur macOS, Windows et Linux.
2. Mesure de l'impact sur l'ouverture projet et la recherche FTS5 sur le jeu de référence (≥ 500 sources, ≥ 5 000 entités).
3. Validation du comportement sur Linux lorsque aucun trousseau Secret Service n'est disponible (repli explicite et sûr).
