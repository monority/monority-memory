# 02 — Périmètre MVP (P0)

- **Statut :** Validé
- **Source :** `monority-memory-setup.md` §6, §14, §16
- **Dernière mise à jour :** 2026-12-15

## Définition du MVP

Le MVP est la **première version réellement utile** de PROJECT MEMORY : une mémoire de projet locale, exploitable de bout en bout sur le Desktop, sans compte, sans Cloud et sans synchronisation.

Il se livre en **deux paliers alignés avec la [`roadmap.md`](../roadmap.md)** :

- **Phase 1 — Local Core (MVP v0.1, 100 % hors ligne)** : mémoire structurée complète sans IA obligatoire (E1–E6, E7a, E8–E12).
- **Phase 2 — Intelligence & Capture (MVP complet v0.2)** : extraction IA et synthèses assistées avec validation humaine (E7b + aide IA sur E9).

> Le MVP n'est pas une démo IA. Dès la Phase 1, c'est un outil qu'un utilisateur peut utiliser seul pendant des semaines, hors ligne et sans clé API, sans perdre d'information.

| Inclus en Phase 1 (Local Core) | Ajouté en Phase 2 (Intelligence) | Exclu du MVP (P1 / P2) |
|---|---|---|
| Application Desktop (Tauri) | Couche d'abstraction IA (BYOK / local) | Application Web (P1) |
| Stockage local SQLite | Extraction IA vers `AIProposal` (E7b) | Backend et PostgreSQL (P1) |
| Un utilisateur, une machine | Classification et relations proposées | Comptes, appareils, synchronisation (P1) |
| Import textuel (`.md`, `.txt`, `.json`, collage) | Synthèse de reprise assistée par IA | Synchronisation de fichiers binaires (P1) |
| Inbox locale (imports, notes, triage — E7a) | Mesure de qualité, latence et coût IA | Recherche sémantique (P2) |
| Décisions, connaissances, questions ouvertes | — | Détection auto de contradictions (P2) |
| Recherche textuelle locale (FTS5) | — | Collaboration multi-utilisateurs (P2) |
| Synthèse de reprise manuelle & Snapshots | — | Facturation, quotas (Phase 5) |
| Export / ré-import complet (JSON + MD) | — | Jalons avancés (`Milestone` reste optionnel / P1) |

## Utilisateur cible du MVP

Un développeur ou un utilisateur organisé qui gère **un à cinq projets** actifs sur une machine et veut arrêter de perdre le contexte entre deux sessions de travail.

## User stories de référence

| ID | En tant que… | Je veux… | Pour… |
|---|---|---|---|
| US-01 | utilisateur | créer un workspace et un projet avec un objectif | démarrer une mémoire de projet |
| US-02 | utilisateur | importer une conversation ou un document | ne pas ressaisir ce qui existe déjà |
| US-03 | utilisateur | voir les propositions IA avec leurs extraits sources | décider quoi garder |
| US-04 | utilisateur | accepter, modifier, rejeter ou différer une proposition | garder le contrôle |
| US-05 | utilisateur | enregistrer une décision avec son contexte et ses alternatives | pouvoir la comprendre plus tard |
| US-06 | utilisateur | relier une décision à ses sources | vérifier sa justification |
| US-07 | utilisateur | rechercher un terme dans tout le projet | retrouver une information vite |
| US-08 | utilisateur | reprendre un projet via une synthèse datée | repartir sans tout relire |
| US-09 | utilisateur | exporter toutes mes données | ne pas être prisonnier de l'outil |
| US-10 | utilisateur | remplacer une décision sans perdre l'ancienne | conserver l'historique |

## Épics du MVP

### E1 — Workspace & Projets

- Création d'un workspace local (sans compte).
- Création, renommage, archivage et désarchivage de projets.
- Champs projet : nom (obligatoire), description, objectif (recommandé, non bloquant), statut, phase, synthèse.
- Liste et tableau de bord d'un projet.
- *Hors chemin critique MVP (modélisé en base, UI optionnelle / P1)* : jalons légers (`Milestone`).

**Critères d'acceptation**
- [ ] On peut créer un projet sans connexion réseau.
- [ ] Un projet possède toujours un nom ; si l'objectif est vide, un rappel discret s'affiche sans bloquer l'usage.
- [ ] Un projet archivé reste consultable et exportable (lecture seule sauf désarchivage).
- [ ] La base peut contenir plusieurs projets indépendants.

### E2 — Sources & Imports

- Source = origine d'information (texte collé, fichier, conversation importée, URL enregistrée).
- Import d'un fichier **.md**, **.txt**, **.json** et collage de texte.
- Une conversation importée peut alimenter **plusieurs projets**.
- Conservation du contenu original et de la provenance.
- ImportJob : état, erreurs, résultats.

**Critères d'acceptation**
- [ ] Le contenu original importé est conservé intact.
- [ ] Un import peut être rattaché à un projet ou laissé dans l'Inbox.
- [ ] Un import en échec est visible avec un message compréhensible.
- [ ] Les formats non supportés sont refusés proprement.
- [ ] Un même fichier importé deux fois est signalé comme doublon potentiel.

### E3 — Documents & versions

- Document éditorial rattaché à un projet.
- Versions immuables ; une nouvelle version ne détruit pas la précédente.
- Statuts : Draft, Active, Superseded, Archived.

**Critères d'acceptation**
- [ ] Chaque version est datée et attribuée à un auteur/action.
- [ ] La version Active est identifiable sans ambiguïté.
- [ ] Les versions remplacées restent consultables.

### E4 — Décisions

- Champs : question, contexte, choix, raisonnement, alternatives, conséquences, sources justificatives, date, statut, révision.
- Statuts : Proposed, Validated, Superseded, Rejected, Archived.
- Lien « remplace / remplacée par ».

**Critères d'acceptation**
- [ ] Seul l'utilisateur peut valider une décision.
- [ ] Une décision validée reste lisible sans la conversation d'origine.
- [ ] Une décision remplacée conserve son contenu et un lien vers sa remplaçante.

### E5 — Knowledge Items & Questions ouvertes

- **Knowledge Items** — catégories : objectif, contrainte, principe, hypothèse, concept, règle métier, convention, choix technique, point de vigilance, référence.
- **Questions ouvertes (`OpenQuestion`)** — question, contexte, statut (`Open`, `Answered`, `Deferred`, `Dismissed`), lien éventuel vers la `Decision` ou le `KnowledgeItem` qui la résout.
- Provenance (sources + extraits exacts) et statut de validation conservés.

**Critères d'acceptation**
- [ ] Un item `Proposed` est visuellement distinct d'un item `Confirmed`.
- [ ] Un item ou une question ouverte peut être relié à plusieurs sources avec extraits.
- [ ] Un item `Superseded` reste consultable.
- [ ] Une question ouverte peut être créée manuellement, classée et clôturée en pointant vers la décision qui la tranche.

### E6 — Relations, Événements & Historique

- Relations typées entre entités, persistantes.
- Événements significatifs (création, validation, remplacement, import terminé, changement de phase).
- Historique consultable par entité (y compris l'historique des révisions de `Decision` et `KnowledgeItem`).

**Critères d'acceptation**
- [ ] Une relation ne peut pas pointer vers une entité inexistante.
- [ ] Les événements ne sont jamais réécrits (append-only).
- [ ] L'historique d'une décision permet de voir ses révisions successives et ses transitions de statut.

### E7 — Inbox & Propositions IA

Scindé en deux livrables cohérents avec la roadmap :

- **E7a — Inbox locale (Phase 1)** : file de triage pour imports récents, sources non rattachées à un projet, notes brutes et éléments à classer ou convertir manuellement en décisions / connaissances / questions ouvertes.
- **E7b — Propositions IA (Phase 2)** : `AIProposal` (type, contenu structuré, sources, extraits justificatifs vérifiés, fournisseur/modèle si disponibles, date, statut). Actions : accepter, modifier, rejeter, différer. Extraction : décisions, connaissances, questions ouvertes, objectifs/contraintes, relations proposées.

**Critères d'acceptation**
- [ ] *(E7a)* Une source importée sans projet arrive dans l'Inbox du workspace et peut être rattachée à un ou plusieurs projets.
- [ ] *(E7b)* Une proposition IA n'est jamais affichée comme un fait confirmé.
- [ ] *(E7b)* Chaque proposition affiche au moins un extrait source vérifié.
- [ ] *(E7b)* Le rejet d'une proposition est conservé (pas de suppression silencieuse), avec possibilité d'annulation (undo / réouverture explicite).
- [ ] *(E7a + E7b)* L'application reste pleinement utilisable sans IA ou si le fournisseur IA est en panne.

### E8 — Recherche textuelle

- Index FTS5 local sur sources, documents, décisions, connaissances.
- Recherche par projet et globale au workspace.
- Extraits de résultat avec mise en évidence.

**Critères d'acceptation**
- [ ] Une recherche retrouve un terme présent dans une source importée.
- [ ] Les résultats renvoient vers l'objet et l'extrait source.
- [ ] La recherche fonctionne hors ligne.
- [ ] La recherche ne privilégie pas une réponse IA si une donnée structurée existe.

### E9 — Reprise de projet (Resume)

- Page de reprise : objectif, état, situation récente, évolutions, décisions validées, connaissances importantes, documents de référence, questions ouvertes, points de vigilance, prochaines étapes.
- Génération manuelle et/ou assistée par IA.
- Date de génération et sources utilisées indiquées.
- Distinction faits / hypothèses / propositions.

**Critères d'acceptation**
- [ ] La synthèse indique sa date et les informations utilisées.
- [ ] Les faits établis, hypothèses et propositions sont visuellement distingués.
- [ ] Une synthèse peut être enregistrée comme Snapshot.
- [ ] L'utilisateur peut ouvrir chaque source citée.

### E10 — Snapshots

- État synthétique daté d'un projet.
- Usage : reprise, comparaison, détection d'évolutions.

**Critères d'acceptation**
- [ ] Un snapshot ne remplace jamais les données métier.
- [ ] Un snapshot est daté et immuable.

### E11 — Export & ré-import

- Export **JSON** complet (workspace, projets, entités, relations, historique, provenance).
- Export **Markdown** lisible par projet.
- Ré-import du JSON d'export sans perte de structure.

**Critères d'acceptation**
- [ ] L'export JSON est documenté par un schéma versionné.
- [ ] Un export puis ré-import restitue les entités, relations et statuts.
- [ ] Aucune donnée utilisateur n'est conservée uniquement dans un format propriétaire opaque.

### E12 — Paramètres & stockage local

- Emplacement de la base, sauvegarde manuelle, restauration, purge définitive d'une source sensible.
- *(Phase 2)* Clé de fournisseur IA (mode BYOK) stockée dans le coffre système et activation/désactivation de l'IA.
- Préférences : langue, apparence.

**Critères d'acceptation**
- [ ] Les secrets ne sont jamais stockés en clair dans la base ni exportés.
- [ ] Une sauvegarde peut être restaurée sur une machine vierge.
- [ ] L'application redémarre sans perte après un arrêt brutal.

## Définition de « MVP terminé »

### Palier 1 — Local Core (Phase 1, 100 % hors ligne, sans IA)

Atteint lorsqu'un utilisateur peut, **hors ligne et sans compte** :

1. créer un projet ;
2. importer au moins trois sources de formats différents (`.md`, `.txt`, `.json` ou collage), y compris une source rattachée à plusieurs projets ;
3. enregistrer et valider manuellement des décisions, connaissances et questions ouvertes reliées à leurs extraits sources ;
4. rechercher une information (FTS5) et ouvrir son extrait source ;
5. consulter et enregistrer une reprise de projet exploitable (Snapshot) ;
6. remplacer une décision sans perdre l'ancienne ni son historique de révisions ;
7. exporter (JSON + Markdown) puis ré-importer l'intégralité de ses données sans perte de structure ni de provenance ;
8. sauvegarder et restaurer sa base sur un environnement vierge.

Tous les critères E1–E6, E7a, E8–E12 (hors IA) doivent être satisfaits sur un jeu de données représentatif (≥ 1 projet, ≥ 50 sources, ≥ 200 entités dérivées).

### Palier 2 — Intelligence & Capture (Phase 2)

Atteint lorsque, en plus du Palier 1 :

1. une source importée produit des `AIProposal` conformes au schéma avec extraits vérifiés ;
2. chaque proposition peut être acceptée, modifiée, rejetée ou différée (sans aucune validation automatique) ;
3. la synthèse de reprise assistée distingue visuellement faits, hypothèses et propositions et cite ses sources ;
4. la qualité (ancrage, schéma, précision) et les coûts sont mesurés sur un jeu annoté.

## Ce qui n'entre pas dans le MVP

- Synchronisation, comptes, backend, Web : **P1**.
- Recherche sémantique, détection de contradictions, relations avancées, intégrations, collaboration : **P2**.
- Gestion de tâches complète, messagerie, automatisations complexes, collaboration d'entreprise : **hors périmètre**, réévaluation uniquement sur justification produit.

## Risques spécifiques au MVP

| Risque | Réponse |
|---|---|
| L'extraction IA produit du bruit | Validation humaine obligatoire + extraits sources + seuil de qualité mesuré |
| Le MVP devient une démo IA | La mémoire manuelle et la recherche fonctionnent sans IA |
| Le modèle de domaine ralentit le développement | Périmètre E1–E12 figé, agrégats maîtrisés |
| L'import est trop limité | Formats texte prioritaires, architecture d'import extensible |
