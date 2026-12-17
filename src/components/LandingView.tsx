import React, { useMemo } from 'react';
import { Button } from '@monority/ui/button';
import { Card } from '@monority/ui/card';
import { Code } from '@monority/ui/code';
import { Container } from '@monority/ui/container';
import { CopyButton } from '@monority/ui/copy-button';
import { DataList, type DataListItem } from '@monority/ui/data-list';
import { Divider } from '@monority/ui/divider';
import { Grid } from '@monority/ui/grid';
import { IconChevronRight } from '@monority/ui/icons';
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
import { buildCompactProjectBrief } from '../domain/lowTokenPipeline';
import type { MemoryDatabase } from '../domain/types';
import { MonomoryMark } from './MonomoryMark';

const LOCAL_CMD_COPY = `npm install
npm run app   # App locale -> http://127.0.0.1:3300 (.monority/memory.sqlite)
npm run site  # Site vitrine -> http://127.0.0.1:3301`;

const LOCAL_TERMINAL_COMMANDS: TerminalCommandItem[] = [
  {
    prompt: '$',
    command: 'npm install',
  },
  {
    prompt: '$',
    command: 'npm run app',
    output: 'http://127.0.0.1:3300 · SQLite WAL (.monority/memory.sqlite)',
    status: 'success',
  },
  {
    prompt: '$',
    command: 'npm run site',
    output: 'http://127.0.0.1:3301 · Site vitrine @monority/ui',
    status: 'info',
  },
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

const MCP_TOOLS_ITEMS: DataListItem[] = [
  {
    key: 'list_projects',
    label: <Code size="xs">list_projects</Code>,
    value: 'IDs, statuts et compteurs sans charger le contenu',
  },
  {
    key: 'get_project_brief',
    label: <Code size="xs">get_project_brief</Code>,
    value: 'Contexte compact plafonné en tokens (~350 tok)',
  },
  {
    key: 'record_decision',
    label: <Code size="xs">record_decision</Code>,
    value: 'Proposition idempotente soumise à validation humaine',
  },
  {
    key: 'record_open_question',
    label: <Code size="xs">record_open_question</Code>,
    value: 'Point à trancher relié au projet actif',
  },
];

const FOOTER_COLUMNS: readonly SiteFooterColumn[] = [
  {
    title: 'Produit',
    links: [
      { label: 'Aperçu du brief', href: '#brief' },
      { label: 'Budget tokens', href: '#tokens' },
      { label: 'MCP & Docker', href: '#mcp' },
      { label: 'Preview interactive', href: '/app' },
    ],
  },
  {
    title: 'Écosystème Monority',
    links: [
      { label: 'monority.dev', href: 'https://monority.dev' },
      { label: 'ui.monority.dev', href: 'https://ui.monority.dev' },
      { label: 'design.monority.dev', href: 'https://design.monority.dev' },
      { label: 'companion.monority.dev', href: 'https://companion.monority.dev' },
      { label: 'GitHub', href: 'https://github.com/monority' },
    ],
  },
];

export function LandingView({
  db,
  onOpenPreview,
}: {
  db: MemoryDatabase;
  onOpenPreview: (targetSection?: 'project' | 'pipeline') => void;
}) {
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
    liveBrief?.brief_markdown ??
    '# Brief Projet\n- Décisions validées actives\n- Contraintes & questions ouvertes';

  return (
    <>
      <SkipLink href="#top">Aller au contenu</SkipLink>

      {/* 3-Zone Topbar exclusively from @monority/ui */}
      <Topbar contained="lg" scrollBehavior="glass" variant="default" size="md">
        <Topbar.Brand href="#top">
          <Topbar.BrandMark>
            <MonomoryMark size={22} tokenThemed />
          </Topbar.BrandMark>
          <span>monomory</span>
        </Topbar.Brand>

        <Topbar.Nav aria-label="Navigation principale">
          <Topbar.Link href="#brief">Brief MCP</Topbar.Link>
          <Topbar.Link href="#tokens">Tokens</Topbar.Link>
          <Topbar.Link href="#mcp">MCP & Docker</Topbar.Link>
          <Topbar.Link href="#local">Local & Rust</Topbar.Link>
        </Topbar.Nav>

        <Topbar.Actions>
          <Button
            variant="primary"
            size="sm"
            iconTrailing={<IconChevronRight size={14} />}
            onClick={() => onOpenPreview('project')}
          >
            Ouvrir la preview
          </Button>
          <Topbar.MenuToggle openLabel="Ouvrir le menu" closeLabel="Fermer le menu" />
        </Topbar.Actions>

        <Topbar.MobileMenu
          mode="sheet"
          title="monomory"
          description="Mémoire projet locale pour vos IA"
          closeLabel="Fermer le menu"
          footer={
            <Stack direction="horizontal" align="center" justify="between" gap="sm" fullWidth>
              <ThemeToggle
                variant="segmented"
                size="sm"
                lightLabel="Clair"
                darkLabel="Sombre"
                ariaLabel="Changer le thème"
              />
              <Button
                variant="primary"
                size="sm"
                iconTrailing={<IconChevronRight size={14} />}
                onClick={() => onOpenPreview('project')}
              >
                Preview
              </Button>
            </Stack>
          }
        >
          <Topbar.Link href="#brief">Brief MCP</Topbar.Link>
          <Topbar.Link href="#tokens">Budget tokens</Topbar.Link>
          <Topbar.Link href="#mcp">MCP & Docker</Topbar.Link>
          <Topbar.Link href="#local">Local & Rust</Topbar.Link>
        </Topbar.MobileMenu>
      </Topbar>

      <Container size="lg">
        <main id="top">
          {/* Hero — Proposition & Quantified Metrics */}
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
                  Mémoire projet locale pour vos IA. Décisions tracées, scan Markdown à 0 token et
                  pont MCP minimal.
                </Text>

                <Stack direction="horizontal" gap="sm" wrap>
                  <Button
                    variant="primary"
                    size="lg"
                    iconTrailing={<IconChevronRight size={16} />}
                    onClick={() => onOpenPreview('project')}
                  >
                    Ouvrir la preview
                  </Button>
                  <Button
                    variant="outline"
                    size="lg"
                    onClick={() => onOpenPreview('pipeline')}
                  >
                    Tester le MCP
                  </Button>
                </Stack>
              </Stack>

              <MetricGrid columns={3} variant="segmented" gap="none">
                <StatCard
                  label="Scan docs & ADR"
                  value="0 tok"
                  description="Extraction Markdown déterministe locale"
                />
                <StatCard
                  label="Brief MCP complet"
                  value={`~${liveBrief?.brief_tokens ?? 350} tok`}
                  description={
                    liveBrief
                      ? `−${liveBrief.reduction_percent} % face aux docs bruts`
                      : 'Contexte plafonné en début de session'
                  }
                />
                <StatCard
                  label="Push décision IA"
                  value="~80 tok"
                  description="Proposition idempotente à valider"
                />
              </MetricGrid>
            </Stack>
          </Section>

          {/* Live MCP Brief Output Specimen */}
          <Section id="brief" spacing="md">
            <Card padding="none" variant="default">
              <Card.Header
                bordered
                title={<Code tone="neutral">mcp → get_project_brief</Code>}
                description={
                  liveBrief
                    ? `~${liveBrief.brief_tokens} tok · −${liveBrief.reduction_percent} % vs docs bruts`
                    : 'Sortie compacte plafonnée générée en direct'
                }
                actions={
                  <CopyButton
                    value={briefMarkdown}
                    label="Copier"
                    copiedLabel="Copié"
                    size="sm"
                    variant="subtle"
                  />
                }
              />
              <Card.Content>
                <PreCode language="markdown" size="sm" wrap copyable={false}>
                  {briefMarkdown}
                </PreCode>
              </Card.Content>
            </Card>
          </Section>

          {/* Direct Token Benchmark Table */}
          <Section id="tokens" spacing="lg" variant="bordered">
            <Section.Header layout="split">
              <Section.Title as="h2">Budget tokens</Section.Title>
              <Section.Description>
                Validation humaine obligatoire · zéro écrasement silencieux
              </Section.Description>
            </Section.Header>

            <Section.Content>
              <Table bordered size="md" aria-label="Comparatif du budget tokens">
                <Table.Header>
                  <Table.Row>
                    <Table.Head>Action</Table.Head>
                    <Table.Head>Sans monomory</Table.Head>
                    <Table.Head>Avec monomory</Table.Head>
                  </Table.Row>
                </Table.Header>
                <Table.Body>
                  <Table.Row>
                    <Table.Cell>
                      <Text.Strong>Contexte début de session</Text.Strong>
                    </Table.Cell>
                    <Table.Cell>
                      <Text tone="muted">15 000+ tok</Text>
                    </Table.Cell>
                    <Table.Cell>
                      <Code tone="success">~350 tok</Code>
                    </Table.Cell>
                  </Table.Row>
                  <Table.Row>
                    <Table.Cell>
                      <Text.Strong>Extraction depuis docs / ADR</Text.Strong>
                    </Table.Cell>
                    <Table.Cell>
                      <Text tone="muted">Re-parsing LLM</Text>
                    </Table.Cell>
                    <Table.Cell>
                      <Code tone="success">0 tok (déterministe)</Code>
                    </Table.Cell>
                  </Table.Row>
                  <Table.Row>
                    <Table.Cell>
                      <Text.Strong>Enregistrer une décision</Text.Strong>
                    </Table.Cell>
                    <Table.Cell>
                      <Text tone="muted">Copier-coller manuel</Text>
                    </Table.Cell>
                    <Table.Cell>
                      <Code tone="success">~80 tok (MCP)</Code>
                    </Table.Cell>
                  </Table.Row>
                  <Table.Row>
                    <Table.Cell>
                      <Text.Strong>CLI IA dans Docker</Text.Strong>
                    </Table.Cell>
                    <Table.Cell>
                      <Text tone="muted">Montage complet du repo</Text>
                    </Table.Cell>
                    <Table.Cell>
                      <Code tone="success">Pont HTTP + Bearer</Code>
                    </Table.Cell>
                  </Table.Row>
                </Table.Body>
              </Table>
            </Section.Content>
          </Section>

          {/* Local Launch, MCP stdio / Docker + 4 MCP Tools & Rust/Tauri Target */}
          <Section id="mcp" spacing="lg" variant="bordered">
            <Grid columns={2} gap="lg">
              <Card id="local" padding="lg" variant="default">
                <Card.Header
                  title="Lancer en local & brancher vos IA"
                  description="Stockage SQLite WAL local (.monority/memory.sqlite) · MCP stdio ou conteneur Docker"
                />
                <Card.Content>
                  <Tabs defaultValue="local" size="sm" aria-label="Configurations de lancement">
                    <Tabs.List>
                      <Tabs.Trigger value="local">Local (:3300)</Tabs.Trigger>
                      <Tabs.Trigger value="stdio">MCP stdio</Tabs.Trigger>
                      <Tabs.Trigger value="docker">Docker CLI</Tabs.Trigger>
                    </Tabs.List>

                    <Tabs.Content value="local">
                      <Terminal
                        title="Terminal local"
                        controls={false}
                        copyable
                        copyValue={LOCAL_CMD_COPY}
                        commands={LOCAL_TERMINAL_COMMANDS}
                      />
                    </Tabs.Content>

                    <Tabs.Content value="stdio">
                      <Stack gap="xs">
                        <Text size="xs" tone="muted">
                          Claude Code, Cursor ou Windsurf sur la machine hôte :
                        </Text>
                        <PreCode language="json" size="sm" copyable copyValue={MCP_STDIO_CONFIG}>
                          {MCP_STDIO_CONFIG}
                        </PreCode>
                      </Stack>
                    </Tabs.Content>

                    <Tabs.Content value="docker">
                      <Stack gap="xs">
                        <Text size="xs" tone="muted">
                          Pont universel sans dépendance (Node 18+) pour conteneurs Docker :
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
                <Card.Header
                  title="4 outils MCP · Cible native Rust / Tauri"
                  description="Contrat JSON-RPC 2.0 identique du moteur local Node 22 au binaire natif"
                />
                <Card.Content>
                  <Stack gap="md">
                    <DataList
                      divided
                      size="sm"
                      orientation="horizontal"
                      items={MCP_TOOLS_ITEMS}
                    />

                    <Divider />

                    <Text size="sm" tone="muted">
                      Même contrat prêt pour un binaire natif{' '}
                      <Text.Strong>Tauri v2 + Rust</Text.Strong> :{' '}
                      <Code size="xs">rusqlite (WAL)</Code>,{' '}
                      <Code size="xs">notify + sha2</Code> (watcher 0 token),{' '}
                      <Code size="xs">~15 Mo RAM</Code>.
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
                    Ouvrir la preview interactive
                  </Button>
                </Card.Footer>
              </Card>
            </Grid>
          </Section>
        </main>
      </Container>

      {/* Structured Footer exclusively from @monority/ui */}
      <SiteFooter
        brand={
          <Stack direction="horizontal" align="center" gap="xs">
            <MonomoryMark size={18} tokenThemed />
            <Text.Strong>monomory</Text.Strong>
          </Stack>
        }
        description="Mémoire projet locale, hors ligne et traçable · SQLite WAL & JSON v1."
        columns={FOOTER_COLUMNS}
        legal="Local-first · Hors ligne · Construit avec @monority/ui"
        meta={
          <ThemeToggle
            variant="segmented"
            size="sm"
            lightLabel="Clair"
            darkLabel="Sombre"
            ariaLabel="Changer le thème"
          />
        }
        backToTop={{ label: 'Haut de page', href: '#top' }}
      />
    </>
  );
}
