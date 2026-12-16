# 03 — Workflows fondamentaux

- **Statut :** Validé
- **Source :** `monority-memory-setup.md` §6
- **Dernière mise à jour :** 2026-12-15

Conventions : **Acteur** = utilisateur, application, IA. Une étape IA est toujours suivie d'une étape de validation humaine.

---

## WF-01 — Création d'un projet

**Préconditions :** un workspace local existe (créé implicitement au premier lancement).
**Postconditions :** un projet vide mais utilisable existe, avec un objectif et une première synthèse.

| # | Acteur | Étape |
|---|---|---|
| 1 | Utilisateur | Crée un projet (nom obligatoire, objectif recommandé) |
| 2 | Utilisateur | Ajoute une description initiale |
| 3 | Utilisateur | Importe des sources (optionnel) |
| 4 | IA (optionnelle) | Analyse les sources et extrait des candidats |
| 5 | Utilisateur | Valide, modifie ou rejette les propositions |
| 6 | Application | Construit la mémoire initiale et journalise l'événement `ProjectCreated` |

**Règles**
- Le projet est utilisable sans import ni IA (étapes 3–5 facultatives).
- Un projet sans objectif affiche un rappel, mais n'est pas bloqué.
- Chaque source importée est rattachée au projet ou laissée dans l'Inbox.

**Cas limites**
- Import en échec → le projet reste utilisable, l'ImportJob est visible avec l'erreur.
- Import multi-projets → l'utilisateur choisit la destination par élément.

---

## WF-02 — Import d'une conversation

**Préconditions :** un fichier ou texte de conversation est disponible.
**Postconditions :** la source est conservée, les propositions sont dans l'Inbox, les éléments acceptés sont intégrés.

| # | Acteur | Étape |
|---|---|---|
| 1 | Utilisateur | Sélectionne une conversation (fichier ou collage) |
| 2 | Utilisateur | Choisit un projet ou demande une classification |
| 3 | Application | Crée la Source et un ImportJob |
| 4 | Application | Extrait le contenu exploitable (chunks) |
| 5 | IA | Identifie sujets, décisions, connaissances, questions ouvertes, évolutions |
| 6 | IA | Produit des AIProposals avec extraits sources |
| 7 | Utilisateur | Affiche les extraits et les propositions |
| 8 | Utilisateur | Valide individuellement : accepter / modifier / rejeter / différer |
| 9 | Application | Intègre les éléments acceptés, journalise l'événement |

**Règles**
- Une conversation peut concerner plusieurs projets : ne jamais forcer un projet unique.
- La Source originale n'est jamais modifiée.
- Une proposition rejetée reste tracée (statut `Rejected`), elle n'est pas supprimée.
- Sans IA : l'import crée la Source et permet une saisie manuelle des éléments.

**Cas limites**
- Format illisible → ImportJob en erreur, aucune donnée partielle consolidée.
- Doublon détecté (checksum identique) → avertissement, l'utilisateur décide.
- Conversation très longue → traitement par chunks, progression visible, reprise possible.

---

## WF-03 — Enregistrement d'une décision

**Préconditions :** un projet existe.
**Postconditions :** une décision lisible, reliée à ses sources, avec historique.

| # | Acteur | Étape |
|---|---|---|
| 1 | Utilisateur | Crée une décision manuellement ou depuis une proposition |
| 2 | Utilisateur | Définit la question |
| 3 | Utilisateur | Décrit le contexte |
| 4 | Utilisateur | Enregistre le choix |
| 5 | Utilisateur | Ajoute le raisonnement et les alternatives |
| 6 | Utilisateur | Relie les sources justificatives |
| 7 | Utilisateur | Valide la décision (`Validated`) |
| 8 | Application | Met à jour la mémoire et journalise `DecisionValidated` |

**Règles**
- Une décision créée manuellement par l'utilisateur peut être enregistrée en `Proposed` (brouillon à confirmer) ou directement `Validated` si l'utilisateur confirme explicitement son arbitrage à la création.
- Une décision `Proposed` ne peut pas être citée comme un fait établi.
- La validation est un acte humain explicite.
- Remplacer une décision crée une nouvelle décision + relation `supersedes`, l'ancienne passe `Superseded`.
- Une décision validée ne se modifie pas silencieusement : toute modification enregistre une nouvelle révision historisée (`decision_revision`).

**Cas limites**
- Source supprimée logiquement ou purgée → la décision conserve la référence (ou un marqueur « source purgée ») et un avertissement.
- Deux décisions contradictoires (ou deux remplacements concurrents hors ligne) → les deux restent visibles, aucune n'est écrasée automatiquement.

---

## WF-04 — Reprise d'un projet (Resume Project)

**Préconditions :** le projet contient au moins une décision ou une source.
**Postconditions :** une synthèse datée, sourcée et exploitable immédiatement.

Contenu obligatoire de la synthèse :

1. Objectif du projet
2. État actuel
3. Situation récente
4. Dernières évolutions importantes
5. Décisions validées
6. Connaissances importantes
7. Documents de référence
8. Questions ouvertes
9. Points de vigilance
10. Prochaines étapes connues

**Règles**
- Chaque synthèse indique sa date de génération et les informations utilisées.
- Elle distingue **faits établis**, **hypothèses** et **propositions**.
- Elle ne doit pas être un long résumé : elle doit permettre d'agir.
- Elle peut être générée manuellement, assistée par IA, puis éditée par l'utilisateur.
- Une synthèse peut être figée en Snapshot.

**Cas limites**
- Projet sans décision → la synthèse indique explicitement « aucune décision validée ».
- Informations contradictoires → elles sont listées, pas arbitrées automatiquement.
- IA indisponible → la reprise reste possible à partir des données structurées.

---

## WF-05 — Recherche contextualisée

**Préconditions :** un projet contient des données.
**Postconditions :** une réponse ou une liste de résultats, toujours reliée aux sources.

| # | Acteur | Étape |
|---|---|---|
| 1 | Utilisateur | Pose une question ou un terme |
| 2 | Application | Détermine le périmètre (projet / workspace) |
| 3 | Application | Recherche dans les sources (FTS5) et les données structurées |
| 4 | Application | Identifie les relations utiles |
| 5 | IA (optionnelle) | Construit une réponse à partir des résultats |
| 6 | Application | Cite les sources et permet d'ouvrir les extraits |

**Règles**
- Une supposition n'est jamais présentée comme un fait établi.
- Une information structurée vérifiable est privilégiée sur une réponse générée.
- Toute réponse IA est accompagnée de ses sources.

---

## WF-06 — Validation d'une proposition IA

**Postconditions :** la proposition a un statut terminal ou différé, l'utilisateur garde la décision finale.

```
Proposed ──accept──► Accepted ──► (création de l'entité cible)
    │
    ├──edit──────► Accepted (contenu modifié par l'utilisateur)
    ├──reject────► Rejected ──reopen (undo)──► Proposed
    └──defer─────► Deferred ──► (retour dans l'Inbox plus tard)
```

**Règles**
- L'acceptation peut modifier le contenu proposé ; la proposition originale reste immuable.
- L'extrait source justificatif reste attaché à la proposition et est recopié dans la `Provenance` de l'entité créée.
- Le fournisseur et le modèle utilisés sont conservés lorsqu'ils sont disponibles.
- Aucune acceptation n'est automatique, y compris à confiance élevée.
- Un rejet peut être annulé (`Rejected → Proposed`, ex. undo après erreur de clic) ; une acceptation ne s'annule pas silencieusement (l'entité créée suit son propre cycle de vie).

---

## WF-07 — Traitement de l'Inbox

- L'Inbox regroupe : imports récents, notes non classées, propositions IA, éléments à confirmer, destination incertaine.
- Chaque élément a une action attendue : classer, valider, rejeter, différer, supprimer logiquement.
- L'Inbox n'est **pas** un gestionnaire de tâches : pas de priorités, pas d'assignation, pas d'échéances.

---

## WF-08 — Détection d'incohérences (P2)

Lorsqu'une information est importée ou modifiée, le système peut signaler :

- contradictions entre décisions ou connaissances ;
- informations obsolètes ;
- décisions potentiellement remplacées ;
- documents incohérents ;
- connaissances incompatibles.

**Règle absolue :** le système ne modifie **jamais** automatiquement une décision validée. Il présente les éléments, leurs sources et laisse l'arbitrage à l'utilisateur.

---

## Matrice des transitions de statut

| Entité | Transitions autorisées |
|---|---|
| Project | Active ↔ Paused ; Active / Paused → Archived ; Archived → Active (désarchivage explicite) |
| Milestone *(P1 / optionnel)* | Planned → Reached / Missed / Cancelled ; Missed / Cancelled → Planned |
| Decision | *(création)* → Proposed ou Validated (saisie humaine explicite) ; Proposed → Validated / Rejected ; Validated → Superseded / Archived ; Superseded → Archived |
| KnowledgeItem | *(création)* → Proposed ou Confirmed (saisie humaine explicite) ; Proposed → Confirmed / Rejected ; Confirmed → Superseded / Historical / Archived ; Superseded / Historical → Archived |
| OpenQuestion | Open → Answered / Deferred / Dismissed ; Deferred → Open ; Answered / Dismissed → Open (réouverture) |
| DocumentVersion | Draft → Active → Superseded → Archived ; Draft → Archived |
| AIProposal | Proposed → Accepted / Rejected / Deferred ; Deferred → Proposed ; Rejected → Proposed (annulation explicite) |

Toute transition est historisée avec date, acteur et motif éventuel.
