# monomory

Local-first, offline, traceable project memory and minimal MCP bridge for your AI coding tools.

![Release](https://img.shields.io/badge/release-v1.0.0-09090b?style=flat-square)
![Node](https://img.shields.io/badge/node-22%2B-09090b?style=flat-square)
![Tauri](https://img.shields.io/badge/tauri-v2-09090b?style=flat-square)
![React](https://img.shields.io/badge/react-19-09090b?style=flat-square)
![TypeScript](https://img.shields.io/badge/typescript-5.8-09090b?style=flat-square)
![Design](https://img.shields.io/badge/design-ui.monority.dev-09090b?style=flat-square)

![monomory — Local Project Memory & MCP Bridge Showcase](docs/assets/monomory-showcase.jpg)

**monomory** keeps the memory of your software projects in one local SQLite file (`.monority/memory.sqlite`) so you stop re-explaining architecture choices, constraints, and open questions every time you start a new AI session. Scan Markdown and ADR files locally for **0 tokens**, feed Claude Code, Cursor, Windsurf, or Dockerized CLIs a capped **~350-token brief**, and review every AI proposal before it becomes project truth.

See [CHANGELOG.md](CHANGELOG.md) for the complete Release 1.0.0 notes.

## Features

- **Zero-Token Markdown & ADR Scanner** — Deterministic local parser extracts decisions, constraints, hypotheses, risks, and open questions from your Markdown files and `<!-- monority:decision -->` blocks without calling an LLM.
- **Compact MCP Brief (~350 tokens)** — Serves a token-capped project summary via `get_project_brief`, cutting session-start context from 15,000+ raw tokens down to a focused brief.
- **Human-in-the-Loop Governance** — AI tools never overwrite validated decisions silently. Every `record_decision` call enters a review queue as an idempotent proposal until you accept, edit, supersede, or reject it.
- **Immutable Source Provenance** — Original notes, excerpts, and uploaded Markdown documents are stored immutably with SHA-256 fingerprints and character-offset citations so you can always trace *why* a decision exists.
- **Host stdio & Docker HTTP MCP Bridge** — Connect local agents directly over stdio (`npx monomory mcp`) or connect CLI tools running inside Docker containers through a zero-dependency Node 18+ bridge (`MONOMORY_URL` + Bearer token).
- **Local SQLite WAL & Lossless JSON v1** — Powered by Node 22 built-in SQLite WAL mode with automatic migration from JSON v1, full export/import snapshots, and real-time multi-tab SSE updates.
- **Monority UI Interface** — Clean achromatic Light and Dark interface built exclusively with `@monority/ui` (`ui.monority.dev`), bilingual showcase website (FR/EN), and mobile-ready workspace.

## Quick Start

| Channel | Command / Download | Best For |
| --- | --- | --- |
| **npx CLI** | `npx monomory` | Fastest local setup (opens `http://127.0.0.1:3300`) |
| **MCP stdio** | `npx monomory mcp` | Claude Code, Cursor, Windsurf on host machine |
| **Docker** | `docker compose up -d` | Isolated local container with persistent `/data` volume |
| **Desktop (Tauri)** | [GitHub Releases](https://github.com/monority/monomory/releases/latest) | Native macOS (`.dmg`), Windows (`.exe`), and Linux (`.AppImage`) app |

### Connect an MCP Client (Claude Code, Cursor, Windsurf)

```json
{
  "mcpServers": {
    "monomory": {
      "command": "npx",
      "args": ["-y", "monomory", "mcp"]
    }
  }
}
```

### Exposed MCP Tools

| Tool | Purpose |
| --- | --- |
| `list_projects` | Returns project IDs, statuses, and counters without loading payloads |
| `get_project_brief` | Generates a token-capped Markdown brief (~350 tokens) for the active project |
| `record_decision` | Submits an idempotent decision proposal for human validation |
| `record_open_question` | Logs an unresolved question linked to the active project |

## Repository Structure

| Path | Role |
| --- | --- |
| `src/` | React 19 showcase website (`/`) and workspace application (`/app`) built with `@monority/ui` |
| `server/` | Local Express API, SQLite WAL / JSON v1 persistence, MCP JSON-RPC 2.0 router, and optional sync |
| `bin/` | Executable `monomory` CLI launcher (`app`, `mcp`, `site`) |
| `scripts/` | Local stdio MCP server (`monority-mcp.ts`) and Docker bridge utilities |
| `src-tauri/` | Tauri v2 + Rust desktop wrapper targeting macOS, Windows, and Linux installers |
| `docs/` | Architecture notes, ADRs, product specs, and showcase assets |
| `Dockerfile` / `docker-compose.yml` | Multi-stage Node 22 Alpine container setup with persistent SQLite volume |

## Development Commands

```bash
# Start dev server (showcase at / and workspace preview at /app)
npm run dev

# Run local app directly on http://127.0.0.1:3300 (.monority/memory.sqlite)
npm run app

# Run standalone showcase website on http://127.0.0.1:3301
npm run site

# Run local stdio MCP server
npm run mcp

# Type-check and production build (dist/)
npm run lint && npm run build

# Build Docker image locally
npm run docker:build

# Build native Tauri v2 desktop installer
npm run tauri:build
```

## Privacy & Security

- **100% Local & Offline by Default** — Your workspace lives in `.monority/memory.sqlite` on your machine. No account, no telemetry, and no required cloud service.
- **Loopback Binding** — Local server binds strictly to `127.0.0.1` by default.
- **Authenticated Docker Bridge** — Container-to-host HTTP MCP calls support constant-time Bearer token validation (`MONORITY_MCP_TOKEN`) and never mount your full repository.
- **No Silent AI Edits** — Proposals submitted over MCP stay separated from validated knowledge until you explicitly approve them.

## Tech Stack

- **Local Engine & CLI**: Node.js 22+, built-in `node:sqlite` (WAL), Express, JSON-RPC 2.0 MCP
- **Frontend & Showcase**: React 19, TypeScript 5.8, Vite 8, Tailwind CSS 4, Monority UI (`ui.monority.dev`)
- **Desktop Packaging**: Tauri v2, Rust
- **Containers & Hosting**: Multi-stage Docker Alpine, Vercel static deployment for `/` + `/app` preview

## License

Copyright © 2026 Monority. All Rights Reserved.

The compiled application is free for personal or internal professional use. Copying, modifying, reusing source code or visual assets, or redistributing without written permission is prohibited. See [LICENSE](LICENSE) for full terms.
