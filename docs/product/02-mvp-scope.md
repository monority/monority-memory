# 02 — Périmètre MVP (P0)

- **Statut :** Draft
- **Source :** `monority-memory-setup.md` §6, §14, §16
- **Dernière mise à jour :** 2026-12-11

## Définition du MVP

Le MVP est la **première version réellement utile** de PROJECT MEMORY : une mémoire de projet locale, exploitable de bout en bout sur le Desktop, sans compte, sans Cloud et sans synchronisation.

> Le MVP n'est pas une démo IA. C'est un outil qu'un utilisateur peut utiliser seul pendant des semaines sans perdre d'information.

| Inclus dans le MVP | Exclu du MVP |
|---|---|
| Application Desktop (Tauri) | Application Web |
| Stockage local SQLite | Backend et PostgreSQL |
| Un utilisateur, une machine | Comptes, appareils, synchronisation |
| Import de sources textuelles | Synchronisation de fichiers binaires |
| Extraction IA avec validation humaine | Recherche sémantique |
| Recherche textuelle locale (FTS5) | Détection automatique de contradictions |
| Synthèse de reprise | Collaboration multi-utilisateurs |
| Export complet des données | Facturation, quotas |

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
- Création, renommage, archivage de projets.
- Champs projet : nom, description, objectif, statut, phase, synthèse.
- Liste et tableau de bord d'un projet.

**Critères d'acceptation**
- [ ] On peut créer un projet sans connexion réseau.
- [ ] Un projet possède toujours un nom et un objectif.
- [ ] Un projet archivé reste consultable et exportable.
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

### E5 — Knowledge Items

- Catégories : objectif, contrainte, principe, hypothèse, concept, règle métier, convention, choix technique, point de vigilance, référence.
- Sources et statut de validation conservés.

**Critères d'acceptation**
- [ ] Un item `Proposed` est visuellement distinct d'un item `Confirmed`.
- [ ] Un item peut être relié à plusieurs sources.
- [ ] Un item `Superseded` reste consultable.

### E6 — Relations, Événements & Historique

- Relations typées entre entités, persistantes.
- Événements significatifs (création, validation, remplacement, import terminé, changement de phase).
- Historique consultable par entité.

**Critères d'acceptation**
- [ ] Une relation ne peut pas pointer vers une entité inexistante.
- [ ] Les événements ne sont jamais réécrits (append-only).
- [ ] L'historique d'une décision permet de voir ses transitions de statut.

### E7 — Inbox & Propositions IA

- Inbox : éléments à examiner, propositions, notes non classées.
- AIProposal : type, contenu, sources, extraits justificatifs, fournisseur/modèle si disponibles, date, statut.
- Actions : accepter, modifier, rejeter, différer.
- Extraction : décisions, connaissances, questions ouvertes, objectifs/contraintes, relations proposées.

**Critères d'acceptation**
- [ ] Une proposition IA n'est jamais affichée comme un fait confirmé.
- [ ] Chaque proposition affiche au moins un extrait source.
- [ ] Le rejet d'une proposition est conservé (pas de suppression silencieuse).
- [ ] L'application reste pleinement utilisable si l'IA est désactivée.
- [ ] Une panne de fournisseur IA n'interrompt pas le travail en cours.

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

- Emplacement de la base, sauvegarde manuelle, restauration.
- Clé de fournisseur IA stockée de façon sécurisée (coffre système).
- Activation/désactivation de l'IA.
- Préférences : langue, apparence.

**Critères d'acceptation**
- [ ] Les secrets ne sont jamais stockés en clair dans la base.
- [ ] Une sauvegarde peut être restaurée sur une machine vierge.
- [ ] L'application redémarre sans perte après un arrêt brutal.

## Définition de « MVP terminé »

Le MVP est atteignable lorsqu'un utilisateur peut, **hors ligne** :

1. créer un projet ;
2. importer au moins trois sources de formats différents ;
3. obtenir et valider des propositions de décisions et de connaissances ;
4. rechercher une information et ouvrir sa source ;
5. générer une reprise de projet exploitable ;
6. remplacer une décision sans perdre l'ancienne ;
7. exporter puis ré-importer l'intégralité de ses données ;
8. sauvegarder et restaurer sa base.

Et que tous les critères des épics E1–E12 sont satisfaits sur un jeu de données représentatif (≥ 1 projet, ≥ 50 sources, ≥ 200 entités dérivées).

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
