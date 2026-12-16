# 03 — Conventions de développement

- **Statut :** Validé
- **Dernière mise à jour :** 2026-12-15

## Langue

| Élément | Langue |
|---|---|
| Documentation | Français |
| Identifiants de code, types, entités, champs | Anglais |
| Chaînes d'interface | Français (i18n prévue plus tard) |
| Messages de commit | Anglais, impératif |
| Commentaires de code | Anglais, uniquement si le code ne se suffit pas |

## Nommage

| Élément | Convention | Exemple |
|---|---|---|
| Composants React | PascalCase | `DecisionCard.tsx` |
| Modules TS | camelCase | `decisionService.ts` |
| Types / interfaces | PascalCase | `KnowledgeItem` |
| Fonctions / variables | camelCase | `validateDecision()` |
| Constantes | SCREAMING_SNAKE_CASE | `MAX_IMPORT_SIZE` |
| Tables / colonnes SQL | snake_case | `document_version` |
| Événements de domaine | PascalCase au passé | `DecisionValidated` |
| Commandes | PascalCase impératif | `ValidateDecision` |
| Fichiers de documentation | kebab-case préfixé | `02-domain-model.md` |
| ADR | `ADR-XXXX-titre-court.md` | `ADR-0005-hybrid-domain-model.md` |

## Identifiants et temps

- IDs : UUIDv7 générés côté client.
- Dates applicatives : UTC, ISO 8601 ; affichage localisé côté UI.
- `created_at` n'est jamais utilisé pour ordonner des modifications concurrentes.
- Toute suppression est logique par défaut (`deleted_at`).

## Code

- TypeScript `strict` activé ; pas de `any` implicite.
- Rust : `cargo fmt`, `cargo clippy` sans avertissement bloquant.
- Fonctions courtes, dépendances explicites, pas d'état global mutable.
- Le domaine ne dépend d'aucun framework UI ni d'aucun fournisseur.
- Pas de SQL construit par concaténation de chaînes.
- Pas de secret dans le code.

## Gestion des erreurs

- Erreurs typées et explicites côté domaine.
- Messages utilisateur clairs, sans jargon technique.
- Les erreurs inattendues sont journalisées avec contexte (sans données sensibles).
- Pas de `catch` silencieux.

## Journalisation

- Logs structurés (niveau, contexte, identifiant de corrélation).
- Jamais de contenu de source, de clé ou de jeton complet.
- Les événements métier importants passent par le journal d'événements du domaine, pas par les logs techniques.

## Git

- Branche principale : `main`, toujours buildable.
- Branches : `feat/…`, `fix/…`, `docs/…`, `chore/…`.
- Commits conventionnels :

```
feat(decision): validate decision with supersede link
fix(sync): prevent tombstone resurrection on late update
docs(adr): add ADR-0005 hybrid domain model
```

- Petites pull requests, une intention par PR.
- Pas de commit direct sur `main` pendant le développement actif.

## Pull requests

- Description : quoi, pourquoi, comment vérifier.
- Tests exécutés et résultats.
- Lien vers l'issue ou l'ADR concernés.
- Mise à jour documentaire si une décision change.

## Processus ADR

1. Ouvrir une proposition (`Proposé`) avec contexte et alternatives.
2. Discuter, prototyper si nécessaire.
3. Passer `Accepté` après validation.
4. Ne plus modifier un ADR accepté : en créer un nouveau qui le remplace.
5. Mettre à jour l'index [`docs/adr/README.md`](../adr/README.md).

## Documentation

- Un document `Validé` ne se modifie pas silencieusement.
- Toute évolution importante met à jour les documents concernés dans le même changement.
- Les décisions techniques se relient à leurs preuves (prototype, mesure, test).
- Les diagrammes sont en Mermaid.

## Versionnement

- SemVer pour les applications et les schémas d'export.
- `schema_version` explicite pour les opérations de synchronisation et les schémas de proposition IA.
- Toute migration de données est versionnée et réversible ou sauvegardée.
