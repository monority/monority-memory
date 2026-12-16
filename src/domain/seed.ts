import { chunkSourceContent, hashText } from './invariants';
import type { MemoryDatabase } from './types';

export function createSeedDatabase(): MemoryDatabase {
  const t0 = '2026-12-08T09:15:00.000Z';
  const t1 = '2026-12-10T14:30:00.000Z';
  const t2 = '2026-12-12T17:45:00.000Z';
  const t3 = '2026-12-14T11:20:00.000Z';

  const wsId = '01940000-0000-7000-8000-000000000001';
  const pDev = '01940000-0000-7000-8000-000000000101';
  const pHome = '01940000-0000-7000-8000-000000000102';

  const sDevId = '01940000-0000-7000-8000-000000000201';
  const sHomeId = '01940000-0000-7000-8000-000000000202';
  const sInboxId = '01940000-0000-7000-8000-000000000203';

  const sDevText = [
    'Compte-rendu atelier architecture — 10 déc. 2026',
    '',
    "Après comparaison sur 50 000 transactions locales, nous abandonnons l'architecture microservices pour la v1 : nous retenons un monolithe modulaire avec SQLite en local et PostgreSQL côté Cloud.",
    '',
    'Contrainte sécurité : aucune clé API ne doit jamais être stockée dans SQLite ni exposée au contexte WebView. Les appels fournisseurs passent exclusivement par le processus natif.',
    '',
    "Question encore ouverte : faut-il activer SQLCipher par défaut dès la sortie publique ou s'appuyer d'abord sur le chiffrement disque OS ?",
  ].join('\n');

  const sHomeText = [
    'Notes rendez-vous charpentier & mairie — 12 déc. 2026',
    '',
    "Suite au devis reçu (14 500 €), nous retenons l'isolation des combles en fibre de bois plutôt que la laine de roche pour le confort thermique d'été.",
    '',
    'Le budget plafond global du chantier est fixé à 45 000 € TTC, imprévus compris.',
    '',
    'Reste à confirmer auprès de la mairie si une déclaration préalable de travaux est nécessaire pour les deux fenêtres de toit côté jardin.',
  ].join('\n');

  const sInboxText = [
    'Notes brutes — réunion transversale (à classer)',
    '',
    "Penser à vérifier les délais d'assurance dommage-ouvrage avant signature du devis charpente.",
    '',
    "Côté produit logiciel : vérifier la latence de recherche FTS5 sur un jeu de 500 sources avant de figer la pagination d'export.",
  ].join('\n');

  const sDevChunks = chunkSourceContent(sDevId, sDevText);
  const sHomeChunks = chunkSourceContent(sHomeId, sHomeText);
  const sInboxChunks = chunkSourceContent(sInboxId, sInboxText);

  const dOldId = '01940000-0000-7000-8000-000000000301';
  const dNewId = '01940000-0000-7000-8000-000000000302';
  const dPropId = '01940000-0000-7000-8000-000000000303';
  const dHomeId = '01940000-0000-7000-8000-000000000304';

  const kDev1 = '01940000-0000-7000-8000-000000000401';
  const kDev2 = '01940000-0000-7000-8000-000000000402';
  const kDev3 = '01940000-0000-7000-8000-000000000403';
  const kHome1 = '01940000-0000-7000-8000-000000000404';

  const qDev1 = '01940000-0000-7000-8000-000000000501';
  const qHome1 = '01940000-0000-7000-8000-000000000502';

  const docDevId = '01940000-0000-7000-8000-000000000601';
  const docDevV1 = '01940000-0000-7000-8000-000000000611';
  const docDevV2 = '01940000-0000-7000-8000-000000000612';

  const meta = (ts: string, rev = 1) => ({
    created_at: ts,
    updated_at: ts,
    deleted_at: null,
    entity_revision: rev,
    aggregate_revision: rev,
    origin_device_id: null,
  });

  const devQuote =
    "nous abandonnons l'architecture microservices pour la v1 : nous retenons un monolithe modulaire avec SQLite en local et PostgreSQL côté Cloud.";
  const devChunk = sDevChunks[1];
  const devQuoteStart = devChunk.content.indexOf(devQuote);

  const secQuote =
    'aucune clé API ne doit jamais être stockée dans SQLite ni exposée au contexte WebView.';
  const secChunk = sDevChunks[2];
  const secQuoteStart = secChunk.content.indexOf(secQuote);

  const homeQuote =
    "nous retenons l'isolation des combles en fibre de bois plutôt que la laine de roche pour le confort thermique d'été.";
  const homeChunk = sHomeChunks[1];
  const homeQuoteStart = homeChunk.content.indexOf(homeQuote);

  return {
    workspace: {
      id: wsId,
      name: 'Mon espace local',
      settings_json: { theme: 'light', language: 'fr', ai_enabled: true },
      ...meta(t0),
    },
    projects: [
      {
        id: pDev,
        workspace_id: wsId,
        name: 'Monority — Socle Local Core',
        description:
          'Conception et livraison du moteur hors ligne de mémoire de projet : modèle structuré, traçabilité par extraits, recherche locale et portabilité.',
        objective:
          'Livrer une version locale utilisable pendant plusieurs mois sans perte de contexte ni dépendance Cloud.',
        status: 'Active',
        phase: 'Phase 1 · Local Core',
        summary:
          'Architecture validée en monolithe modulaire. Les invariants de synchronisation sont prouvés sur 20 scénarios ; focus actuel sur l’ergonomie de reprise et la provenance.',
        ...meta(t0, 2),
        updated_at: t3,
      },
      {
        id: pHome,
        workspace_id: wsId,
        name: 'Rénovation Maison — Combles',
        description:
          'Suivi des devis, choix de matériaux, démarches mairie et contraintes budgétaires pour l’aménagement des combles.',
        objective:
          'Isoler et aménager 42 m² sous combles avant l’été tout en respectant le plafond de 45 000 € TTC.',
        status: 'Active',
        phase: 'Devis & autorisations',
        summary:
          'Isolation en fibre de bois arbitrée. Attente de la confirmation mairie pour les fenêtres de toit avant signature finale.',
        ...meta(t1),
        updated_at: t2,
      },
    ],
    milestones: [],
    sources: [
      {
        id: sDevId,
        workspace_id: wsId,
        kind: 'conversation',
        title: 'Atelier architecture — 10 déc. 2026',
        origin_ref: 'notes-atelier-archi.md',
        content_hash: hashText(sDevText),
        original_content: sDevText,
        mime_type: 'text/markdown',
        byte_size: new TextEncoder().encode(sDevText).length,
        captured_at: t1,
        ...meta(t1),
      },
      {
        id: sHomeId,
        workspace_id: wsId,
        kind: 'note',
        title: 'Rendez-vous charpentier & mairie',
        origin_ref: 'compte-rendu-charpentier.txt',
        content_hash: hashText(sHomeText),
        original_content: sHomeText,
        mime_type: 'text/plain',
        byte_size: new TextEncoder().encode(sHomeText).length,
        captured_at: t2,
        ...meta(t2),
      },
      {
        id: sInboxId,
        workspace_id: wsId,
        kind: 'text',
        title: 'Notes brutes — réunion transversale (non classée)',
        origin_ref: null,
        content_hash: hashText(sInboxText),
        original_content: sInboxText,
        mime_type: 'text/plain',
        byte_size: new TextEncoder().encode(sInboxText).length,
        captured_at: t3,
        ...meta(t3),
      },
    ],
    project_sources: [
      {
        id: '01940000-0000-7000-8000-000000000251',
        workspace_id: wsId,
        project_id: pDev,
        source_id: sDevId,
        linked_at: t1,
        ...meta(t1),
      },
      {
        id: '01940000-0000-7000-8000-000000000252',
        workspace_id: wsId,
        project_id: pHome,
        source_id: sHomeId,
        linked_at: t2,
        ...meta(t2),
      },
    ],
    source_chunks: [...sDevChunks, ...sHomeChunks, ...sInboxChunks],
    documents: [
      {
        id: docDevId,
        project_id: pDev,
        title: 'Note de cadrage — Local Core',
        current_version_id: docDevV2,
        ...meta(t0, 2),
        updated_at: t2,
      },
    ],
    document_versions: [
      {
        id: docDevV2,
        document_id: docDevId,
        version_number: 2,
        content: [
          '# Note de cadrage — Local Core (v2)',
          '',
          '## Objectif',
          'Permettre à un utilisateur de capitaliser décisions, sources et connaissances hors ligne sans compte.',
          '',
          '## Règles de conception',
          '- Aucune perte silencieuse : toute décision validée conserve son historique de révisions.',
          '- Provenance explicite : chaque fait important pointe vers son extrait exact.',
          '- Portabilité totale : export JSON complet et Markdown lisible à tout moment.',
        ].join('\n'),
        content_hash: hashText('doc-v2'),
        status: 'Active',
        created_by: 'user:local',
        ...meta(t2),
      },
      {
        id: docDevV1,
        document_id: docDevId,
        version_number: 1,
        content: [
          '# Note de cadrage — Local Core (v1)',
          '',
          'Première ébauche du socle local avec stockage SQLite et recherche FTS5.',
        ].join('\n'),
        content_hash: hashText('doc-v1'),
        status: 'Superseded',
        created_by: 'user:local',
        ...meta(t0, 2),
        updated_at: t2,
      },
    ],
    decisions: [
      {
        id: dNewId,
        project_id: pDev,
        question: 'Quelle architecture retenir pour le socle serveur et le stockage ?',
        context:
          'Besoin de fonctionnement 100 % hors ligne sur Desktop tout en préparant une synchronisation Cloud fiable.',
        choice: 'Monolithe modulaire + SQLite local et PostgreSQL distant',
        reasoning:
          'Réduit drastiquement la complexité opérationnelle par rapport aux microservices tout en gardant des frontières métier nettes.',
        alternatives: ['Microservices dès la v1', 'Application 100 % Cloud sans base locale'],
        consequences: [
          'Un seul service backend à déployer et monitorer',
          'Protocole de synchronisation applicatif propriétaire requis en Phase 3',
        ],
        status: 'Validated',
        validated_at: t1,
        validated_by: 'user:local',
        ...meta(t1),
      },
      {
        id: dOldId,
        project_id: pDev,
        question: 'Quelle architecture retenir pour le socle serveur et le stockage ?',
        context: 'Exploration initiale avant benchmarks locaux.',
        choice: 'Architecture microservices distribuée dès la v1',
        reasoning: 'Écartée après atelier : surcoût de latence, de déploiement et de cohérence transactionnelle.',
        alternatives: ['Monolithe modulaire'],
        consequences: ['Remplacée par le monolithe modulaire'],
        status: 'Superseded',
        validated_at: t0,
        validated_by: 'user:local',
        ...meta(t0, 2),
        updated_at: t1,
      },
      {
        id: dPropId,
        project_id: pDev,
        question: 'Quel éditeur choisir pour les documents Markdown ?',
        context: 'Doit rester rapide sur de longs documents et garantir un diff propre entre versions.',
        choice: 'CodeMirror 6 avec barre d’outils légère et aperçu sanitisé',
        reasoning: 'Virtualisation native et 100 % Markdown portable, sans lourdeur ProseMirror.',
        alternatives: ['TipTap (éditeur riche)', 'Textarea simple'],
        consequences: ['Bundle léger et diff ligne à ligne natif'],
        status: 'Proposed',
        validated_at: null,
        validated_by: null,
        ...meta(t3),
      },
      {
        id: dHomeId,
        project_id: pHome,
        question: "Quel matériau retenir pour l'isolation des combles ?",
        context: 'Chambres situées sous toiture exposée plein sud.',
        choice: 'Fibre de bois haute densité (devis charpentier 14 500 €)',
        reasoning: 'Déphasage thermique nettement supérieur en été par rapport à la laine de roche.',
        alternatives: ['Laine de roche soufflée', 'Ouate de cellulose'],
        consequences: ['Surcoût de 1 800 € absorbé dans le budget plafond de 45 000 €'],
        status: 'Validated',
        validated_at: t2,
        validated_by: 'user:local',
        ...meta(t2),
      },
    ],
    decision_revisions: [
      {
        id: '01940000-0000-7000-8000-000000000351',
        decision_id: dNewId,
        revision_number: 1,
        snapshot_json: {
          question: 'Quelle architecture retenir pour le socle serveur et le stockage ?',
          context:
            'Besoin de fonctionnement 100 % hors ligne sur Desktop tout en préparant une synchronisation Cloud fiable.',
          choice: 'Monolithe modulaire + SQLite local et PostgreSQL distant',
          reasoning:
            'Réduit drastiquement la complexité opérationnelle par rapport aux microservices tout en gardant des frontières métier nettes.',
          alternatives: ['Microservices dès la v1', 'Application 100 % Cloud sans base locale'],
          consequences: [
            'Un seul service backend à déployer et monitorer',
            'Protocole de synchronisation applicatif propriétaire requis en Phase 3',
          ],
          status: 'Validated',
        },
        change_reason: 'Validation suite à atelier architecture (remplace microservices v1)',
        changed_by: 'user:local',
        created_at: t1,
        origin_device_id: null,
      },
      {
        id: '01940000-0000-7000-8000-000000000352',
        decision_id: dOldId,
        revision_number: 2,
        snapshot_json: {
          question: 'Quelle architecture retenir pour le socle serveur et le stockage ?',
          context: 'Exploration initiale avant benchmarks locaux.',
          choice: 'Architecture microservices distribuée dès la v1',
          reasoning: 'Écartée après atelier : surcoût de latence, de déploiement et de cohérence transactionnelle.',
          alternatives: ['Monolithe modulaire'],
          consequences: ['Remplacée par le monolithe modulaire'],
          status: 'Superseded',
        },
        change_reason: 'Remplacée par le choix Monolithe modulaire',
        changed_by: 'user:local',
        created_at: t1,
        origin_device_id: null,
      },
    ],
    knowledge_items: [
      {
        id: kDev1,
        project_id: pDev,
        category: 'constraint',
        title: 'Isolation stricte des clés API hors SQLite et WebView',
        body: 'Aucune clé API ni jeton ne doit être stocké dans la base locale ni exposé à JavaScript ; les secrets vivent dans le coffre système OS.',
        status: 'Confirmed',
        ...meta(t1),
      },
      {
        id: kDev2,
        project_id: pDev,
        category: 'hypothesis',
        title: 'Volume hebdomadaire moyen inférieur à 200 opérations',
        body: 'Hypothèse de dimensionnement pour la synchronisation : la majorité des utilisateurs solo génèrent moins de 200 mutations par semaine.',
        status: 'Confirmed',
        ...meta(t2),
      },
      {
        id: kDev3,
        project_id: pDev,
        category: 'risk',
        title: 'Concurrence des séquences de pull PostgreSQL',
        body: 'Ne jamais utiliser BIGSERIAL brut pour le curseur de pull : utiliser un compteur verrouillé par workspace pour éviter tout trou de séquence.',
        status: 'Confirmed',
        ...meta(t3),
      },
      {
        id: kHome1,
        project_id: pHome,
        category: 'constraint',
        title: 'Budget plafond chantier combles : 45 000 € TTC',
        body: 'Le montant inclut charpente, isolation fibre de bois, plâtrerie, fenêtres de toit et marge d’imprévus.',
        status: 'Confirmed',
        ...meta(t2),
      },
    ],
    knowledge_item_revisions: [
      {
        id: '01940000-0000-7000-8000-000000000451',
        knowledge_item_id: kDev1,
        revision_number: 1,
        snapshot_json: {
          category: 'constraint',
          title: 'Isolation stricte des clés API hors SQLite et WebView',
          body: 'Aucune clé API ni jeton ne doit être stocké dans la base locale ni exposé à JavaScript ; les secrets vivent dans le coffre système OS.',
          status: 'Confirmed',
        },
        change_reason: 'Confirmation initiale',
        changed_by: 'user:local',
        created_at: t1,
        origin_device_id: null,
      },
    ],
    open_questions: [
      {
        id: qDev1,
        project_id: pDev,
        question: 'Activer SQLCipher par défaut dès la release publique ou chiffrement disque OS ?',
        context: 'À trancher après mesure du build multiplateforme Tauri et latence FTS5.',
        status: 'Open',
        resolved_by_entity_type: null,
        resolved_by_entity_id: null,
        ...meta(t1),
      },
      {
        id: qHome1,
        project_id: pHome,
        question: 'La mairie exige-t-elle une déclaration préalable pour les deux fenêtres de toit ?',
        context: 'Point bloquant avant la date de démarrage des travaux avec le charpentier.',
        status: 'Open',
        resolved_by_entity_type: null,
        resolved_by_entity_id: null,
        ...meta(t2),
      },
    ],
    provenances: [
      {
        id: '01940000-0000-7000-8000-000000000701',
        workspace_id: wsId,
        target_type: 'decision',
        target_id: dNewId,
        source_id: sDevId,
        source_chunk_id: devChunk.id,
        quote: devQuote,
        char_start: devQuoteStart,
        char_end: devQuoteStart + devQuote.length,
        captured_at: t1,
        extraction_method: 'manual',
        provider: null,
        model: null,
        proposal_id: null,
        source_purged: false,
        ...meta(t1),
      },
      {
        id: '01940000-0000-7000-8000-000000000702',
        workspace_id: wsId,
        target_type: 'knowledge_item',
        target_id: kDev1,
        source_id: sDevId,
        source_chunk_id: secChunk.id,
        quote: secQuote,
        char_start: secQuoteStart,
        char_end: secQuoteStart + secQuote.length,
        captured_at: t1,
        extraction_method: 'manual',
        provider: null,
        model: null,
        proposal_id: null,
        source_purged: false,
        ...meta(t1),
      },
      {
        id: '01940000-0000-7000-8000-000000000703',
        workspace_id: wsId,
        target_type: 'decision',
        target_id: dHomeId,
        source_id: sHomeId,
        source_chunk_id: homeChunk.id,
        quote: homeQuote,
        char_start: homeQuoteStart,
        char_end: homeQuoteStart + homeQuote.length,
        captured_at: t2,
        extraction_method: 'manual',
        provider: null,
        model: null,
        proposal_id: null,
        source_purged: false,
        ...meta(t2),
      },
    ],
    relations: [
      {
        id: '01940000-0000-7000-8000-000000000801',
        workspace_id: wsId,
        from_type: 'decision',
        from_id: dNewId,
        to_type: 'decision',
        to_id: dOldId,
        type: 'supersedes',
        ...meta(t1),
      },
    ],
    events: [
      {
        id: '01940000-0000-7000-8000-000000000904',
        workspace_id: wsId,
        project_id: pDev,
        type: 'DocumentVersionPublished',
        entity_type: 'document',
        entity_id: docDevId,
        payload_json: { schema_version: 1, title: 'Note de cadrage — Local Core', version_number: 2 },
        occurred_at: t2,
        origin_device_id: null,
      },
      {
        id: '01940000-0000-7000-8000-000000000903',
        workspace_id: wsId,
        project_id: pHome,
        type: 'DecisionValidated',
        entity_type: 'decision',
        entity_id: dHomeId,
        payload_json: { schema_version: 1, question: "Quel matériau retenir pour l'isolation des combles ?" },
        occurred_at: t2,
        origin_device_id: null,
      },
      {
        id: '01940000-0000-7000-8000-000000000902',
        workspace_id: wsId,
        project_id: pDev,
        type: 'DecisionSuperseded',
        entity_type: 'decision',
        entity_id: dNewId,
        payload_json: {
          schema_version: 1,
          old_choice: 'Architecture microservices distribuée dès la v1',
          new_choice: 'Monolithe modulaire + SQLite local et PostgreSQL distant',
        },
        occurred_at: t1,
        origin_device_id: null,
      },
      {
        id: '01940000-0000-7000-8000-000000000901',
        workspace_id: wsId,
        project_id: pDev,
        type: 'ProjectCreated',
        entity_type: 'project',
        entity_id: pDev,
        payload_json: { schema_version: 1, name: 'Monority — Socle Local Core' },
        occurred_at: t0,
        origin_device_id: null,
      },
    ],
    snapshots: [],
    import_jobs: [
      {
        id: '01940000-0000-7000-8000-000000000951',
        workspace_id: wsId,
        project_id: pDev,
        source_id: sDevId,
        kind: 'conversation',
        file_name: 'notes-atelier-archi.md',
        status: 'Completed',
        attempt: 1,
        error_json: null,
        result_json: { chunk_count: sDevChunks.length },
        started_at: t1,
        finished_at: t1,
        ...meta(t1),
      },
    ],
    ai_proposals: [],
    ai_proposal_source_refs: [],
  };
}
