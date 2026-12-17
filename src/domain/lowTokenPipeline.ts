import type { Decision, MemoryDatabase, OpenQuestion, Project } from './types';

export interface ParsedMarkdownDecision {
  fingerprint: string;
  question: string;
  choice: string;
  context: string;
  reasoning: string;
  alternatives: string[];
  consequences: string[];
  suggested_status: 'Proposed' | 'Validated';
  source_file: string;
  anchor_quote: string;
  format: 'adr' | 'block' | 'callout';
}

export interface ParsedMarkdownQuestion {
  fingerprint: string;
  question: string;
  context: string;
  source_file: string;
  anchor_quote: string;
}

export interface MarkdownParseResult {
  decisions: ParsedMarkdownDecision[];
  open_questions: ParsedMarkdownQuestion[];
  scanned_files: number;
  tokens_used: 0;
}

export interface CompactBriefResult {
  project_id: string;
  project_name: string;
  brief_markdown: string;
  brief_tokens: number;
  raw_corpus_tokens: number;
  tokens_saved: number;
  reduction_percent: number;
  included_counts: {
    decisions: number;
    knowledge: number;
    open_questions: number;
  };
}

/**
 * Deterministic token estimator (~4 chars/token for mixed FR/EN technical prose).
 */
export function estimateTokens(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return Math.max(1, Math.ceil(trimmed.length / 4));
}

/**
 * Lightweight deterministic fingerprint (FNV-1a 64-bit hex) to guarantee idempotent
 * re-scans of Markdown docs with zero external dependencies and zero LLM calls.
 */
export function computeStableFingerprint(input: string): string {
  const normalized = input.toLowerCase().replace(/\s+/g, ' ').trim();
  let h1 = 0xdeadbeef ^ normalized.length;
  let h2 = 0x41c6ce57 ^ normalized.length;
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

function cleanLine(raw: string): string {
  return raw.replace(/^\s*[-*•>\d.)]+\s*/, '').trim();
}

function extractBullets(sectionText: string): string[] {
  return sectionText
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^[-*•]\s+/.test(l))
    .map((l) => l.replace(/^[-*•]\s+/, '').trim())
    .filter(Boolean);
}

function parseKeyValueBlock(body: string): Record<string, string> {
  const result: Record<string, string> = {};
  let currentKey = '';
  for (const rawLine of body.split('\n')) {
    const match = rawLine.match(/^\s*([a-zA-ZÀ-ÿ_\s-]+?)\s*:\s*(.*)$/);
    if (match) {
      const key = match[1]
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z_]+/g, '_')
        .replace(/^_|_$/g, '');
      const val = match[2].trim();
      currentKey = key;
      result[key] = val;
    } else if (currentKey && rawLine.trim()) {
      result[currentKey] = result[currentKey]
        ? `${result[currentKey]}\n${rawLine.trim()}`
        : rawLine.trim();
    }
  }
  return result;
}

function normalizeStatus(raw?: string): 'Proposed' | 'Validated' {
  if (!raw) return 'Proposed';
  const norm = raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (
    norm.includes('valid') ||
    norm.includes('accept') ||
    norm.includes('approved') ||
    norm.includes('acte') ||
    norm.includes('decided')
  ) {
    return 'Validated';
  }
  return 'Proposed';
}

/**
 * Zero-token deterministic parser for Markdown docs.
 * Supports:
 *  1) Explicit fenced blocks: <!-- monority:decision --> ... <!-- /monority:decision -->
 *     or :::decision ... :::
 *  2) Standard ADR documents (# ADR-001: Title + ## Contexte / ## Décision / ## Raisonnement)
 *  3) Inline callout lines: > **Décision** : ...  or  **Décision :** ...
 *  4) Open questions: - [?] ...  or  > **Question ouverte** : ...
 */
export function parseMarkdownDocument(
  markdown: string,
  sourceFile = 'notes.md',
): Omit<MarkdownParseResult, 'scanned_files'> {
  const decisions: ParsedMarkdownDecision[] = [];
  const open_questions: ParsedMarkdownQuestion[] = [];
  const seenDecisionFp = new Set<string>();
  const seenQuestionFp = new Set<string>();

  const pushDecision = (d: Omit<ParsedMarkdownDecision, 'fingerprint'>) => {
    const question = d.question.trim();
    const choice = d.choice.trim();
    if (!question || !choice) return;
    const fingerprint = computeStableFingerprint(`decision|${question}|${choice}`);
    if (seenDecisionFp.has(fingerprint)) return;
    seenDecisionFp.add(fingerprint);
    decisions.push({ ...d, question, choice, fingerprint });
  };

  const pushQuestion = (q: Omit<ParsedMarkdownQuestion, 'fingerprint'>) => {
    const question = q.question.trim();
    if (!question) return;
    const fingerprint = computeStableFingerprint(`question|${question}`);
    if (seenQuestionFp.has(fingerprint)) return;
    seenQuestionFp.add(fingerprint);
    open_questions.push({ ...q, question, fingerprint });
  };

  const text = markdown.replace(/\r\n/g, '\n');

  // 1. Explicit HTML comment or directive blocks (<!-- monority:decision --> ... <!-- /monority:decision --> or :::decision ... :::)
  const blockPatterns = [
    /<!--\s*monority:decision\s*-->([\s\S]*?)<!--\s*\/monority:decision\s*-->/gi,
    /:::decision\s*\n([\s\S]*?)\n:::/gi,
  ];
  for (const regex of blockPatterns) {
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const rawBlock = match[1].trim();
      const kv = parseKeyValueBlock(rawBlock);
      const question = kv.question || kv.titre || kv.title || kv.sujet || '';
      const choice = kv.choix || kv.choice || kv.decision || '';
      const reasoning = kv.raisonnement || kv.reasoning || kv.pourquoi || kv.rationale || '';
      const context = kv.contexte || kv.context || '';
      const altRaw = kv.alternatives || kv.alternative || '';
      const consRaw = kv.consequences || kv.consequence || kv.impacts || '';
      const statusRaw = kv.statut || kv.status || '';
      pushDecision({
        question,
        choice,
        context,
        reasoning,
        alternatives: altRaw
          ? altRaw
              .split(/[;\n]/)
              .map(cleanLine)
              .filter(Boolean)
          : [],
        consequences: consRaw
          ? consRaw
              .split(/[;\n]/)
              .map(cleanLine)
              .filter(Boolean)
          : [],
        suggested_status: normalizeStatus(statusRaw),
        source_file: sourceFile,
        anchor_quote: rawBlock.slice(0, 220),
        format: 'block',
      });
    }
  }

  // 2. ADR-style Markdown document (# ADR-... or headings with ## Décision / ## Decision)
  const adrHeadingMatch = text.match(/^#\s+(.+)$/m);
  const sections = new Map<string, string>();
  const headingRegex = /^##\s+(.+)$/gm;
  const headingMatches: Array<{ title: string; start: number; bodyStart: number }> = [];
  let hm: RegExpExecArray | null;
  while ((hm = headingRegex.exec(text)) !== null) {
    headingMatches.push({
      title: hm[1].trim(),
      start: hm.index,
      bodyStart: hm.index + hm[0].length,
    });
  }
  for (let i = 0; i < headingMatches.length; i++) {
    const cur = headingMatches[i];
    const nextStart = i + 1 < headingMatches.length ? headingMatches[i + 1].start : text.length;
    const key = cur.title
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    sections.set(key, text.slice(cur.bodyStart, nextStart).trim());
  }

  const findSection = (keywords: string[]): string => {
    for (const [k, v] of sections.entries()) {
      if (keywords.some((kw) => k.includes(kw))) return v;
    }
    return '';
  };

  const adrDecisionBody = findSection(['decision', 'choix retenu']);
  if (adrHeadingMatch && adrDecisionBody) {
    const rawTitle = adrHeadingMatch[1].replace(/^ADR[-_\s]*\d*\s*[:–-]\s*/i, '').trim();
    const firstParagraph = adrDecisionBody.split(/\n\n+/)[0]?.trim() || adrDecisionBody.slice(0, 260);
    const contextBody = findSection(['context', 'probleme', 'enjeu']);
    const rationaleBody = findSection(['raisonnement', 'rationale', 'motivation', 'pourquoi']);
    const alternativesBody = findSection(['alternative', 'option']);
    const consequencesBody = findSection(['consequence', 'impact']);
    const statusBody = findSection(['statut', 'status']);

    pushDecision({
      question: rawTitle,
      choice: firstParagraph.replace(/^[-*]\s+/, '').trim(),
      context: contextBody.slice(0, 500),
      reasoning: rationaleBody.slice(0, 600),
      alternatives: extractBullets(alternativesBody),
      consequences: extractBullets(consequencesBody),
      suggested_status: normalizeStatus(statusBody),
      source_file: sourceFile,
      anchor_quote: firstParagraph.slice(0, 220),
      format: 'adr',
    });
  }

  // 3. Inline single-line callouts: > **Décision** : Question -> Choix (ou Décision : ...)
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    const decMatch = line.match(
      /^(?:>\s*)?(?:[-*]\s*)?\*{0,2}(?:d[eé]cision|decision)\*{0,2}\s*[:—-]\s*(.+)$/i,
    );
    if (decMatch) {
      const payload = decMatch[1].trim();
      const arrowParts = payload.split(/\s*(?:->|=>|→)\s*/);
      if (arrowParts.length >= 2) {
        const reasonParts = arrowParts.slice(1).join(' → ').split(/\s*\(([^)]+)\)\s*$/);
        pushDecision({
          question: arrowParts[0].trim(),
          choice: reasonParts[0].trim(),
          context: `Extrait automatiquement de ${sourceFile}`,
          reasoning: reasonParts[1]?.trim() || '',
          alternatives: [],
          consequences: [],
          suggested_status: 'Proposed',
          source_file: sourceFile,
          anchor_quote: line.slice(0, 220),
          format: 'callout',
        });
      } else if (payload.length >= 12) {
        pushDecision({
          question: `Décision issue de ${sourceFile}`,
          choice: payload,
          context: `Ligne détectée dans ${sourceFile}`,
          reasoning: '',
          alternatives: [],
          consequences: [],
          suggested_status: 'Proposed',
          source_file: sourceFile,
          anchor_quote: line.slice(0, 220),
          format: 'callout',
        });
      }
    }

    // 4. Open questions: - [?] ... or > **Question ouverte** : ...
    const qMatch =
      line.match(/^[-*]\s*\[\?\]\s+(.+)$/) ||
      line.match(/^(?:>\s*)?(?:[-*]\s*)?\*{0,2}(?:question ouverte|open question|à trancher)\*{0,2}\s*[:—-]\s*(.+)$/i);
    if (qMatch) {
      pushQuestion({
        question: qMatch[1].trim(),
        context: `Repérée dans ${sourceFile}`,
        source_file: sourceFile,
        anchor_quote: line.slice(0, 220),
      });
    }
  }

  return {
    decisions,
    open_questions,
    tokens_used: 0,
  };
}

export function parseMultipleMarkdownDocuments(
  files: Array<{ name: string; content: string }>,
): MarkdownParseResult {
  const allDecisions: ParsedMarkdownDecision[] = [];
  const allQuestions: ParsedMarkdownQuestion[] = [];
  const seenD = new Set<string>();
  const seenQ = new Set<string>();

  for (const file of files) {
    const parsed = parseMarkdownDocument(file.content, file.name);
    for (const d of parsed.decisions) {
      if (!seenD.has(d.fingerprint)) {
        seenD.add(d.fingerprint);
        allDecisions.push(d);
      }
    }
    for (const q of parsed.open_questions) {
      if (!seenQ.has(q.fingerprint)) {
        seenQ.add(q.fingerprint);
        allQuestions.push(q);
      }
    }
  }

  return {
    decisions: allDecisions,
    open_questions: allQuestions,
    scanned_files: files.length,
    tokens_used: 0,
  };
}

/**
 * Checks whether a parsed decision already exists in a project (idempotency check).
 */
export function isDecisionAlreadyInProject(
  existingDecisions: Decision[],
  projectId: string,
  parsed: ParsedMarkdownDecision,
): boolean {
  const targetFp = computeStableFingerprint(`decision|${parsed.question}|${parsed.choice}`);
  return existingDecisions.some(
    (d) =>
      d.project_id === projectId &&
      !d.deleted_at &&
      computeStableFingerprint(`decision|${d.question}|${d.choice}`) === targetFp,
  );
}

export function isQuestionAlreadyInProject(
  existingQuestions: OpenQuestion[],
  projectId: string,
  parsed: ParsedMarkdownQuestion,
): boolean {
  const targetFp = computeStableFingerprint(`question|${parsed.question}`);
  return existingQuestions.some(
    (q) =>
      q.project_id === projectId &&
      !q.deleted_at &&
      computeStableFingerprint(`question|${q.question}`) === targetFp,
  );
}

/**
 * Builds the ultra-compact, token-budgeted Project Brief returned by MCP `get_project_brief`.
 * Sends ONLY active validated decisions, confirmed constraints/rules, and open questions
 * (instead of dumping full raw sources and document histories).
 */
export function buildCompactProjectBrief(
  db: MemoryDatabase,
  project: Project,
  maxTokenBudget = 650,
): CompactBriefResult {
  const pid = project.id;
  const decisions = db.decisions.filter(
    (d) => d.project_id === pid && !d.deleted_at && d.status === 'Validated',
  );
  const knowledge = db.knowledge_items.filter(
    (k) => k.project_id === pid && !k.deleted_at && k.status === 'Confirmed',
  );
  const openQuestions = db.open_questions.filter(
    (q) => q.project_id === pid && !q.deleted_at && q.status === 'Open',
  );

  // Compute raw corpus tokens (sources + documents + full decisions) to show actual savings
  const linkedSourceIds = new Set(
    db.project_sources
      .filter((ps) => ps.project_id === pid && !ps.deleted_at)
      .map((ps) => ps.source_id),
  );
  const rawSourcesText = db.sources
    .filter((s) => !s.deleted_at && linkedSourceIds.has(s.id))
    .map((s) => `${s.title}\n${s.original_content}`)
    .join('\n\n');
  const rawDocsText = db.documents
    .filter((d) => d.project_id === pid && !d.deleted_at)
    .map((d) => {
      const ver = db.document_versions.find((v) => v.id === d.current_version_id);
      return `${d.title}\n${ver?.content ?? ''}`;
    })
    .join('\n\n');
  const rawDecisionsText = db.decisions
    .filter((d) => d.project_id === pid && !d.deleted_at)
    .map(
      (d) =>
        `${d.question}\n${d.choice}\n${d.context ?? ''}\n${d.reasoning ?? ''}\n${d.alternatives.join(' ')}\n${d.consequences.join(' ')}`,
    )
    .join('\n');

  const rawCorpusTokens = estimateTokens(`${rawSourcesText}\n${rawDocsText}\n${rawDecisionsText}`);

  const statusLabelsFr: Record<string, string> = {
    Active: 'Actif',
    Paused: 'En pause',
    Archived: 'Archivé',
  };
  const categoryLabelsFr: Record<string, string> = {
    fact: 'fait',
    constraint: 'contrainte',
    hypothesis: 'hypothèse',
    risk: 'risque',
    guideline: 'règle',
    context: 'contexte',
  };

  const lines: string[] = [];
  lines.push(
    `# Brief Projet : ${project.name} [${statusLabelsFr[project.status] ?? project.status} | ${project.phase || 'N/A'}]`,
  );
  if (project.objective) lines.push(`Objectif : ${project.objective}`);
  if (project.summary) lines.push(`État : ${project.summary}`);

  let includedDecisions = 0;
  let includedKnowledge = 0;
  let includedQuestions = 0;

  const tryPush = (line: string): boolean => {
    const candidate = `${lines.join('\n')}\n${line}`;
    if (estimateTokens(candidate) > maxTokenBudget) return false;
    lines.push(line);
    return true;
  };

  if (decisions.length > 0) {
    tryPush('\n## Décisions validées');
    for (const d of decisions) {
      const why = d.reasoning ? ` (${d.reasoning.slice(0, 95)}${d.reasoning.length > 95 ? '…' : ''})` : '';
      if (tryPush(`- ${d.question} => ${d.choice}${why}`)) {
        includedDecisions++;
      }
    }
  }

  if (knowledge.length > 0) {
    tryPush('\n## Contraintes & faits clés');
    for (const k of knowledge) {
      const compactBody = k.body.replace(/\s+/g, ' ').slice(0, 110);
      const catLabel = categoryLabelsFr[k.category] ?? k.category;
      if (tryPush(`- [${catLabel}] ${k.title} : ${compactBody}${k.body.length > 110 ? '…' : ''}`)) {
        includedKnowledge++;
      }
    }
  }

  if (openQuestions.length > 0) {
    tryPush('\n## Questions ouvertes');
    for (const q of openQuestions) {
      if (tryPush(`- [?] ${q.question}`)) {
        includedQuestions++;
      }
    }
  }

  const brief_markdown = lines.join('\n').trim();
  const brief_tokens = estimateTokens(brief_markdown);
  const effectiveRaw = Math.max(rawCorpusTokens, brief_tokens);
  const tokens_saved = Math.max(0, effectiveRaw - brief_tokens);
  const reduction_percent =
    effectiveRaw > 0 ? Math.round((tokens_saved / effectiveRaw) * 100) : 0;

  return {
    project_id: project.id,
    project_name: project.name,
    brief_markdown,
    brief_tokens,
    raw_corpus_tokens: effectiveRaw,
    tokens_saved,
    reduction_percent,
    included_counts: {
      decisions: includedDecisions,
      knowledge: includedKnowledge,
      open_questions: includedQuestions,
    },
  };
}

export const SAMPLE_MARKDOWN_ADR = `# ADR-012 : Stockage local SQLite + Connecteur MCP

## Statut
Validée

## Contexte
Nos agents IA (Claude Code, Cursor) consommaient trop de tokens en relisant l'historique complet des docs à chaque nouvelle session.

## Décision
Utiliser un fichier SQLite local comme source de vérité unique et exposer 4 outils MCP minimalistes (list_projects, get_project_brief, record_decision, record_open_question).

## Raisonnement
Coût d'un brief compact ~350 tokens au lieu de 12 000 tokens de docs bruts, et enregistrement d'une décision en ~80 tokens directement pendant la session.

## Alternatives écartées
- Base distante obligatoire (latence réseau et complexité inutile en solo)
- Re-parsing IA complet des transcripts en fin de journée (trop cher en tokens)

## Conséquences
- Zéro dépendance cloud obligatoire
- Compatible avec un empaquetage natif Tauri (Rust)

<!-- monority:decision -->
Question: Comment capter les décisions écrites directement dans les fichiers Markdown ?
Choix: Watcher déterministe local basé sur SHA-256 (0 token IA)
Raisonnement: Instantané, gratuit et sans appel LLM grâce aux blocs balisés ou ADR standard.
Statut: Proposée
<!-- /monority:decision -->

- [?] Faut-il exporter automatiquement un fichier DECISIONS.md dans chaque dépôt Git après validation ?
`;

export function buildAgentSnippets(project: Project | null) {
  const projectHint = project
    ? `Projet courant : "${project.name}" (id: "${project.id}").`
    : 'Appelle `list_projects` une seule fois pour récupérer l’id du projet.';

  const claudeMd = `## Mémoire Projet (Monority MCP — Mode faible tokens)
${projectHint}
1. Au début d'une session, appelle \`get_project_brief\` (1 seul appel, ~350 tokens) au lieu de relire tous les docs.
2. Uniquement lorsqu'une décision structurante est tranchée avec l'utilisateur, appelle \`record_decision\` (statut "Proposed" par défaut, max 2 phrases).
3. Si une question bloquante reste ouverte, appelle \`record_open_question\`.
4. Ne duplique jamais une décision déjà présente dans le brief.`;

  const mcpJson = JSON.stringify(
    {
      mcpServers: {
        'monority-memory': {
          command: 'npx',
          args: ['tsx', 'scripts/monority-mcp.ts'],
          env: {
            MONORITY_DATA_FILE: '.monority/memory.sqlite',
          },
        },
      },
    },
    null,
    2,
  );

  const markdownTemplate = `<!-- monority:decision -->
Question: Quelle base locale utiliser pour la persistance ?
Choix: SQLite embarqué dans un seul fichier local
Raisonnement: Zéro serveur, instantané, portable et compatible Rust/Tauri.
Statut: Proposée
<!-- /monority:decision -->

- [?] Quelle convention de nommage adopter pour les ADR ?`;

  return { claudeMd, mcpJson, markdownTemplate };
}

export function buildDockerMcpSnippets(project: Project | null, port = 3300) {
  const safePort = Number.isInteger(port) && port > 0 && port < 65536 ? port : 3300;
  const mcpUrl = `http://host.docker.internal:${safePort}/api/mcp`;
  const projectRef = project ? project.id : '<PROJECT_ID>';

  const hostEnv = `# Sur votre machine hôte (fichier .env ou variables d'environnement)
MONORITY_MCP_TOKEN=remplacez-par-un-jeton-long-aleatoire
MONOMORY_PORT=${safePort}

# Démarrer l'app locale (UI accessible sur http://127.0.0.1:${safePort}, /api/mcp protégé par jeton)
npx monomory --port ${safePort}`;

  const dockerCompose = `# 1. Exporter le script pont autonome (0 dépendance, aucun dépôt à cloner) :
#    npx monomory print-bridge > ./monomory-mcp-bridge.mjs
#
# 2. Extrait docker-compose.yml de votre conteneur IA / CLI :
services:
  ai-cli:
    image: node:22-slim # ou votre image Claude Code / Codex / OpenCode / Pi
    extra_hosts:
      - "host.docker.internal:host-gateway"
    environment:
      - MONOMORY_MCP_URL=${mcpUrl}
      - MONOMORY_MCP_TOKEN=\${MONORITY_MCP_TOKEN}
      # Alternative Docker secrets :
      # - MONOMORY_MCP_TOKEN_FILE=/run/secrets/monomory_mcp_token
    volumes:
      - ./monomory-mcp-bridge.mjs:/usr/local/bin/monomory-mcp-bridge.mjs:ro`;

  const stdioCliConfig = JSON.stringify(
    {
      mcpServers: {
        monomory: {
          command: 'node',
          args: ['/usr/local/bin/monomory-mcp-bridge.mjs'],
          env: {
            MONOMORY_MCP_URL: mcpUrl,
            MONOMORY_MCP_TOKEN_FILE: '/run/secrets/monomory_mcp_token',
          },
        },
      },
    },
    null,
    2,
  );

  const checkCommand = `# Test rapide depuis l'intérieur du conteneur Docker
node /usr/local/bin/monomory-mcp-bridge.mjs --check`;

  const httpDirectCurl = `# Appel MCP HTTP direct depuis le conteneur (sans proxy stdio)
curl -sS -X POST "${mcpUrl}" \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer \${MONOMORY_MCP_TOKEN}" \\
  -d '${JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: {
      name: 'get_project_brief',
      arguments: { project_id: projectRef, max_tokens: 500 },
    },
  })}'`;

  return {
    mcpUrl,
    hostEnv,
    dockerCompose,
    stdioCliConfig,
    checkCommand,
    httpDirectCurl,
  };
}

