# monomory

Local-first, offline, traceable project memory and minimal MCP bridge for your AI coding tools.

![Release](https://img.shields.io/badge/release-v0.2.3-09090b?style=flat-square)
![Node](https://img.shields.io/badge/node-22.13%2B-09090b?style=flat-square)
![npm](https://img.shields.io/badge/npm-monomory-09090b?style=flat-square)
![Docker](https://img.shields.io/badge/docker-ready-09090b?style=flat-square)
![Design](https://img.shields.io/badge/design-ui.monority.dev-09090b?style=flat-square)

![monomory — Local Project Memory & MCP Bridge Showcase](docs/assets/monomory-showcase.jpg)

**monomory** keeps the memory of your software projects in one local SQLite file (`.monority/memory.sqlite`, or any path set via `--data` / `MONORITY_DATA_FILE`) so you stop re-explaining architecture choices, constraints, and open questions every time you start a new AI session. Launch in one command on **Windows, macOS, Linux, or Docker**, auto-connect Claude, Cursor, Windsurf, OpenCode, or Codex in one click, scan Markdown/ADR files for **0 tokens**, and review every AI proposal before it becomes project truth.

Try the static browser preview at **[momory.monority.dev](https://momory.monority.dev/)** *(showcase & offline `localStorage` demo — for persistent SQLite storage, 1-click AI setup, and the MCP backend, run `npx monomory` or `npx monomory docker-init` locally)* · See [CHANGELOG.md](CHANGELOG.md) for release notes.

## Features

- **Zero-Friction Start (`npx monomory`)** — Automatically finds a free local port (starting at `3300`), opens your browser on Windows/macOS/Linux, and welcomes beginners with a 3-step guided setup (Project → 0-token Markdown Scan → 1-Click AI Connect).
- **1-Click AI Client Auto-Setup (`npx monomory setup`)** — Auto-detects Claude Code, Claude Desktop, Cursor, Windsurf, OpenCode, and Codex across Windows, macOS, and Linux, creates a `.monomory.bak` backup before editing, and safely merges only the `monomory` MCP entry (with 1-click backup restore inside the app).
- **Turnkey Docker Kit (`npx monomory docker-init`)** — Generates a strong random Bearer secret (`secrets/monomory_mcp_token`, `0600`), the zero-dependency Node 18+ bridge (`monomory-mcp-bridge.mjs`), `mcp-docker.json`, and a `docker-compose.yml` working identically on Windows, macOS, and native Linux.
- **Self-Healing Diagnostics (`npx monomory doctor --fix`)** — Checks Node.js 22.13+ / SQLite WAL, storage directory permissions, port availability, Docker MCP token status, and AI client configs, automatically fixing common issues.
- **Zero-Token Markdown & ADR Scanner** — Deterministic local parser extracts decisions, constraints, hypotheses, risks, and open questions from your Markdown files and `<!-- monority:decision -->` blocks without calling an LLM.
- **Compact MCP Brief (~350 tokens) & Human-in-the-Loop Governance** — Serves a token-capped project summary via `get_project_brief`, while every `record_decision` call enters a review queue as an idempotent proposal until you approve it.
- **Monority UI Interface** — Clean achromatic Light and Dark interface built with `@monority/ui` (`ui.monority.dev`), bilingual showcase website (FR/EN), and mobile-ready workspace.

## Quick Start

Distributed as a pre-compiled, zero-source **npm** package (`monomory`) and Docker image. Requires **Node.js ≥ 22.13.0** (`engines.node`), which ships the stable built-in `node:sqlite`.

| Goal | Command | What It Does |
| --- | --- | --- |
| **Start App (Local)** | `npx monomory` | Picks a free port, starts SQLite WAL, and opens the browser |
| **Connect AI Tools** | `npx monomory setup` | Auto-detects & connects Claude, Cursor, Windsurf, OpenCode, Codex (with `.bak`) |
| **Turnkey Docker Kit** | `npx monomory docker-init` | Generates secret token, bridge script, `docker-compose.yml`, and `mcp-docker.json` |
| **Diagnose & Auto-Fix** | `npx monomory doctor --fix` | Checks Node, SQLite, ports, Docker MCP, and AI configs on Win/Mac/Linux |
| **MCP stdio Server** | `npx monomory mcp` | Starts the JSON-RPC 2.0 MCP server over stdio |
| **Export Docker Bridge** | `npx monomory print-bridge > monomory-mcp-bridge.mjs` | Outputs the standalone zero-dependency bridge script |
| **Custom DB Path** | `npx monomory --data ./data/memory.sqlite` | Persists SQLite in a custom folder |

### Connect an AI CLI Inside a Docker Container (Windows, macOS & Linux)

```bash
# 1. Generate secret token, standalone bridge, and universal docker-compose.yml
npx monomory docker-init

# 2. Start monomory with persistent /data volume and monomory_net network
docker compose up -d
```

Then point your containerized AI CLI (`Claude Code`, `Codex`, `OpenCode`, `pi`) to the generated `mcp-docker.json`:

```json
{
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
}
```

Verify from inside your container:

```bash
node /usr/local/bin/monomory-mcp-bridge.mjs --check
```

### Exposed MCP Tools

| Tool | Purpose |
| --- | --- |
| `list_projects` | Returns project IDs, statuses, and counters without loading payloads |
| `get_project_brief` | Generates a token-capped Markdown brief (~350 tokens) for the active project |
| `record_decision` | Submits an idempotent decision proposal for human validation |
| `record_open_question` | Logs an unresolved question linked to the active project |

## Build & Release (Private Maintainer Workflow)

```bash
# Install exact locked dependencies (single lockfile: package-lock.json)
npm ci

# Type-check, build frontend (no sourcemaps), and bundle minified CLI/server (dist/cli/*.mjs)
npm run lint && npm run build:dist

# Verify the zero-source npm tarball contents
npm pack --dry-run

# Publish compiled package to npm (ships only dist/, README.md, CHANGELOG.md, LICENSE)
npm publish --access public

# Build and run compiled zero-source Docker image locally
npm run docker:build
MONORITY_MCP_TOKEN="your-secret" docker compose up -d
```

- **Single lockfile**: `package-lock.json` is the only lockfile (CI and the Docker builder both run `npm ci`; `bun.lock` was removed).
- **Lean runtime image**: build-only tools (`vite`, `tsx`, `typescript`, `esbuild`, React/UI packages, Tailwind, type definitions) live in `devDependencies`. The builder runs `npm run build:dist && npm prune --omit=dev`, so the Docker runtime image only carries `express`, `dotenv`, `pg`, `@google/genai` and the compiled `dist/`.
- **Clean MCP stdio**: the launcher injects `--disable-warning=ExperimentalWarning` and `sqliteStore` filters the Node 22 SQLite `ExperimentalWarning` while loading `node:sqlite`, so stdout never carries anything except JSON-RPC frames.

## Future: standalone Memory binary via Node.js SEA (roadmap)

`dist/cli/monomory.mjs` is already a compiled single-file ESM entrypoint and can later be turned into a self-contained executable with **Node.js SEA** (Single Executable Applications): generate a blob from a small SEA config (`node --experimental-sea-config`), inject it into a copy of the `node` binary with `postject`, and ship the result as `monomory`. This would remove the Node.js runtime prerequisite for end users and also makes the binary usable as a Tauri `externalBin` sidecar for the desktop shell. Not implemented yet — npm and Docker remain the supported distributions.

## Privacy & Security

- **100% Local & Offline by Default** — Your workspace lives in `.monority/memory.sqlite` (or `/data/memory.sqlite` in Docker). No account, no telemetry, and no required cloud service.
- **Separated Loopback UI & Authenticated Docker MCP** — Local UI endpoints (`/api/local/*`) are strictly restricted to loopback (`127.0.0.1` / `localhost`) so you can review proposals in your browser while `/api/mcp` enforces constant-time Bearer token validation (`MONORITY_MCP_TOKEN` or `MONORITY_MCP_TOKEN_FILE`) for Docker containers.
- **No Silent AI Edits** — Proposals submitted over MCP stay separated from validated knowledge until you explicitly approve them.

## Tech Stack

- **Local Engine & CLI**: Node.js 22.13+, built-in `node:sqlite` (WAL), Express, JSON-RPC 2.0 MCP
- **Frontend & Showcase**: React 19, TypeScript 5.8, Vite 8, Tailwind CSS 4, Monority UI (`ui.monority.dev`)
- **Distribution**: Pre-compiled npm CLI (`dist/cli/*.mjs`) & multi-stage Alpine Docker image

## License

Copyright © 2026 Monority. All Rights Reserved.

The compiled application is free for personal or internal professional use. Copying, modifying, reusing source code or visual assets, or redistributing without written permission is prohibited. See [LICENSE](LICENSE) for full terms.
