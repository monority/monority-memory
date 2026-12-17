import React, { useEffect, useMemo } from 'react';
import { Button } from '@monority/ui/button';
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

const RELEASES_URL = 'https://github.com/monority/monomory/releases/latest';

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
      "args": ["/opt/monomory/monomory-docker-mcp-bridge.mjs"],
      "env": {
        "MONOMORY_URL": "http://host.docker.internal:3300/api/mcp",
        "MONOMORY_TOKEN": "<MONORITY_MCP_TOKEN>"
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
    openPreview: 'Ouvrir la preview',
    openPreviewShort: 'Preview',
    openInteractivePreview: 'Ouvrir la preview interactive',
    installCta: 'Installer en local',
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
    installDesc: '1 commande npx, image Docker prête à l’emploi ou app desktop native Tauri',
    installTabsAria: 'Modes d’installation',
    installTabNpx: 'npx CLI',
    installTabDocker: 'Docker',
    installTabDesktop: 'Desktop (Tauri)',
    npxHint:
      'Aucune installation manuelle ni clonage de repo : lance l’interface locale (:3300), la base SQLite WAL et le serveur MCP.',
    npxTerminalTitle: 'CLI locale (Node 22+)',
    npxTerminalCopy: `npx monomory\nnpx monomory mcp`,
    npxAppOut: 'http://127.0.0.1:3300 · SQLite WAL (.monority/memory.sqlite)',
    npxMcpOut: 'Serveur MCP JSON-RPC 2.0 prêt sur stdio',
    dockerInstallHint:
      'Tourne en conteneur isolé avec volume persistant /data et pont MCP HTTP protégé par jeton Bearer.',
    dockerTerminalTitle: 'Docker & Compose',
    dockerTerminalCopy: `docker compose up -d\n# ou directement :\ndocker run -d --name monomory -p 127.0.0.1:3300:3300 -v monomory_data:/data ghcr.io/monority/monomory:latest`,
    dockerComposeOut: 'Conteneur monomory actif sur http://127.0.0.1:3300 (volume /data)',
    dockerRunOut: 'Image ghcr.io/monority/monomory:latest démarrée',
    desktopHint:
      'Installeur natif Tauri v2 + Rust sans terminal : mémoire locale autonome, watcher de fichiers à 0 token et empreinte légère.',
    downloadMac: 'macOS (.dmg)',
    downloadWin: 'Windows (.exe)',
    downloadLinux: 'Linux (.AppImage)',
    desktopBuildNote: 'Build local disponible via ',
    mcpTitle: 'Connecter vos outils IA (MCP)',
    mcpDesc: 'Contrat JSON-RPC 2.0 minimal : stdio sur l’hôte ou pont HTTP Bearer dans Docker',
    mcpConfigTitle: 'Configuration client MCP',
    mcpConfigDesc: 'Claude Code, Cursor, Windsurf ou CLI IA en conteneur Docker',
    mcpTabsAria: 'Configurations MCP',
    tabStdio: 'MCP stdio (npx)',
    tabDockerBridge: 'Pont Docker CLI',
    stdioHint: 'Copiez ce bloc dans la configuration MCP de Claude Code, Cursor ou Windsurf :',
    dockerBridgeHint: 'Pont universel sans dépendance (Node 18+) pour conteneurs Docker :',
    toolsCardTitle: '4 outils MCP · Cible native Rust',
    toolsCardDesc: 'Surface minimale pour limiter les tokens et garder la validation humaine',
    toolListProjects: 'IDs, statuts et compteurs sans charger le contenu',
    toolGetBrief: 'Contexte compact plafonné en tokens (~350 tok)',
    toolRecordDecision: 'Proposition idempotente soumise à validation humaine',
    toolRecordQuestion: 'Point à trancher relié au projet actif',
    rustPrefix: 'Binaire desktop ',
    rustColon: ' : ',
    rustSuffixWatcher: ' (watcher 0 token), ',
    rustRam: '~15 Mo RAM',
    footerDesc: 'Mémoire projet locale, hors ligne et traçable · SQLite WAL & JSON v1.',
    footerLegal: 'Local-first · Hors ligne · Construit avec @monority/ui',
    footerBackTop: 'Haut de page',
    footerProductTitle: 'Produit',
    footerEcosystemTitle: 'Écosystème Monority',
    footerPreviewLink: 'Preview interactive',
    themeLight: 'Clair',
    themeDark: 'Sombre',
    themeAria: 'Choisir le thème clair ou sombre',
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
    openPreview: 'Open preview',
    openPreviewShort: 'Preview',
    openInteractivePreview: 'Open interactive preview',
    installCta: 'Install locally',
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
    installDesc: 'One-command npx CLI, ready-to-run Docker image, or native Tauri desktop app',
    installTabsAria: 'Installation options',
    installTabNpx: 'npx CLI',
    installTabDocker: 'Docker',
    installTabDesktop: 'Desktop (Tauri)',
    npxHint:
      'No repo clone or setup required: starts the local workspace (:3300), SQLite WAL store, and MCP server.',
    npxTerminalTitle: 'Local CLI (Node 22+)',
    npxTerminalCopy: `npx monomory\nnpx monomory mcp`,
    npxAppOut: 'http://127.0.0.1:3300 · SQLite WAL (.monority/memory.sqlite)',
    npxMcpOut: 'JSON-RPC 2.0 MCP server ready over stdio',
    dockerInstallHint:
      'Runs in an isolated container with a persistent /data volume and Bearer-protected HTTP MCP endpoint.',
    dockerTerminalTitle: 'Docker & Compose',
    dockerTerminalCopy: `docker compose up -d\n# or directly:\ndocker run -d --name monomory -p 127.0.0.1:3300:3300 -v monomory_data:/data ghcr.io/monority/monomory:latest`,
    dockerComposeOut: 'monomory container running on http://127.0.0.1:3300 (/data volume)',
    dockerRunOut: 'ghcr.io/monority/monomory:latest started',
    desktopHint:
      'Native Tauri v2 + Rust desktop installer with no terminal needed: offline local store, 0-token file watcher, tiny footprint.',
    downloadMac: 'macOS (.dmg)',
    downloadWin: 'Windows (.exe)',
    downloadLinux: 'Linux (.AppImage)',
    desktopBuildNote: 'Or build from source with ',
    mcpTitle: 'Connect your AI tools (MCP)',
    mcpDesc: 'Minimal JSON-RPC 2.0 contract: host stdio or Bearer HTTP bridge inside Docker',
    mcpConfigTitle: 'MCP client configuration',
    mcpConfigDesc: 'Claude Code, Cursor, Windsurf, or Dockerized AI CLIs',
    mcpTabsAria: 'MCP configurations',
    tabStdio: 'MCP stdio (npx)',
    tabDockerBridge: 'Docker CLI bridge',
    stdioHint: 'Add this block to your Claude Code, Cursor, or Windsurf MCP settings:',
    dockerBridgeHint: 'Zero-dependency universal bridge (Node 18+) for Docker containers:',
    toolsCardTitle: '4 MCP tools · Native Rust target',
    toolsCardDesc: 'Minimal tool surface to keep token usage low and human review mandatory',
    toolListProjects: 'IDs, statuses, and counters without loading payloads',
    toolGetBrief: 'Compact token-capped context (~350 tok)',
    toolRecordDecision: 'Idempotent proposal queued for human validation',
    toolRecordQuestion: 'Open question linked to the active project',
    rustPrefix: 'Desktop binary ',
    rustColon: ': ',
    rustSuffixWatcher: ' (0-token watcher), ',
    rustRam: '~15 MB RAM',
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
    footerDesc: 'Local-first, offline, traceable project memory · SQLite WAL & JSON v1.',
    footerLegal: 'Local-first · Offline · Built with @monority/ui',
    footerBackTop: 'Back to top',
    footerProductTitle: 'Product',
    footerEcosystemTitle: 'Monority Ecosystem',
    footerPreviewLink: 'Interactive preview',
    themeLight: 'Light',
    themeDark: 'Dark',
    themeAria: 'Switch between light and dark theme',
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

  // Ensure only strict light or dark theme is active
  useEffect(() => {
    if (resolvedTheme !== 'light' && resolvedTheme !== 'dark') {
      setTheme(resolvedTheme === 'sand' ? 'light' : 'dark');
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
        darkTheme="dark"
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
  onOpenPreview,
}: {
  db: MemoryDatabase;
  locale: SiteLocale;
  onChangeLocale: (next: SiteLocale) => void;
  onOpenPreview: (targetSection?: 'project' | 'pipeline') => void;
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

  const npxCommands: TerminalCommandItem[] = useMemo(
    () => [
      { prompt: '$', command: 'npx monomory', output: t.npxAppOut, status: 'success' },
      { prompt: '$', command: 'npx monomory mcp', output: t.npxMcpOut, status: 'info' },
    ],
    [t.npxAppOut, t.npxMcpOut],
  );

  const dockerCommands: TerminalCommandItem[] = useMemo(
    () => [
      { prompt: '$', command: 'docker compose up -d', output: t.dockerComposeOut, status: 'success' },
      {
        prompt: '$',
        command: 'docker run -d -p 127.0.0.1:3300:3300 -v monomory_data:/data ghcr.io/monority/monomory:latest',
        output: t.dockerRunOut,
        status: 'info',
      },
    ],
    [t.dockerComposeOut, t.dockerRunOut],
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

  const footerColumns: readonly SiteFooterColumn[] = useMemo(
    () => [
      {
        title: t.footerProductTitle,
        links: [
          { label: t.navBrief, href: '#brief' },
          { label: t.navTokensFull, href: '#tokens' },
          { label: t.navInstall, href: '#install' },
          { label: t.navMcp, href: '#mcp' },
          { label: t.footerPreviewLink, href: '/app' },
        ],
      },
      {
        title: t.footerEcosystemTitle,
        links: [
          { label: 'monority.dev', href: 'https://monority.dev' },
          { label: 'ui.monority.dev', href: 'https://ui.monority.dev' },
          { label: 'design.monority.dev', href: 'https://design.monority.dev' },
          { label: 'companion.monority.dev', href: 'https://companion.monority.dev' },
          { label: 'GitHub', href: 'https://github.com/monority' },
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
      t.footerPreviewLink,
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
        </Topbar.Nav>

        <Topbar.Actions>
          <Topbar.Meta>
            <SitePreferences locale={locale} onChangeLocale={onChangeLocale} compact />
          </Topbar.Meta>
          <Button
            variant="primary"
            size="sm"
            iconTrailing={<IconChevronRight size={14} />}
            onClick={() => onOpenPreview('project')}
          >
            {t.openPreviewShort}
          </Button>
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
              <Button
                variant="primary"
                size="sm"
                fullWidth
                iconTrailing={<IconChevronRight size={14} />}
                onClick={() => onOpenPreview('project')}
              >
                {t.openInteractivePreview}
              </Button>
            </Stack>
          }
        >
          <Topbar.Link href="#brief">{t.navBrief}</Topbar.Link>
          <Topbar.Link href="#tokens">{t.navTokensFull}</Topbar.Link>
          <Topbar.Link href="#install">{t.navInstall}</Topbar.Link>
          <Topbar.Link href="#mcp">{t.navMcp}</Topbar.Link>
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
                  <Button
                    variant="primary"
                    size="lg"
                    iconTrailing={<IconChevronRight size={16} />}
                    onClick={() => onOpenPreview('project')}
                  >
                    {t.openPreview}
                  </Button>
                  <ButtonLink href="#install" variant="outline" size="lg">
                    {t.installCta}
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

          {/* 4. Install monomory — 3 Distribution Channels (npx CLI, Docker, Desktop Tauri) */}
          <Section id="install" variant="architectural" spacing="lg">
            <Section.Header layout="split">
              <Section.Title as="h2">{t.installTitle}</Section.Title>
              <Section.Description>{t.installDesc}</Section.Description>
            </Section.Header>

            <Section.Content>
              <Card padding="lg" variant="default">
                <Card.Content>
                  <Tabs
                    variant="flush"
                    defaultValue="npx"
                    size="sm"
                    aria-label={t.installTabsAria}
                  >
                    <Tabs.List>
                      <Tabs.Trigger value="npx">{t.installTabNpx}</Tabs.Trigger>
                      <Tabs.Trigger value="docker">{t.installTabDocker}</Tabs.Trigger>
                      <Tabs.Trigger value="desktop">{t.installTabDesktop}</Tabs.Trigger>
                    </Tabs.List>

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
                          copyValue={t.npxTerminalCopy}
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
                          copyValue={t.dockerTerminalCopy}
                          commands={dockerCommands}
                        />
                      </Stack>
                    </Tabs.Content>

                    <Tabs.Content value="desktop">
                      <Stack gap="md">
                        <Text size="sm" tone="muted">
                          {t.desktopHint}
                        </Text>
                        <Stack direction="horizontal" gap="sm" wrap>
                          <ButtonLink
                            href={RELEASES_URL}
                            target="_blank"
                            rel="noreferrer"
                            variant="primary"
                            size="md"
                            iconTrailing={<IconChevronRight size={14} />}
                          >
                            {t.downloadMac}
                          </ButtonLink>
                          <ButtonLink
                            href={RELEASES_URL}
                            target="_blank"
                            rel="noreferrer"
                            variant="outline"
                            size="md"
                            iconTrailing={<IconChevronRight size={14} />}
                          >
                            {t.downloadWin}
                          </ButtonLink>
                          <ButtonLink
                            href={RELEASES_URL}
                            target="_blank"
                            rel="noreferrer"
                            variant="outline"
                            size="md"
                            iconTrailing={<IconChevronRight size={14} />}
                          >
                            {t.downloadLinux}
                          </ButtonLink>
                        </Stack>
                        <Text size="xs" tone="muted">
                          {t.desktopBuildNote}
                          <Code size="xs">npm run tauri:build</Code>
                        </Text>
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
                      variant="flush"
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

                      <Text size="sm" tone="muted">
                        {t.rustPrefix}
                        <Text.Strong>Tauri v2 + Rust</Text.Strong>
                        {t.rustColon}
                        <Code size="xs">rusqlite (WAL)</Code>,{' '}
                        <Code size="xs">notify + sha2</Code>
                        {t.rustSuffixWatcher}
                        <Code size="xs">{t.rustRam}</Code>.
                      </Text>
                    </Stack>
                  </Card.Content>
                  <Card.Footer bordered>
                    <Button
                      variant="primary"
                      fullWidth
                      iconTrailing={<IconChevronRight size={15} />}
                      onClick={() => onOpenPreview('project')}
                    >
                      {t.openInteractivePreview}
                    </Button>
                  </Card.Footer>
                </Card>
              </Grid>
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
