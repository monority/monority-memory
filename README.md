# monomory

![Release](https://img.shields.io/badge/release-v0.2.16-09090b?style=flat-square)
![Node](https://img.shields.io/badge/node-22.13%2B-09090b?style=flat-square)
![npm](https://img.shields.io/badge/npm-monomory-09090b?style=flat-square)
![Docker](https://img.shields.io/badge/docker-ready-09090b?style=flat-square)
![Design](https://img.shields.io/badge/design-ui.monority.dev-09090b?style=flat-square)

Local-first, offline, traceable project memory and MCP bridge for your AI coding tools.

**monomory** keeps your project memory (decisions, constraints, open questions, sources, documents) in one local SQLite file — `~/.monority/memory.sqlite` by default, or any path set with `--data` / `MONORITY_DATA_FILE` / `MONORITY_DATA_DIR`. Your AI tools read a compact, token-capped brief through MCP, and every proposal lands in a review queue until you approve it.

- Website: **[mory.monority.dev](https://mory.monority.dev/)** · UI library: **[ui.monority.dev](https://ui.monority.dev/)** · Changelog: [CHANGELOG.md](CHANGELOG.md)

## Features

- **Zero-action start (`npx monomory`)** — starts the local app (free port starting at 3300, opens the browser), auto-connects every detected AI client (Claude Code, Claude Desktop, Cursor, Windsurf, OpenCode, Codex CLI) with a `.monomory.bak` backup, installs a silent login autostart, and reuses an already running instance instead of spawning a duplicate.
- **Portable Windows installer (`install-monomory.ps1`)** — no Node.js required and no admin rights: downloads a SHA-256 verified portable Node 22 runtime into `%LOCALAPPDATA%\monomory`, installs monomory, writes the `monomory.cmd` shim and a double-click `Monomory.cmd` launcher, updates the user PATH, runs client auto-setup + autostart, and provides `-SelfTest` for an automated PASS/FAIL report (`Monomory-Setup.cmd`).
- **Turnkey Docker kit (`npx monomory docker-init [--up]`)** — official image `monority/monomory:latest` (amd64 + arm64) with persistent `/data` volume. `docker-init` generates a 0600 Bearer secret (`secrets/monomory_mcp_token`), the zero-dependency stdio→HTTP bridge (`monomory-docker-mcp-bridge.mjs`), `mcp-docker.json`, and a ready `docker-compose.yml`; `--up` starts it and waits for `/api/health`.
- **MCP server** — HTTP endpoint `/api/mcp` (Bearer token) and stdio command `monomory mcp`, exposing 4 tools: `list_projects`, `get_project_brief` (token-capped), `record_decision`, `record_open_question`.
- **Human-in-the-loop review** — every `record_decision` is an idempotent proposal; nothing becomes project truth until you approve it. Legacy `monomory` entries can be restored from `.monomory.bak`.
- **Zero-token Markdown & ADR scanner** — deterministic local parser extracts decisions, constraints, hypotheses, risks, and open questions from Markdown/ADR files and `<!-- monority:decision -->` blocks without any LLM call. Optional Gemini-powered features (semantic search, extraction, audit) are only enabled when `GEMINI_API_KEY` is configured.
- **Self-healing diagnostics (`npx monomory doctor [--fix]`)** — checks Node/SQLite WAL, storage permissions, port, Docker MCP token, autostart and AI client configs; `--fix` repairs what can be.
- **Two themes, design system only** — the UI is built exclusively with components from `@monority/ui` (no raw HTML controls), modular CSS imports (`core.css`, `themes/oled.css`, `utilities.css`, `recipes/*.css`), and exactly two themes: **Light** and **Black** (`light` / `oled`).

## Quick Start

Requires **Node.js >= 22.13.0** (built-in `node:sqlite`).

```bash
npx -y monomory
```

Then open <http://127.0.0.1:3300/app>. That single command: starts the app, hydrates from `~/.monority/memory.sqlite`, connects detected AI clients, installs login autostart (skip with `MONOMORY_NO_AUTOSTART=1`; skip client setup with `MONOMORY_NO_AUTO_SETUP=1`), and opens the browser.

**Windows without Node** — run `Monomory-Setup.cmd` (wraps `install-monomory.ps1 -SelfTest`); files land in `%LOCALAPPDATA%\monomory`, launch later with the generated `Monomory.cmd`.

## CLI

| Command | Description |
|---|---|
| `monomory [--port 3300] [--host 127.0.0.1] [--data <path>] [--no-open]` | Start the local app (also connects AI clients and installs autostart on first run) |
| `monomory setup [--client <id>]` | Connect AI clients explicitly (IDs: `claude-code`, `claude-desktop`, `cursor`, `windsurf`, `opencode`, `codex`) |
| `monomory doctor [--fix] [--port]` | Diagnose and repair the local install |
| `monomory autostart [--install\|--remove\|--status]` | Manage the login launcher (Windows Startup VBS, macOS LaunchAgent, Linux XDG autostart) |
| `monomory docker-init [--dir <d>] [--port] [--name] [--up]` | Generate the Docker kit, optionally start it and open the browser |
| `monomory print-bridge` / `monomory bridge --check` | Export the stdio→HTTP bridge / test it against a running instance |
| `monomory mcp` | Stdio MCP server (used by AI clients) |

Environment variables: `MONORITY_DATA_FILE` (SQLite file), `MONORITY_DATA_DIR` (store directory), `MONORITY_MCP_TOKEN` / `MONORITY_MCP_TOKEN_FILE` (Bearer auth for `/api/mcp`), `MONOMORY_PORT`, `MONOMORY_BIND_HOST`, `MONOMORY_NO_AUTO_SETUP`, `MONOMORY_NO_AUTOSTART`, `GEMINI_API_KEY` (optional).

## MCP Tools

| Tool | Purpose |
|---|---|
| `list_projects` | List local projects (id, name, counts) |
| `get_project_brief` | Compact, token-capped project brief |
| `record_decision` | Submit a decision proposal (review queue, idempotent) |
| `record_open_question` | Submit an open question (review queue, idempotent) |

## Docker

```bash
docker pull monority/monomory:latest
docker run -d --name monomory -p 127.0.0.1:3300:3300 -v monomory_data:/data monority/monomory:latest
```

Or generate the full kit (secret, bridge, compose with AI-agent example) and start it:

```bash
npx monomory docker-init --dir ./monomory-kit --up
```

## Development

```bash
npm ci
npm run dev        # Vite + Express dev server
npm run lint       # TypeScript checks
npm run build      # App only -> dist/ (app.html + PWA)
npm run build:site # Marketing site only -> dist-site/ (no PWA)
npm run build:dist # App + compiled CLI bundles -> dist/cli/*.mjs
```

`@monority/ui` (>= 1.2.1) provides the component library and modular CSS (`core.css`, `themes/*.css`, `recipes/*.css`).

**Project layout**

- `src/` — React app (views, hooks, domain logic, local storage repository); `src/index.css` + `src/site.css` import `src/ui.css` (modular `@monority/ui` CSS).
- `server.ts` + `server/` — local Express server (SQLite store, MCP route, local state bridge + SSE, security guards/headers, optional Gemini AI routes).
- `bin/monomory.mjs` — CLI entrypoint (app launch, setup, doctor, autostart, docker-init, bridge, mcp).
- `scripts/` — build pipeline (`build-dist.mjs`), MCP stdio entry (`monomory-mcp.ts`), dev verification helpers.

## License

See [LICENSE](LICENSE).
