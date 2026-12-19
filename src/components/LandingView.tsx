import { useEffect, useMemo } from 'react';
import { ButtonLink } from '@monority/ui/button-link';
import { Card } from '@monority/ui/card';
import { Code } from '@monority/ui/code';
import { Container } from '@monority/ui/container';
import { DataList, type DataListItem } from '@monority/ui/data-list';
import { Divider } from '@monority/ui/divider';
import { Grid } from '@monority/ui/grid';
import { useTheme } from '@monority/ui/hooks';
import { IconChevronRight } from '@monority/ui/icons';
import { LocaleSwitch, type LocaleSwitchOption } from '@monority/ui/locale-switch';
import { MetricGrid } from '@monority/ui/metric-grid';
import { PreCode } from '@monority/ui/pre-code';
import { Section } from '@monority/ui/section';
import { SiteFooter, type SiteFooterColumn } from '@monority/ui/site-footer';
import { SkipLink } from '@monority/ui/skip-link';
import { Stack } from '@monority/ui/stack';
import { StatCard } from '@monority/ui/stat-card';
import { Table } from '@monority/ui/table';
import { Tabs } from '@monority/ui/tabs';
import { Terminal, type TerminalCommandItem } from '@monority/ui/terminal';
import { Text } from '@monority/ui/text';
import { ThemeToggle } from '@monority/ui/theme-toggle';
import { Title } from '@monority/ui/title';
import { Topbar } from '@monority/ui/topbar';
import { buildCompactProjectBrief, estimateTokens } from '../domain/lowTokenPipeline';
import type { MemoryDatabase } from '../domain/types';
import { MonomoryMark } from './MonomoryMark';

export type SiteLocale = 'fr' | 'en';

const LOCALE_OPTIONS: readonly LocaleSwitchOption[] = [
  { code: 'fr', label: 'FR', ariaLabel: 'Français' },
  { code: 'en', label: 'EN', ariaLabel: 'English' },
];

const APP_VERSION = 'v0.2.16';
const NPM_PACKAGE_URL = 'https://www.npmjs.com/package/monomory';

const MCP_STDIO_CONFIG = `{
  "mcpServers": {
    "monomory": {
      "command": "npx",
      "args": ["-y", "monomory", "mcp"]
    }
  }
}`;

const MCP_DOCKER_CONFIG = `{
  "mcpServers": {
    "monomory": {
      "command": "node",
      "args": ["/usr/local/bin/monomory-mcp-bridge.mjs"],
      "env": {
        "MONOMORY_MCP_URL": "http://monomory:3300/api/mcp",
        "MONOMORY_MCP_TOKEN_FILE": "/run/secrets/monomory_mcp_token"
      }
    }
  }
}`;

const COPY = {
  fr: {
    skipLink: 'Aller au contenu',
    navAria: 'Navigation principale',
    navBrief: 'Brief MCP',
    navTokens: 'Tokens',
    navTokensFull: 'Budget tokens',
    navInstall: 'Installer',
    navMcp: 'MCP',
    navChangelog: 'Mises à jour',
    installCta: 'Installer en local',
    npmCta: 'Voir sur npm',
    menuOpen: 'Ouvrir le menu',
    menuClose: 'Fermer le menu',
    mobileDesc: 'Mémoire projet locale pour vos IA',
    heroLead:
      'Mémoire projet locale pour vos IA. Décisions tracées, scan Markdown à 0 token et pont MCP minimal.',
    statScanLabel: 'Scan docs & ADR',
    statScanDesc: 'Extraction Markdown déterministe locale',
    statBriefLabel: 'Brief MCP complet',
    statBriefDescFallback: 'Contexte plafonné en début de session',
    statBriefDescReduction: (pct: number) => `−${pct} % face aux docs bruts`,
    statPushLabel: 'Push décision IA',
    statPushDesc: 'Proposition idempotente à valider',
    briefTitle: 'Brief MCP en direct',
    briefDescReduction: (tokens: number, pct: number) =>
      `· ~${tokens} tok (−${pct} % vs docs bruts)`,
    briefDescFallback: '· contexte compact plafonné',
    briefFallbackMd:
      '# Brief Projet\n- Décisions validées actives\n- Contraintes & questions ouvertes',
    tokensTitle: 'Budget tokens',
    tokensDesc: 'Validation humaine obligatoire · zéro écrasement silencieux',
    tableAria: 'Comparatif du budget tokens',
    colAction: 'Action',
    colWithout: 'Sans monomory',
    colWith: 'Avec monomory',
    rowSession: 'Contexte début de session',
    rowSessionWithout: '15 000+ tok',
    rowSessionWith: '~350 tok',
    rowScan: 'Extraction depuis docs / ADR',
    rowScanWithout: 'Re-parsing LLM',
    rowScanWith: '0 tok (déterministe)',
    rowRecord: 'Enregistrer une décision',
    rowRecordWithout: 'Copier-coller manuel',
    rowRecordWith: '~80 tok (MCP)',
    rowDocker: 'CLI IA dans Docker',
    rowDockerWithout: 'Montage complet du repo',
    rowDockerWith: 'Pont HTTP + Bearer',
    installTitle: 'Installer monomory',
    installDesc: 'Une seule ligne suffit — sans prérequis Node, sans droit admin, connexion IA incluse',
    installTabsAria: 'Modes d’installation',
    installTabUnix: 'macOS / Linux',
    installTabWindows: 'Windows',
    installTabNpx: 'npx',
    installTabDocker: 'Docker',
    unixHint:
      'Installe monomory (et Node 22 portable si absent), connecte vos outils IA et ouvre l’interface sur :3300.',
    unixTerminalTitle: 'Terminal (macOS / Linux)',
    unixCommand: 'curl -fsSL https://mory.monority.dev/install.sh | sh',
    unixOut: 'Installe monomory, connecte Claude / Cursor / Windsurf et ouvre http://127.0.0.1:3300',
    windowsHint:
      'Sans droit admin ni Node.js requis — vérifie SHA-256, installe monomory, connecte vos IA et ouvre l’app.',
    windowsTerminalTitle: 'PowerShell (Windows 10 / 11)',
    windowsCommand: 'irm https://mory.monority.dev/install.ps1 | iex',
    windowsOut: 'Installe monomory dans %LOCALAPPDATA%\\monomory et ouvre http://127.0.0.1:3300',
    npxHint:
      'Si vous avez déjà Node.js 22.13+, une seule commande lance l’app, connecte vos IA et ouvre le navigateur.',
    npxTerminalTitle: 'npx (Node 22+)',
    npxCommand: 'npx -y monomory',
    npxOut: 'Ouvre http://127.0.0.1:3300 · SQLite WAL (~/.monority/memory.sqlite)',
    dockerInstallHint:
      'Pour agents IA en conteneur ou serveur perso : génère le jeton secret, le pont MCP et démarre le conteneur.',
    dockerTerminalTitle: 'Docker (optionnel · agents isolés / conteneurs)',
    dockerCommand: 'curl -fsSL https://mory.monority.dev/install.sh | sh -s -- --docker',
    dockerOut: 'Crée le kit Docker (~/.monomory/docker) et démarre sur http://127.0.0.1:3300',
    mcpTitle: 'Connecter vos outils IA (MCP)',
    mcpDesc: 'Connexion automatique avec sauvegarde .bak pour 6 clients IA ou configuration manuelle',
    mcpConfigTitle: 'Configuration client MCP',
    mcpConfigDesc: 'Claude Code, Claude Desktop, Cursor, Windsurf, OpenCode, Codex CLI & Docker',
    mcpTabsAria: 'Configurations MCP',
    tabStdio: 'MCP stdio (npx)',
    tabDockerBridge: 'Pont Docker CLI',
    stdioHint: 'Automatique au lancement (ou via `monomory setup`), ou copiez ce bloc manuellement :',
    dockerBridgeHint:
      'Générez le kit complet avec `npx -y monomory docker-init --up` (ou `monomory print-bridge`) :',
    toolsCardTitle: '4 outils MCP · Cible native Rust',
    toolsCardDesc: 'Surface minimale pour limiter les tokens et garder la validation humaine',
    toolListProjects: 'IDs, statuts et compteurs sans charger le contenu',
    toolGetBrief: 'Contexte compact plafonné en tokens (~350 tok)',
    toolRecordDecision: 'Proposition idempotente soumise à validation humaine',
    toolRecordQuestion: 'Point à trancher relié au projet actif',
    rustTitle: 'Cible desktop native :',
    rustSpecs: 'rusqlite (WAL) · notify + sha2 (watcher 0 token) · ~15 Mo RAM',
    changelogTitle: 'Mises à jour',
    changelogDesc: `Dernière version publiée : ${APP_VERSION} · npm & Docker multi-arch (amd64 / arm64)`,
    changelogReleases: [
      {
        version: 'v0.2.16',
        date: '19 déc. 2026',
        summary:
          'Installeurs 1 ligne double mode (local sans Docker par défaut ou --docker pour conteneurs IA, vérifiés SHA-256), durcissement sécurité complet (protection cross-site sur toutes les routes API, rate limit MCP, CSP production stricte) et CSS vitrine réduite de 34 %.',
      },
      {
        version: 'v0.2.15',
        date: '18 déc. 2026',
        summary:
          'Séparation complète entre le site vitrine (mory.monority.dev) et l’application locale, paquet npm allégé à ~543 Ko (4 dépendances runtime uniquement) et synchronisation disque SQLite WAL directe.',
      },
      {
        version: 'v0.2.14',
        date: '18 déc. 2026',
        summary:
          'Imports CSS modulaires natifs @monority/ui et simplification en 2 thèmes officiels uniquement : Clair (light) et Noir pur (oled).',
      },
      {
        version: 'v0.2.10',
        date: '18 déc. 2026',
        summary:
          'Kit Docker clé en main (docker-init --up), connexion automatique 1 clic pour 6 clients IA (Claude Code, Claude Desktop, Cursor, Windsurf, OpenCode, Codex CLI), diagnostic doctor --fix et démarrage auto multi-OS.',
      },
    ],
    footerDesc: `Mémoire projet locale, hors ligne et traçable · ${APP_VERSION} · SQLite WAL.`,
    footerLegal: 'Local-first · Hors ligne · Construit avec @monority/ui',
    footerBackTop: 'Haut de page',
    footerProductTitle: 'Produit',
    footerEcosystemTitle: 'Écosystème Monority',
    themeLight: 'Clair',
    themeDark: 'Noir',
    themeAria: 'Choisir le thème clair ou noir',
    localeAria: 'Choisir la langue',
  },
  en: {
    skipLink: 'Skip to content',
    navAria: 'Primary navigation',
    navBrief: 'MCP Brief',
    navTokens: 'Tokens',
    navTokensFull: 'Token budget',
    navInstall: 'Install',
    navMcp: 'MCP',
    navChangelog: 'Changelog',
    installCta: 'Install locally',
    npmCta: 'View on npm',
    menuOpen: 'Open menu',
    menuClose: 'Close menu',
    mobileDesc: 'Local project memory for your AI tools',
    heroLead:
      'Local project memory for your AI tools. Traceable decisions, zero-token Markdown scanning, and a minimal MCP bridge.',
    statScanLabel: 'Docs & ADR scan',
    statScanDesc: 'Deterministic local Markdown extraction',
    statBriefLabel: 'Full MCP brief',
    statBriefDescFallback: 'Capped context at session start',
    statBriefDescReduction: (pct: number) => `−${pct}% vs raw docs`,
    statPushLabel: 'AI decision push',
    statPushDesc: 'Idempotent proposal awaiting review',
    briefTitle: 'Live MCP brief',
    briefDescReduction: (tokens: number, pct: number) =>
      `· ~${tokens} tok (−${pct}% vs raw docs)`,
    briefDescFallback: '· capped compact context',
    briefFallbackMd:
      '# Project Brief\n- Active validated decisions\n- Constraints & open questions',
    tokensTitle: 'Token budget',
    tokensDesc: 'Human validation required · zero silent overwrites',
    tableAria: 'Token budget comparison',
    colAction: 'Action',
    colWithout: 'Without monomory',
    colWith: 'With monomory',
    rowSession: 'Session start context',
    rowSessionWithout: '15,000+ tok',
    rowSessionWith: '~350 tok',
    rowScan: 'Extract from docs / ADRs',
    rowScanWithout: 'LLM re-parsing',
    rowScanWith: '0 tok (deterministic)',
    rowRecord: 'Record a decision',
    rowRecordWithout: 'Manual copy-paste',
    rowRecordWith: '~80 tok (MCP)',
    rowDocker: 'AI CLI inside Docker',
    rowDockerWithout: 'Full repo volume mount',
    rowDockerWith: 'HTTP bridge + Bearer',
    installTitle: 'Install monomory',
    installDesc: 'One single line — no Node prerequisite, no admin rights, AI tools wired automatically',
    installTabsAria: 'Installation options',
    installTabUnix: 'macOS / Linux',
    installTabWindows: 'Windows',
    installTabNpx: 'npx',
    installTabDocker: 'Docker',
    unixHint:
      'Installs monomory (and portable Node 22 if missing), wires your AI tools, and opens the app on :3300.',
    unixTerminalTitle: 'Terminal (macOS / Linux)',
    unixCommand: 'curl -fsSL https://mory.monority.dev/install.sh | sh',
    unixOut: 'Installs monomory, connects Claude / Cursor / Windsurf, and opens http://127.0.0.1:3300',
    windowsHint:
      'No admin rights or Node.js required — SHA-256 verified, installs monomory, wires AI tools, and opens the app.',
    windowsTerminalTitle: 'PowerShell (Windows 10 / 11)',
    windowsCommand: 'irm https://mory.monority.dev/install.ps1 | iex',
    windowsOut: 'Installs monomory in %LOCALAPPDATA%\\monomory and opens http://127.0.0.1:3300',
    npxHint:
      'Already on Node.js 22.13+? One command starts the app, connects your AI clients, and opens your browser.',
    npxTerminalTitle: 'npx (Node 22+)',
    npxCommand: 'npx -y monomory',
    npxOut: 'Opens http://127.0.0.1:3300 · SQLite WAL (~/.monority/memory.sqlite)',
    dockerInstallHint:
      'For containerized AI agents or homelab: generates the Bearer secret, MCP bridge, and starts the container.',
    dockerTerminalTitle: 'Docker (optional · isolated AI containers)',
    dockerCommand: 'curl -fsSL https://mory.monority.dev/install.sh | sh -s -- --docker',
    dockerOut: 'Generates the Docker kit (~/.monomory/docker) and starts on http://127.0.0.1:3300',
    mcpTitle: 'Connect your AI tools (MCP)',
    mcpDesc: 'Automatic setup with .bak backups for 6 AI clients, or manual JSON configuration',
    mcpConfigTitle: 'MCP client configuration',
    mcpConfigDesc: 'Claude Code, Claude Desktop, Cursor, Windsurf, OpenCode, Codex CLI & Docker',
    mcpTabsAria: 'MCP configurations',
    tabStdio: 'MCP stdio (npx)',
    tabDockerBridge: 'Docker CLI bridge',
    stdioHint: 'Automatic on first start (or via `monomory setup`), or paste this block manually:',
    dockerBridgeHint:
      'Generate the full kit with `npx -y monomory docker-init --up` (or export via `monomory print-bridge`):',
    toolsCardTitle: '4 MCP tools · Native Rust target',
    toolsCardDesc: 'Minimal tool surface to keep token usage low and human review mandatory',
    toolListProjects: 'IDs, statuses, and counters without loading payloads',
    toolGetBrief: 'Compact token-capped context (~350 tok)',
    toolRecordDecision: 'Idempotent proposal queued for human validation',
    toolRecordQuestion: 'Open question linked to the active project',
    rustTitle: 'Native desktop target:',
    rustSpecs: 'rusqlite (WAL) · notify + sha2 (0-token watcher) · ~15 MB RAM',
    changelogTitle: 'Changelog',
    changelogDesc: `Latest release: ${APP_VERSION} · npm & multi-arch Docker (amd64 / arm64)`,
    changelogReleases: [
      {
        version: 'v0.2.16',
        date: 'Dec 19, 2026',
        summary:
          'Dual-mode one-line installers (zero-Docker local default or --docker for isolated AI containers, SHA-256 verified), full API security hardening (same-origin guard on all routes, MCP rate limiting, strict production CSP), and 34% smaller site CSS.',
      },
      {
        version: 'v0.2.15',
        date: 'Dec 18, 2026',
        summary:
          'Clean separation between the static site (mory.monority.dev) and local app, lean ~543 KB npm tarball (only 4 runtime dependencies), and direct SQLite WAL disk hydration.',
      },
      {
        version: 'v0.2.14',
        date: 'Dec 18, 2026',
        summary:
          'Native modular @monority/ui CSS imports and two focused themes only: Light and pure Black (oled).',
      },
      {
        version: 'v0.2.10',
        date: 'Dec 18, 2026',
        summary:
          'Turnkey Docker kit (docker-init --up), 1-click auto-wiring for 6 AI clients (Claude Code, Claude Desktop, Cursor, Windsurf, OpenCode, Codex CLI), doctor --fix, and cross-OS login autostart.',
      },
    ],
    enBriefSample: `# Project Brief: Monority — Local Core Foundation [Active | Phase 1 · Local Core]
Objective: Ship a local-first release usable for months with zero context loss and no cloud dependency.
Status: Modular monolith architecture validated. Sync invariants proven across 20 scenarios; current focus on handoff UX and provenance.

## Validated Decisions
- Which architecture should power the local server and storage layer? => Modular monolith + local SQLite and optional remote PostgreSQL (Drastically lowers operational complexity compared to microservices while keeping…)

## Constraints & Key Facts
- [constraint] Strict API key isolation outside SQLite and WebView: No API key or secret token may ever be stored in the local database or exposed to JavaScript…
- [hypothesis] Average weekly volume under 200 operations: Sizing hypothesis for sync: most solo developers generate fewer than 200 validated memory ops…
- [risk] PostgreSQL pull sequence contention: Never use raw BIGSERIAL for the pull cursor; use a workspace-locked monotonic counter…

## Open Questions
- [?] Enable SQLCipher by default at public release or rely on OS disk encryption?`,
    footerDesc: `Local-first, offline, traceable project memory · ${APP_VERSION} · SQLite WAL.`,
    footerLegal: 'Local-first · Offline · Built with @monority/ui',
    footerBackTop: 'Back to top',
    footerProductTitle: 'Product',
    footerEcosystemTitle: 'Monority Ecosystem',
    themeLight: 'Light',
    themeDark: 'Black',
    themeAria: 'Switch between light and black theme',
    localeAria: 'Choose language',
  },
} as const;

function SitePreferences({
  locale,
  onChangeLocale,
  compact = false,
}: {
  locale: SiteLocale;
  onChangeLocale: (next: SiteLocale) => void;
  compact?: boolean;
}) {
  const { resolvedTheme, setTheme } = useTheme();
  const t = COPY[locale];

  // Deux themes uniquement : light et black (oled)
  useEffect(() => {
    if (resolvedTheme !== 'light' && resolvedTheme !== 'oled') {
      setTheme(resolvedTheme === 'sand' || resolvedTheme === 'high-contrast' ? 'light' : 'oled');
    }
  }, [resolvedTheme, setTheme]);

  return (
    <Stack direction="horizontal" align="center" gap={compact ? 'xs' : 'sm'} wrap={!compact}>
      <LocaleSwitch
        locales={LOCALE_OPTIONS}
        value={locale}
        onChange={(code) => {
          if (code === 'fr' || code === 'en') {
            onChangeLocale(code);
          }
        }}
        variant="minimal"
        size="sm"
        ariaLabel={t.localeAria}
      />
      <ThemeToggle
        variant={compact ? 'icon' : 'segmented'}
        size="sm"
        lightTheme="light"
        darkTheme="oled"
        lightLabel={t.themeLight}
        darkLabel={t.themeDark}
        ariaLabel={t.themeAria}
      />
    </Stack>
  );
}

export function LandingView({
  db,
  locale,
  onChangeLocale,
}: {
  db: MemoryDatabase;
  locale: SiteLocale;
  onChangeLocale: (next: SiteLocale) => void;
}) {
  const t = COPY[locale];

  const featuredProject = useMemo(
    () =>
      db.projects.find((p) => !p.deleted_at && p.status !== 'Archived') ??
      db.projects[0] ??
      null,
    [db.projects],
  );

  const liveBrief = useMemo(
    () => (featuredProject ? buildCompactProjectBrief(db, featuredProject, 500) : null),
    [db, featuredProject],
  );

  const briefMarkdown =
    locale === 'en'
      ? COPY.en.enBriefSample
      : liveBrief?.brief_markdown ?? t.briefFallbackMd;

  const displayedBriefTokens = useMemo(() => {
    if (locale === 'en') return estimateTokens(COPY.en.enBriefSample);
    return liveBrief?.brief_tokens ?? 350;
  }, [locale, liveBrief]);

  const displayedReductionPercent = useMemo(() => {
    if (!liveBrief) return null;
    if (locale === 'fr') return liveBrief.reduction_percent;
    const raw = Math.max(liveBrief.raw_corpus_tokens, displayedBriefTokens);
    return raw > 0 ? Math.round(((raw - displayedBriefTokens) / raw) * 100) : 0;
  }, [locale, liveBrief, displayedBriefTokens]);

  const defaultInstallTab = useMemo(() => {
    if (typeof navigator === 'undefined') return 'unix';
    const ua = `${navigator.userAgent || ''} ${navigator.platform || ''}`.toLowerCase();
    return ua.includes('win') ? 'windows' : 'unix';
  }, []);

  const unixCommands: TerminalCommandItem[] = useMemo(
    () => [{ prompt: '$', command: t.unixCommand, output: t.unixOut, status: 'success' }],
    [t.unixCommand, t.unixOut],
  );

  const windowsCommands: TerminalCommandItem[] = useMemo(
    () => [{ prompt: '>', command: t.windowsCommand, output: t.windowsOut, status: 'success' }],
    [t.windowsCommand, t.windowsOut],
  );

  const npxCommands: TerminalCommandItem[] = useMemo(
    () => [{ prompt: '$', command: t.npxCommand, output: t.npxOut, status: 'success' }],
    [t.npxCommand, t.npxOut],
  );

  const dockerCommands: TerminalCommandItem[] = useMemo(
    () => [{ prompt: '$', command: t.dockerCommand, output: t.dockerOut, status: 'success' }],
    [t.dockerCommand, t.dockerOut],
  );

  const mcpToolsItems: DataListItem[] = useMemo(
    () => [
      {
        key: 'list_projects',
        label: <Code size="xs">list_projects</Code>,
        value: t.toolListProjects,
      },
      {
        key: 'get_project_brief',
        label: <Code size="xs">get_project_brief</Code>,
        value: t.toolGetBrief,
      },
      {
        key: 'record_decision',
        label: <Code size="xs">record_decision</Code>,
        value: t.toolRecordDecision,
      },
      {
        key: 'record_open_question',
        label: <Code size="xs">record_open_question</Code>,
        value: t.toolRecordQuestion,
      },
    ],
    [t.toolListProjects, t.toolGetBrief, t.toolRecordDecision, t.toolRecordQuestion],
  );

  const changelogItems: DataListItem[] = useMemo(
    () =>
      t.changelogReleases.map((rel) => ({
        key: rel.version,
        label: (
          <Stack direction="horizontal" align="center" gap="xs">
            <Code size="xs">{rel.version}</Code>
            <Text size="xs" tone="muted">
              {rel.date}
            </Text>
          </Stack>
        ),
        value: rel.summary,
      })),
    [t.changelogReleases],
  );

  const footerColumns: readonly SiteFooterColumn[] = useMemo(
    () => [
      {
        title: t.footerProductTitle,
        links: [
          { label: t.navBrief, href: '#brief' },
          { label: t.navTokensFull, href: '#tokens' },
          { label: t.navInstall, href: '#install' },
          { label: t.navMcp, href: '#mcp' },
          { label: t.navChangelog, href: '#changelog' },
        ],
      },
      {
        title: t.footerEcosystemTitle,
        links: [
          { label: 'ui.monority.dev', href: 'https://ui.monority.dev' },
          { label: 'design.monority.dev', href: 'https://design.monority.dev' },
          { label: 'companion.monority.dev', href: 'https://companion.monority.dev' },
          { label: 'npm · monomory', href: NPM_PACKAGE_URL },
        ],
      },
    ],
    [
      t.footerProductTitle,
      t.footerEcosystemTitle,
      t.navBrief,
      t.navTokensFull,
      t.navInstall,
      t.navMcp,
      t.navChangelog,
    ],
  );

  return (
    <>
      <SkipLink href="#top">{t.skipLink}</SkipLink>

      {/* Clean modern Topbar: Brand + Nav on left, compact FR/EN + Theme icon + CTA grouped on right */}
      <Topbar contained="xl" align="start" scrollBehavior="glass" variant="default" size="md">
        <Topbar.Brand href="#top">
          <MonomoryMark size={22} tokenThemed />
          <span>monomory</span>
        </Topbar.Brand>

        <Topbar.Nav aria-label={t.navAria}>
          <Topbar.Link href="#brief">{t.navBrief}</Topbar.Link>
          <Topbar.Link href="#tokens">{t.navTokens}</Topbar.Link>
          <Topbar.Link href="#install">{t.navInstall}</Topbar.Link>
          <Topbar.Link href="#mcp">{t.navMcp}</Topbar.Link>
          <Topbar.Link href="#changelog">{t.navChangelog}</Topbar.Link>
        </Topbar.Nav>

        <Topbar.Actions>
          <Topbar.Meta>
            <SitePreferences locale={locale} onChangeLocale={onChangeLocale} compact />
          </Topbar.Meta>
          <ButtonLink
            href="#install"
            variant="primary"
            size="sm"
            iconTrailing={<IconChevronRight size={14} />}
          >
            {t.navInstall}
          </ButtonLink>
          <Topbar.MenuToggle openLabel={t.menuOpen} closeLabel={t.menuClose} />
        </Topbar.Actions>

        <Topbar.MobileMenu
          mode="sheet"
          title="monomory"
          description={t.mobileDesc}
          closeLabel={t.menuClose}
          footer={
            <Stack gap="sm" fullWidth>
              <SitePreferences locale={locale} onChangeLocale={onChangeLocale} />
              <ButtonLink
                href="#install"
                variant="primary"
                size="sm"
                fullWidth
                iconTrailing={<IconChevronRight size={14} />}
              >
                {t.installCta}
              </ButtonLink>
            </Stack>
          }
        >
          <Topbar.Link href="#brief">{t.navBrief}</Topbar.Link>
          <Topbar.Link href="#tokens">{t.navTokensFull}</Topbar.Link>
          <Topbar.Link href="#install">{t.navInstall}</Topbar.Link>
          <Topbar.Link href="#mcp">{t.navMcp}</Topbar.Link>
          <Topbar.Link href="#changelog">{t.navChangelog}</Topbar.Link>
        </Topbar.MobileMenu>
      </Topbar>

      <Container size="xl">
        <main id="top">
          {/* 1. Hero — Proposition & Unified Segmented Metric Strip */}
          <Section spacing="xl">
            <Stack gap="lg">
              <Stack gap="md">
                <Stack direction="horizontal" align="center" gap="md">
                  <MonomoryMark size={44} tokenThemed />
                  <Title as="h1" size="display">
                    monomory
                  </Title>
                </Stack>

                <Text size="lg" tone="muted">
                  {t.heroLead}
                </Text>

                <Stack direction="horizontal" gap="sm" wrap>
                  <ButtonLink
                    href="#install"
                    variant="primary"
                    size="lg"
                    iconTrailing={<IconChevronRight size={16} />}
                  >
                    {t.installCta}
                  </ButtonLink>
                  <ButtonLink
                    href={NPM_PACKAGE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    variant="outline"
                    size="lg"
                  >
                    {t.npmCta}
                  </ButtonLink>
                </Stack>
              </Stack>

              <MetricGrid columns={3} variant="segmented" gap="none">
                <StatCard
                  variant="ghost"
                  label={t.statScanLabel}
                  value="0 tok"
                  description={t.statScanDesc}
                />
                <StatCard
                  variant="ghost"
                  label={t.statBriefLabel}
                  value={`~${displayedBriefTokens} tok`}
                  description={
                    displayedReductionPercent !== null
                      ? t.statBriefDescReduction(displayedReductionPercent)
                      : t.statBriefDescFallback
                  }
                />
                <StatCard
                  variant="ghost"
                  label={t.statPushLabel}
                  value="~80 tok"
                  description={t.statPushDesc}
                />
              </MetricGrid>
            </Stack>
          </Section>

          {/* 2. Live MCP Brief Output */}
          <Section id="brief" variant="architectural" spacing="lg">
            <Section.Header layout="split">
              <Section.Title as="h2">{t.briefTitle}</Section.Title>
              <Section.Description>
                <Code size="xs">get_project_brief</Code>{' '}
                {displayedReductionPercent !== null
                  ? t.briefDescReduction(displayedBriefTokens, displayedReductionPercent)
                  : t.briefDescFallback}
              </Section.Description>
            </Section.Header>

            <Section.Content>
              <PreCode language="markdown" size="sm" wrap copyable copyValue={briefMarkdown}>
                {briefMarkdown}
              </PreCode>
            </Section.Content>
          </Section>

          {/* 3. Token Budget Benchmark */}
          <Section id="tokens" variant="architectural" spacing="lg">
            <Section.Header layout="split">
              <Section.Title as="h2">{t.tokensTitle}</Section.Title>
              <Section.Description>{t.tokensDesc}</Section.Description>
            </Section.Header>

            <Section.Content>
              <Table size="md" aria-label={t.tableAria}>
                <Table.Header>
                  <Table.Row>
                    <Table.Head>{t.colAction}</Table.Head>
                    <Table.Head>{t.colWithout}</Table.Head>
                    <Table.Head>{t.colWith}</Table.Head>
                  </Table.Row>
                </Table.Header>
                <Table.Body>
                  <Table.Row>
                    <Table.Cell>
                      <Text.Strong>{t.rowSession}</Text.Strong>
                    </Table.Cell>
                    <Table.Cell>
                      <Text tone="muted">{t.rowSessionWithout}</Text>
                    </Table.Cell>
                    <Table.Cell>
                      <Code tone="success">{t.rowSessionWith}</Code>
                    </Table.Cell>
                  </Table.Row>
                  <Table.Row>
                    <Table.Cell>
                      <Text.Strong>{t.rowScan}</Text.Strong>
                    </Table.Cell>
                    <Table.Cell>
                      <Text tone="muted">{t.rowScanWithout}</Text>
                    </Table.Cell>
                    <Table.Cell>
                      <Code tone="success">{t.rowScanWith}</Code>
                    </Table.Cell>
                  </Table.Row>
                  <Table.Row>
                    <Table.Cell>
                      <Text.Strong>{t.rowRecord}</Text.Strong>
                    </Table.Cell>
                    <Table.Cell>
                      <Text tone="muted">{t.rowRecordWithout}</Text>
                    </Table.Cell>
                    <Table.Cell>
                      <Code tone="success">{t.rowRecordWith}</Code>
                    </Table.Cell>
                  </Table.Row>
                  <Table.Row>
                    <Table.Cell>
                      <Text.Strong>{t.rowDocker}</Text.Strong>
                    </Table.Cell>
                    <Table.Cell>
                      <Text tone="muted">{t.rowDockerWithout}</Text>
                    </Table.Cell>
                    <Table.Cell>
                      <Code tone="success">{t.rowDockerWith}</Code>
                    </Table.Cell>
                  </Table.Row>
                </Table.Body>
              </Table>
            </Section.Content>
          </Section>

          {/* 4. Install monomory — Compiled npm CLI & Docker Distribution */}
          <Section id="install" variant="architectural" spacing="lg">
            <Section.Header layout="split">
              <Section.Title as="h2">{t.installTitle}</Section.Title>
              <Section.Description>{t.installDesc}</Section.Description>
            </Section.Header>

            <Section.Content>
              <Card padding="lg" variant="default">
                <Card.Content>
                  <Tabs
                    defaultValue={defaultInstallTab}
                    size="sm"
                    aria-label={t.installTabsAria}
                  >
                    <Tabs.List>
                      <Tabs.Trigger value="unix">{t.installTabUnix}</Tabs.Trigger>
                      <Tabs.Trigger value="windows">{t.installTabWindows}</Tabs.Trigger>
                      <Tabs.Trigger value="npx">{t.installTabNpx}</Tabs.Trigger>
                      <Tabs.Trigger value="docker">{t.installTabDocker}</Tabs.Trigger>
                    </Tabs.List>

                    <Tabs.Content value="unix">
                      <Stack gap="sm">
                        <Text size="sm" tone="muted">
                          {t.unixHint}
                        </Text>
                        <Terminal
                          variant="flat"
                          title={t.unixTerminalTitle}
                          controls={false}
                          copyable
                          copyValue={t.unixCommand}
                          commands={unixCommands}
                        />
                      </Stack>
                    </Tabs.Content>

                    <Tabs.Content value="windows">
                      <Stack gap="sm">
                        <Text size="sm" tone="muted">
                          {t.windowsHint}
                        </Text>
                        <Terminal
                          variant="flat"
                          title={t.windowsTerminalTitle}
                          controls={false}
                          copyable
                          copyValue={t.windowsCommand}
                          commands={windowsCommands}
                        />
                      </Stack>
                    </Tabs.Content>

                    <Tabs.Content value="npx">
                      <Stack gap="sm">
                        <Text size="sm" tone="muted">
                          {t.npxHint}
                        </Text>
                        <Terminal
                          variant="flat"
                          title={t.npxTerminalTitle}
                          controls={false}
                          copyable
                          copyValue={t.npxCommand}
                          commands={npxCommands}
                        />
                      </Stack>
                    </Tabs.Content>

                    <Tabs.Content value="docker">
                      <Stack gap="sm">
                        <Text size="sm" tone="muted">
                          {t.dockerInstallHint}
                        </Text>
                        <Terminal
                          variant="flat"
                          title={t.dockerTerminalTitle}
                          controls={false}
                          copyable
                          copyValue={t.dockerCommand}
                          commands={dockerCommands}
                        />
                      </Stack>
                    </Tabs.Content>
                  </Tabs>
                </Card.Content>
              </Card>
            </Section.Content>
          </Section>

          {/* 5. MCP Integration & 4 Tools Contract */}
          <Section id="mcp" variant="architectural" spacing="lg">
            <Section.Header layout="split">
              <Section.Title as="h2">{t.mcpTitle}</Section.Title>
              <Section.Description>{t.mcpDesc}</Section.Description>
            </Section.Header>

            <Section.Content>
              <Grid columns={2} gap="lg">
                <Card padding="lg" variant="default">
                  <Card.Header title={t.mcpConfigTitle} description={t.mcpConfigDesc} />
                  <Card.Content>
                    <Tabs
                      defaultValue="stdio"
                      size="sm"
                      aria-label={t.mcpTabsAria}
                    >
                      <Tabs.List>
                        <Tabs.Trigger value="stdio">{t.tabStdio}</Tabs.Trigger>
                        <Tabs.Trigger value="docker">{t.tabDockerBridge}</Tabs.Trigger>
                      </Tabs.List>

                      <Tabs.Content value="stdio">
                        <Stack gap="xs">
                          <Text size="xs" tone="muted">
                            {t.stdioHint}
                          </Text>
                          <PreCode language="json" size="sm" copyable copyValue={MCP_STDIO_CONFIG}>
                            {MCP_STDIO_CONFIG}
                          </PreCode>
                        </Stack>
                      </Tabs.Content>

                      <Tabs.Content value="docker">
                        <Stack gap="xs">
                          <Text size="xs" tone="muted">
                            {t.dockerBridgeHint}
                          </Text>
                          <PreCode language="json" size="sm" copyable copyValue={MCP_DOCKER_CONFIG}>
                            {MCP_DOCKER_CONFIG}
                          </PreCode>
                        </Stack>
                      </Tabs.Content>
                    </Tabs>
                  </Card.Content>
                </Card>

                <Card padding="lg" variant="default">
                  <Card.Header title={t.toolsCardTitle} description={t.toolsCardDesc} />
                  <Card.Content>
                    <Stack gap="md">
                      <DataList
                        divided
                        size="sm"
                        orientation="vertical"
                        items={mcpToolsItems}
                      />

                      <Divider />

                      <Stack gap="xs">
                        <Text size="sm" tone="muted">
                          {t.rustTitle}{' '}
                          <Text.Strong size="sm">Tauri v2 + Rust</Text.Strong>
                        </Text>
                        <Text size="xs" tone="muted" className="font-mono tabular-nums">
                          {t.rustSpecs}
                        </Text>
                      </Stack>
                    </Stack>
                  </Card.Content>
                  <Card.Footer bordered>
                    <ButtonLink
                      href="#install"
                      variant="primary"
                      fullWidth
                      iconTrailing={<IconChevronRight size={15} />}
                    >
                      {t.installCta}
                    </ButtonLink>
                  </Card.Footer>
                </Card>
              </Grid>
            </Section.Content>
          </Section>

          {/* 6. Changelog — Public Release History */}
          <Section id="changelog" variant="architectural" spacing="lg">
            <Section.Header layout="split">
              <Section.Title as="h2">{t.changelogTitle}</Section.Title>
              <Section.Description>{t.changelogDesc}</Section.Description>
            </Section.Header>

            <Section.Content>
              <Card padding="lg" variant="default">
                <Card.Content>
                  <DataList
                    divided
                    size="sm"
                    orientation="vertical"
                    items={changelogItems}
                  />
                </Card.Content>
              </Card>
            </Section.Content>
          </Section>
        </main>
      </Container>

      {/* Aligned xl Footer */}
      <SiteFooter
        brand={
          <Stack direction="horizontal" align="center" gap="xs">
            <MonomoryMark size={18} tokenThemed />
            <Text.Strong>monomory</Text.Strong>
          </Stack>
        }
        description={t.footerDesc}
        columns={footerColumns}
        legal={t.footerLegal}
        backToTop={{ label: t.footerBackTop, href: '#top' }}
      />
    </>
  );
}
