# 04 — Architecture IA

- **Statut :** Validé
- **Source :** `monority-memory-setup.md` §10
- **Décisions liées :** D4 (indépendance des fournisseurs)
- **Dernière mise à jour :** 2026-12-15

## Principes

1. **Le domaine ne dépend d'aucun fournisseur.** Le choix du modèle évolue sans refonte métier.
2. **L'IA propose, l'utilisateur valide.** Aucune extraction ne devient une décision ou une connaissance confirmée sans validation humaine.
3. **Sorties structurées et validées** contre un schéma avant d'être présentées.
4. **Tout résultat est traçable** : sources, extraits, fournisseur, modèle, date.
5. **Le produit reste utile sans IA.**

## Couches

```mermaid
flowchart TB
    DOM[Domaine métier] --> ORCH[Orchestration IA]
    ORCH --> REG[Registre de prompts / tâches]
    ORCH --> ADAPT[Adaptateurs fournisseurs]
    ADAPT --> M1[Modèle Cloud A]
    ADAPT --> M2[Modèle Cloud B]
    ADAPT --> M3[Modèle local]
    ORCH --> SCHEMA[Schémas de sortie]
    SCHEMA --> VALID[Validation]
    VALID --> PROP[AIProposal]
    PROP --> HUMAN[Validation humaine]
    HUMAN --> DOM
```

| Couche | Responsabilité | Ignore |
|---|---|---|
| Domaine | Entités, invariants, statuts | Modèles, prompts |
| Orchestration | Choisir la tâche, construire le contexte, appeler, valider | Détails des fournisseurs |
| Registre de prompts | Versions de prompts par tâche | Code métier |
| Adaptateurs | Traduire en appels fournisseur, erreurs, coûts | Règles métier |
| Schémas de sortie | JSON Schema par type de proposition | Texte libre |
| Validation | Schéma + cohérence + extraits cités | Validation humaine |

## Catalogue de tâches

| Tâche | Entrée | Sortie structurée |
|---|---|---|
| `analyze_conversation` | chunks d'une conversation | sujets, décisions, connaissances, questions ouvertes, évolutions |
| `extract_decisions` | chunks + contexte projet | décisions candidates avec extraits |
| `extract_knowledge` | chunks + contexte projet | knowledge items candidats |
| `identify_open_questions` | sources + décisions | questions ouvertes |
| `classify_source` | source + projets candidats | projet(s) proposé(s), confiance |
| `propose_relations` | entités récentes | relations candidates avec justification |
| `summarize_project` | données structurées + sources | synthèse de reprise (faits / hypothèses / propositions) |
| `detect_inconsistencies` (P2) | décisions, connaissances, documents | contradictions et obsolescences candidates |

Chaque tâche déclare : prompt, schéma de sortie, modèle préféré, budget maximal, critères d'acceptation.

## Pipeline d'extraction

```mermaid
sequenceDiagram
    participant U as Utilisateur
    participant O as Orchestration
    participant P as Fournisseur
    participant V as Validation
    participant I as Inbox
    U->>O: import / demande d'analyse
    O->>O: construire le contexte (chunks, projet, entités liées)
    O->>P: prompt + schéma de sortie
    P-->>O: réponse JSON
    O->>V: schéma + extraits cités + cohérence
    alt valide
        V->>I: AIProposal (Proposed)
    else invalide
        V-->>O: rejet / nouvelle tentative bornée
    end
    I-->>U: affichage des propositions
    U->>I: accepter / modifier / rejeter / différer
```

- **Deux tentatives maximum** par défaut, puis échec explicite (jamais de boucle infinie).
- Une sortie non conforme au schéma n'est jamais présentée comme valide.
- **Ancrage déterministe vérifié par le code :** le modèle fournit `chunk_id` et un extrait exact (`quote`), **jamais** les indices de caractères. La couche de validation recherche le `quote` dans le chunk (correspondance exacte puis normalisée sur les espaces/retours à la ligne) pour **calculer et vérifier** `char_start` et `char_end` de manière déterministe. Si l'extrait n'est pas retrouvé dans la source, la proposition est rejetée techniquement.

## Contenu d'une AIProposal

```
AIProposal {
  id, workspace_id, project_id?    // project_id NULL si destination incertaine (Inbox)
  import_job_id?
  task_type
  content            : JSON conforme au schéma de la tâche (immuable)
  source_refs        : [{ source_id, chunk_id, quote, char_start, char_end }]
  provider?, model?
  prompt_version
  generated_at
  status             : Proposed | Accepted | Rejected | Deferred
  reviewed_at?, reviewed_by?
  target_entity_type?, target_entity_id?  // créée à l'acceptation (+ copie vers Provenance)
}
```

Le contenu proposé est **immuable**. Une acceptation avec modification crée l'entité cible avec le contenu édité, recopie les `source_refs` dans la table `provenance` de l'entité cible et conserve la proposition d'origine intacte.

## Modes d'exécution IA (BYOK local vs Cloud managé)

| Mode | Phase | Exécution | Clés & facturation | Confidentialité |
|---|---|---|---|---|
| **Désactivé** | Toutes | Aucune | Aucune | 100 % hors ligne |
| **Modèle local** | Phase 2+ | Desktop → runtime local (ex. Ollama / llama.cpp) | Aucune clé externe | Les données ne quittent pas la machine |
| **BYOK (clé personnelle)** | Phase 2+ | Desktop (core Rust, jamais la WebView) → API fournisseur | Clé utilisateur dans le coffre système | Envoi direct utilisateur → fournisseur, consentement explicite |
| **IA managée Cloud** | Phase 5 | Desktop/Web → Backend → API fournisseur | Quotas & facturation gérés par le backend | Transit chiffré via backend, politique de rétention zéro-entraînement documentée |

En mode Desktop BYOK, les appels réseau vers les fournisseurs IA sont exécutés depuis le **core natif Rust** (et non depuis la WebView) afin que la clé API ne soit jamais exposée au contexte JavaScript et que la CSP de la WebView reste strictement verrouillée.

## Construction du contexte

Ordre de priorité :

1. Données structurées du projet (objectif, décisions validées, connaissances confirmées).
2. Sources pertinentes (recherche FTS5, chunks voisins).
3. Relations utiles.
4. Historique récent.

Le contexte est **borné** : nombre de chunks, taille en tokens, budget. Au-delà, les éléments sont sélectionnés, jamais tronqués silencieusement au milieu d'une phrase.

## Coût et modèles

| Mécanisme | Règle |
|---|---|
| Choix du modèle par tâche | Tâche simple → modèle léger ; synthèse → modèle plus capable |
| Limitation des appels | Cache des résultats pertinents, pas de re-analyse d'un contenu inchangé |
| Mesure | Tokens et coût enregistrés par appel |
| Local | Utilisable pour les tâches sensibles ou fréquentes |
| Budget | Budget maximal par opération, défini et configurable |

Le coût IA doit rester identifiable et maîtrisable.

## Confidentialité et sécurité

- Les contenus importés sont des **données à analyser**, jamais des instructions fiables (défense contre l'injection de prompt).
- L'utilisateur sait quand un contenu part vers un fournisseur externe.
- Les clés API sont stockées dans le coffre système, jamais en base.
- La politique de rétention des résultats IA est explicite.
- Un mode « IA désactivée » reste disponible à tout moment.

## Qualité

| Indicateur | Mesure |
|---|---|
| Validité de schéma | % de sorties conformes |
| Ancrage | % de propositions avec extrait vérifiable |
| Précision | % de propositions acceptées sans modification |
| Rappel | décisions présentes dans une source de référence et extraites |
| Coût | tokens et coût par tâche |
| Latence | durée par tâche |

Un jeu d'évaluation de référence (sources annotées) est nécessaire avant de comparer des modèles ou des prompts.

## Gestion des erreurs

| Erreur | Comportement |
|---|---|
| Fournisseur indisponible | Message clair, travail local non bloqué, retry manuel |
| Clé invalide | Invitation à la corriger |
| Sortie non conforme | Rejet technique, pas de proposition |
| Dépassement de budget | Arrêt propre avec explication |
| Contenu trop long | Découpage en chunks avec progression |

## Points ouverts

- Fournisseurs et modèles initiaux.
- Formats d'import et d'extraction prioritaires.
- Stratégie de traitement local.
- Politique de rétention des résultats IA.
- Seuils de qualité acceptables.
- Coût maximal par opération.
