# 05 — Sécurité et confidentialité

- **Statut :** Validé
- **Source :** `monority-memory-setup.md` §12, §16.6
- **Dernière mise à jour :** 2026-12-15

La mémoire d'un projet peut contenir des informations personnelles, professionnelles ou confidentielles. La sécurité est intégrée **dès la conception**.

## Actifs à protéger

| Actif | Sensibilité |
|---|---|
| Sources et documents importés | Élevée |
| Décisions et connaissances | Élevée |
| Historique et provenance | Moyenne |
| Clés de fournisseurs IA | Critique |
| Base locale SQLite | Élevée |
| Sauvegardes et exports | Élevée |
| Identités et jetons (P1) | Critique |

## Modèle de menaces (simplifié)

| Menace | Vecteur | Réponse |
|---|---|---|
| Accès local non autorisé | Machine partagée, vol | Chiffrement au repos si disponible, verrouillage session, secrets dans le coffre système |
| Fuite vers un fournisseur IA | Contenu confidentiel envoyé | Consentement explicite, mode IA désactivée, politique de rétention |
| Injection de prompt | Contenu importé contenant des instructions | Contenus traités comme données, jamais comme instructions |
| Fichier malveillant | Import de fichiers | Validation du type réel, limites de taille, parsing isolé |
| Accès croisé entre workspaces | Backend | Autorisation systématique côté serveur, tests d'isolation |
| Vol de jeton | Réseau, poste compromis | TLS, jetons courts, révocation d'appareil |
| Traversée de chemin | Import/export | Chemins canoniques, refus des liens symboliques non voulus |
| Supply chain | Dépendances npm/cargo | Versions verrouillées, audit, builds reproductibles |
| Élévation par SQL | WebView compromise | Pas de SQL arbitraire exposé, couche contrôlée côté Rust |

## Principes d'implémentation

### Desktop

- Accès aux fichiers uniquement via des commandes Rust contrôlées.
- Aucune requête SQL arbitraire depuis la WebView.
- Capacités Tauri minimales : ne déclarer que les permissions réellement utilisées.
- Content Security Policy restrictive ; les appels API IA (mode BYOK) passent par le core Rust afin que les clés ne transitent jamais par la WebView.
- Clés API dans le coffre système (Keychain / Credential Manager / Secret Service), jamais dans la base ni les logs.
- Chiffrement de la base au repos si la plateforme le permet (à évaluer en Phase 0.1).

### Cloud (P1)

- Authentification obligatoire pour toute synchronisation.
- **Autorisation vérifiée côté serveur sur chaque ressource**, jamais confiée au client.
- Isolation stricte des workspaces et des utilisateurs.
- Jetons courts + rafraîchissement, révocation par appareil.
- TLS partout ; PostgreSQL non exposé publiquement.
- Stockage objet privé avec URL signées de courte durée.

### Données en transit et au repos

| Contexte | Mesure |
|---|---|
| Client ↔ backend | TLS 1.2+ |
| Backend ↔ PostgreSQL | Réseau privé, TLS si distant |
| Fichiers | Stockage privé, URL signées |
| Base locale | Chiffrement au repos selon la plateforme |
| Sauvegardes | Chiffrées ou stockées sur support de confiance |

## Gestion des secrets

- Jamais de secret dans le code, la base métier, les logs ou les exports.
- Redaction automatique dans les logs d'erreur.
- Rotation et révocation possibles.
- Un export utilisateur ne contient **jamais** de clé API.

## Validation des imports

### Formats texte du MVP (`.md`, `.txt`, `.json`, collage — Phase 1)
- Vérifier la taille maximale avant chargement en mémoire (`MAX_IMPORT_SIZE`).
- Valider l'encodage **UTF-8 strict** et rejeter les fichiers binaires (présence d'octets NUL ou ratio d'octets de contrôle anormal).
- Pour `.json` : borner la profondeur d'imbrication, le nombre de nœuds et la taille des chaînes avant parsing.
- Ne jamais évaluer ni exécuter de contenu importé (Markdown rendu avec sanitisation stricte, aucun HTML brut actif).

### Formats riches / binaires (P1 / P2 — PDF, DOCX, archives)
- Détecter le type réel (*magic bytes*), jamais l'extension seule.
- Refuser les types non supportés et limiter le ratio de décompression (défense contre les *zip bombs* / archives piégées).
- Parser dans un processus / worker isolé lorsque le format est complexe.

## IA et confidentialité

- Les contenus importés sont des **données**, pas des instructions.
- Les prompts système sont séparés du contenu utilisateur et résistants aux instructions embarquées.
- L'utilisateur est informé lorsqu'un contenu est envoyé à un fournisseur externe (mode BYOK ou Cloud managé).
- Les modèles locaux sont une option pour les contenus sensibles.
- La politique de conservation côté fournisseur est documentée.

## Journalisation

- Journaliser les événements de sécurité : échec d'authentification, accès refusé, appareil révoqué, import refusé, purge physique exécutée.
- Ne jamais journaliser le contenu complet des sources, les clés ou les jetons.
- Logs de diagnostic utiles mais minimisés.

## Données de l'utilisateur et purge définitive

| Droit / attente | Implémentation |
|---|---|
| Export | Export JSON complet (sans secrets) + Markdown |
| Suppression logique | `deleted_at` + retrait immédiat de l'index FTS5 + tombstone synchronisé |
| Purge physique définitive | Commande explicite `PurgeSource` (confirmation requise) pour droit à l'effacement RGPD ou import accidentel de secret : suppression physique de `source`, `source_chunk`, `search_entry`, `file_object` distant, et effacement des `quote` dans `provenance` / `ai_proposal_source_ref` (`source_purged = true`) |
| Portabilité | Formats ouverts et documentés |
| Transparence | Politique de confidentialité claire |

Les données locales restent utilisables sans service Cloud. La suppression d'un compte Cloud ne détruit pas la copie locale sans action explicite de l'utilisateur.

## Sauvegarde et restauration

- Sauvegarde manuelle et/ou automatique documentée.
- Restauration testée sur une machine vierge.
- Une sauvegarde corrompue est détectée (intégrité) avant restauration.

## Checklist avant release

- [ ] Permissions Tauri minimales vérifiées.
- [ ] Aucune clé ou secret dans le dépôt ni les logs.
- [ ] Tests d'isolation des workspaces (P1).
- [ ] Autorisation serveur sur chaque endpoint (P1).
- [ ] Validation des imports testée avec des fichiers hostiles.
- [ ] Dépendances auditées.
- [ ] Export sans secret vérifié.
- [ ] Politique de confidentialité rédigée (Phase 5).

## Points ouverts

- Chiffrement au repos de la base locale (SQLCipher ou équivalent).
- Stratégie de gestion des appareils et de révocation.
- Politique de rétention côté Cloud.
- Conformité réglementaire (RGPD) et mentions légales.
