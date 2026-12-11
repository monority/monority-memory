# 05 — Sécurité et confidentialité

- **Statut :** Draft
- **Source :** `monority-memory-setup.md` §12, §16.6
- **Dernière mise à jour :** 2026-12-11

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
- Content Security Policy restrictive.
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

- Vérifier la taille avant chargement.
- Détecter le type réel (magic bytes), pas seulement l'extension.
- Refuser les types non supportés proprement.
- Limiter la taille et la profondeur des structures JSON/archives.
- Parser dans un processus/worker isolé lorsque le format est complexe.
- Ne jamais exécuter de contenu importé.

## IA et confidentialité

- Les contenus importés sont des **données**, pas des instructions.
- Les prompts système sont séparés du contenu utilisateur et résistants aux instructions embarquées.
- L'utilisateur est informé lorsqu'un contenu est envoyé à un fournisseur externe.
- Les modèles locaux sont une option pour les contenus sensibles.
- La politique de conservation côté fournisseur est documentée.

## Journalisation

- Journaliser les événements de sécurité : échec d'authentification, accès refusé, appareil révoqué, import refusé.
- Ne jamais journaliser le contenu complet des sources, les clés ou les jetons.
- Logs de diagnostic utiles mais minimisés.

## Données de l'utilisateur

| Droit / attente | Implémentation |
|---|---|
| Export | Export JSON complet + Markdown |
| Suppression | Suppression locale et distante selon les règles documentées |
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
