# ADR-0012 — Emplacement du domaine métier sur Desktop

- **Statut :** Proposé (à trancher après prototype)
- **Date :** 2026-12-11
- **Décideurs :** à définir
- **Décision liée :** D2, D11
- **Remplace :** —
- **Affecte :** [`../engineering/01-tech-stack.md`](../engineering/01-tech-stack.md)

## Contexte

Le Desktop est composé d'une UI React/TypeScript, d'un core Rust (Tauri) et d'une base SQLite. Les invariants métier doivent être garantis à l'écriture, or deux implémentations potentielles coexistent : Rust (accès natif à SQLite) et TypeScript (partage avec le Web et le backend).

Il faut éviter deux écueils :
- une WebView capable d'écrire du SQL arbitraire ou des données incohérentes ;
- une duplication complète des règles métier en Rust **et** en TypeScript.

## Décision proposée

**Option C — hybride :**

- **Rust** expose une API de commandes étroites (jamais de SQL arbitraire) qui garantit :
  - l'atomicité `transaction métier + outbox` ;
  - l'intégrité référentielle et les contraintes structurelles ;
  - les invariants techniques (révisions, tombstones, un seul `Active` par document).
- **TypeScript** porte les règles métier dans `packages/domain`, partagées entre Desktop, Web et serveur.
- Le **serveur** revalide les règles métier en P1 : il reste l'autorité canonique.

## Alternatives

| Option | Avantages | Inconvénients |
|---|---|---|
| A. Domaine en Rust | Invariants locaux garantis, pas de contournement | Règles dupliquées avec le backend TS, vélocité Rust plus lente |
| B. Domaine 100 % TypeScript | Une seule implémentation, partage maximal | La WebView applique les règles métier ; Rust doit rester un simple exécutant |
| C. Hybride (proposé) | Compromis vélocité / garanties | Frontière à spécifier précisément |

## Conséquences

### Positives
- Une seule source de vérité des règles métier (TypeScript partagé).
- La transaction locale et l'outbox restent atomiques côté Rust.
- Le contrat IPC est typé et testable.

### Négatives / coûts
- Deux niveaux de validation à tester et à garder cohérents.
- Risque de dérive entre les contraintes Rust et les règles TS.

### Mesures de réduction du risque
- Contrats JSON Schema dans `packages/contracts`.
- Jeux de tests partagés (vecteurs d'entrée/sortie) exécutés côté Rust et TS.
- Revue obligatoire de toute commande ajoutée à l'API Rust.

## Critères de décision

1. Le prototype démontre-t-il qu'une commande Rust étroite suffit aux parcours P0 ?
2. La duplication résiduelle reste-t-elle inférieure au coût d'un domaine Rust complet ?
3. Les tests partagés détectent-ils les divergences ?

## Preuves et suivi

À valider pendant la Phase 0.1 par un prototype de deux ou trois commandes (`ValidateDecision`, `PublishDocumentVersion`, `AcceptProposal`), puis à passer en `Accepté` ou `Remplacé`.
