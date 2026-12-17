import React, { useEffect, useMemo } from 'react';
import { Button } from '@monority/ui/button';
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

const MCP_STDIO_CONFIG = `{
  "mcpServers": {
    "monomory": {
      "command": "npm",
      "args": ["run", "mcp"]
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
    navMcp: 'MCP & Docker',
    navLocal: 'Local & Rust',
    openPreview: 'Ouvrir la preview',
    openPreviewShort: 'Preview',
    openInteractivePreview: 'Ouvrir la preview interactive',
    testMcp: 'Tester le MCP',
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
    mcpTitle: 'Intégration locale & MCP',
    mcpDesc:
      'Stockage SQLite WAL local, pont stdio ou Docker, contrat prêt pour Rust / Tauri',
    localCardTitle: 'Lancer en local & brancher vos IA',
    localCardDesc: 'Base SQLite WAL (.monority/memory.sqlite) · stdio hôte ou pont Docker',
    tabsAria: 'Configurations de lancement',
    tabLocal: 'Local (:3300)',
    tabStdio: 'MCP stdio',
    tabDocker: 'Docker CLI',
    terminalTitle: 'Terminal local',
    terminalCopy: `npm install\nnpm run app   # App locale -> http://127.0.0.1:3300 (.monority/memory.sqlite)\nnpm run site  # Site vitrine -> http://127.0.0.1:3301`,
    terminalAppOut: 'http://127.0.0.1:3300 · SQLite WAL (.monority/memory.sqlite)',
    terminalSiteOut: 'http://127.0.0.1:3301 · Site vitrine @monority/ui',
    stdioHint: 'Claude Code, Cursor ou Windsurf sur la machine hôte :',
    dockerHint: 'Pont universel sans dépendance (Node 18+) pour conteneurs Docker :',
    toolsCardTitle: '4 outils MCP · Cible native Rust / Tauri',
    toolsCardDesc:
      'Contrat JSON-RPC 2.0 identique du moteur local Node 22 au binaire natif',
    toolListProjects: 'IDs, statuts et compteurs sans charger le contenu',
    toolGetBrief: 'Contexte compact plafonné en tokens (~350 tok)',
    toolRecordDecision: 'Proposition idempotente soumise à validation humaine',
    toolRecordQuestion: 'Point à trancher relié au projet actif',
    rustPrefix: 'Même contrat prêt pour un binaire natif ',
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
    navMcp: 'MCP & Docker',
    navLocal: 'Local & Rust',
    openPreview: 'Open preview',
    openPreviewShort: 'Preview',
    openInteractivePreview: 'Open interactive preview',
    testMcp: 'Try MCP',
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
    mcpTitle: 'Local setup & MCP',
    mcpDesc:
      'Local SQLite WAL storage, stdio or Docker bridge, contract ready for Rust / Tauri',
    localCardTitle: 'Run locally & connect your AI tools',
    localCardDesc: 'SQLite WAL database (.monority/memory.sqlite) · host stdio or Docker bridge',
    tabsAria: 'Launch configurations',
    tabLocal: 'Local (:3300)',
    tabStdio: 'MCP stdio',
    tabDocker: 'Docker CLI',
    terminalTitle: 'Local terminal',
    terminalCopy: `npm install\nnpm run app   # Local app -> http://127.0.0.1:3300 (.monority/memory.sqlite)\nnpm run site  # Showcase site -> http://127.0.0.1:3301`,
    terminalAppOut: 'http://127.0.0.1:3300 · SQLite WAL (.monority/memory.sqlite)',
    terminalSiteOut: 'http://127.0.0.1:3301 · @monority/ui showcase site',
    stdioHint: 'Claude Code, Cursor, or Windsurf on the host machine:',
    dockerHint: 'Zero-dependency universal bridge (Node 18+) for Docker containers:',
    toolsCardTitle: '4 MCP tools · Native Rust / Tauri target',
    toolsCardDesc:
      'Identical JSON-RPC 2.0 contract from the local Node 22 engine to the native binary',
    toolListProjects: 'IDs, statuses, and counters without loading payloads',
    toolGetBrief: 'Compact token-capped context (~350 tok)',
    toolRecordDecision: 'Idempotent proposal queued for human validation',
    toolRecordQuestion: 'Open question linked to the active project',
    rustPrefix: 'Same contract ready for a native ',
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
}: {
  locale: SiteLocale;
  onChangeLocale: (next: SiteLocale) => void;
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
    <Stack direction="horizontal" align="center" gap="sm" wrap>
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
        variant="segmented"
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

  const terminalCommands: TerminalCommandItem[] = useMemo(
    () => [
      { prompt: '$', command: 'npm install' },
      { prompt: '$', command: 'npm run app', output: t.terminalAppOut, status: 'success' },
      { prompt: '$', command: 'npm run site', output: t.terminalSiteOut, status: 'info' },
    ],
    [t.terminalAppOut, t.terminalSiteOut],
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
      t.navMcp,
      t.footerPreviewLink,
    ],
  );

  return (
    <>
      <SkipLink href="#top">{t.skipLink}</SkipLink>

      {/* Aligned xl Topbar with single hairline bottom divider */}
      <Topbar contained="xl" scrollBehavior="glass" variant="default" size="md">
        <Topbar.Brand href="#top">
          <MonomoryMark size={24} tokenThemed />
          <span>monomory</span>
        </Topbar.Brand>

        <Topbar.Nav aria-label={t.navAria}>
          <Topbar.Link href="#brief">{t.navBrief}</Topbar.Link>
          <Topbar.Link href="#tokens">{t.navTokens}</Topbar.Link>
          <Topbar.Link href="#mcp">{t.navMcp}</Topbar.Link>
          <Topbar.Link href="#local">{t.navLocal}</Topbar.Link>
        </Topbar.Nav>

        <Topbar.Meta>
          <SitePreferences locale={locale} onChangeLocale={onChangeLocale} />
        </Topbar.Meta>

        <Topbar.Actions>
          <Button
            variant="primary"
            size="sm"
            iconTrailing={<IconChevronRight size={14} />}
            onClick={() => onOpenPreview('project')}
          >
            {t.openPreview}
          </Button>
          <Topbar.MenuToggle openLabel={t.menuOpen} closeLabel={t.menuClose} />
        </Topbar.Actions>

        <Topbar.MobileMenu
          mode="sheet"
          title="monomory"
          description={t.mobileDesc}
          closeLabel={t.menuClose}
          footer={
            <Stack direction="horizontal" align="center" justify="between" gap="sm" fullWidth wrap>
              <SitePreferences locale={locale} onChangeLocale={onChangeLocale} />
              <Button
                variant="primary"
                size="sm"
                iconTrailing={<IconChevronRight size={14} />}
                onClick={() => onOpenPreview('project')}
              >
                {t.openPreviewShort}
              </Button>
            </Stack>
          }
        >
          <Topbar.Link href="#brief">{t.navBrief}</Topbar.Link>
          <Topbar.Link href="#tokens">{t.navTokensFull}</Topbar.Link>
          <Topbar.Link href="#mcp">{t.navMcp}</Topbar.Link>
          <Topbar.Link href="#local">{t.navLocal}</Topbar.Link>
        </Topbar.MobileMenu>
      </Topbar>

      <Container size="xl">
        <main id="top">
          {/* Hero — Proposition & Unified Segmented Metric Strip */}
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
                  <Button
                    variant="outline"
                    size="lg"
                    onClick={() => onOpenPreview('pipeline')}
                  >
                    {t.testMcp}
                  </Button>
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

          {/* Live MCP Brief Output — Single Clean Frame */}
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

          {/* Direct Token Benchmark */}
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

          {/* Local Launch, MCP stdio / Docker + 4 MCP Tools & Rust/Tauri Target */}
          <Section id="mcp" variant="architectural" spacing="lg">
            <Section.Header layout="split">
              <Section.Title as="h2">{t.mcpTitle}</Section.Title>
              <Section.Description>{t.mcpDesc}</Section.Description>
            </Section.Header>

            <Section.Content>
              <Grid columns={2} gap="lg">
                <Card id="local" padding="lg" variant="default">
                  <Card.Header title={t.localCardTitle} description={t.localCardDesc} />
                  <Card.Content>
                    <Tabs
                      variant="flush"
                      defaultValue="local"
                      size="sm"
                      aria-label={t.tabsAria}
                    >
                      <Tabs.List>
                        <Tabs.Trigger value="local">{t.tabLocal}</Tabs.Trigger>
                        <Tabs.Trigger value="stdio">{t.tabStdio}</Tabs.Trigger>
                        <Tabs.Trigger value="docker">{t.tabDocker}</Tabs.Trigger>
                      </Tabs.List>

                      <Tabs.Content value="local">
                        <Terminal
                          variant="flat"
                          title={t.terminalTitle}
                          controls={false}
                          copyable
                          copyValue={t.terminalCopy}
                          commands={terminalCommands}
                        />
                      </Tabs.Content>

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
                            {t.dockerHint}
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
                        orientation="horizontal"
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
