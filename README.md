# monomory

![Release](https://img.shields.io/badge/release-v0.2.16-09090b?style=flat-square)
![Node](https://img.shields.io/badge/node-22.13%2B-09090b?style=flat-square)
![npm](https://img.shields.io/badge/npm-monomory-09090b?style=flat-square)
![Docker](https://img.shields.io/badge/docker-amd64%20%7C%20arm64-09090b?style=flat-square)
![Design](https://img.shields.io/badge/design-ui.monority.dev-09090b?style=flat-square)

**Local-first, offline, traceable project memory and MCP bridge for your AI coding tools.**

`monomory` stores your project decisions, constraints, open questions, sources, and documents in a single local SQLite WAL database (`~/.monority/memory.sqlite`). Your AI tools read a compact, token-capped brief (~350 tokens instead of 15,000+) via MCP, and every AI proposal lands in a human review queue before becoming project truth.

- **Website**: [mory.monority.dev](https://mory.monority.dev/)
- **Changelog**: [mory.monority.dev/#changelog](https://mory.monority.dev/#changelog)
- **Design System**: [ui.monority.dev](https://ui.monority.dev/)

---

## One-Line Install (Recommended)

No Node.js prerequisite, no admin rights, nothing to clone:

```bash
# macOS / Linux
curl -fsSL https://mory.monority.dev/install.sh | sh
```

```powershell
# Windows (PowerShell)
irm https://mory.monority.dev/install.ps1 | iex
```

Both scripts automatically detect Node.js >= 22.13 (or download a SHA-256 verified portable Node 22 runtime privately), install `monomory`, add it to your user `PATH`, connect detected AI tools with `.monomory.bak` backups, configure login autostart, and open `http://127.0.0.1:3300`.

### Already on Node.js 22.13+?

```bash
npx -y monomory
```

### Turnkey Docker Kit (Optional — for Containerized AI Agents)

```bash
# macOS / Linux (no Node prerequisite)
curl -fsSL https://mory.monority.dev/install.sh | sh -s -- --docker
```

```powershell
# Windows (PowerShell)
$env:MONOMORY_MODE='docker'; irm https://mory.monority.dev/install.ps1 | iex
```

*(Or with Node 22+ already installed: `npx -y monomory docker-init --up`.)*

Generates a `0600` Bearer secret (`secrets/monomory_mcp_token`), the zero-dependency stdio-to-HTTP bridge (`monomory-mcp-bridge.mjs`), `mcp-docker.json`, and `docker-compose.yml`, then starts the container with persistent `/data` volume and waits for `/api/health`.

> **Installer flags**: `install.sh` supports `--local` (default), `--docker`, `--port <N>`, `--dir <dir>`, `--no-autostart`, `--no-setup`, and `--no-open`. On Windows, configure the same options via `$env:MONOMORY_MODE`, `$env:MONOMORY_PORT`, `$env:MONOMORY_DOCKER_DIR`, `$env:MONOMORY_NO_AUTOSTART`, `$env:MONOMORY_NO_SETUP`, and `$env:MONOMORY_NO_OPEN`.

---

## Token Budget

| Action | Without monomory | With monomory |
|---|---|---|
| Session start context | 15,000+ tokens | **~350 tokens** (`get_project_brief`) |
| Extract from Markdown / ADRs | LLM re-parsing | **0 tokens** (deterministic local parser) |
| Record a decision | Manual copy-paste | **~80 tokens** (idempotent MCP proposal) |
| AI CLI inside Docker | Full repo mount | **HTTP bridge + Bearer secret** |

---

## Key Features

- **Automatic AI client wiring (6 clients)** — auto-detects and connects **Claude Code**, **Claude Desktop**, **Cursor**, **Windsurf**, **OpenCode**, and **Codex CLI** (JSON & TOML), always creating a `.monomory.bak` backup with 1-click restore.
- **Human-in-the-loop review** — every `record_decision` and `record_open_question` call is idempotent and queued for human approval; AI agents never silently overwrite project truth.
- **Zero-token Markdown & ADR scanner** — extracts decisions, constraints, hypotheses, risks, and open questions from Markdown/ADR files and `<!-- monority:decision -->` blocks locally without any LLM call. Optional Gemini features activate only when `GEMINI_API_KEY` is configured.
- **Lightweight npm package** — ~563 KB compiled bundle, only 4 runtime dependencies (`express`, `dotenv`, `pg`, `@google/genai`), built-in Node 22 `node:sqlite` WAL engine (no native C++ addons).
- **Self-healing diagnostics** — `monomory doctor --fix` checks Node/SQLite WAL, storage permissions, port `3300`, Docker MCP token, autostart, and AI client configs.
- **Clean local UI** — built strictly with `@monority/ui` components in 2 themes: **Light** and **Black** (`oled`).

---

## CLI Reference

| Command | Description |
|---|---|
| `monomory [--port 3300] [--host 127.0.0.1] [--data <path>] [--no-open]` | Start the local app, auto-connect detected AI clients, and open the browser |
| `monomory setup [--client <id>] [--all]` | Connect AI clients (`claude-code`, `claude-desktop`, `cursor`, `windsurf`, `opencode`, `codex`) |
| `monomory doctor [--fix] [--port <port>]` | Diagnose and auto-repair the local environment |
| `monomory autostart [--install\|--remove\|--status]` | Manage silent login autostart (macOS LaunchAgent, Linux XDG, Windows Startup) |
| `monomory docker-init [--dir <dir>] [--port <port>] [--name <name>] [--up]` | Generate the Docker kit (secret, bridge, compose) and optionally start it |
| `monomory print-bridge` / `monomory bridge --check` | Export the standalone stdio-to-HTTP bridge or verify connectivity |
| `monomory mcp [--data <path>]` | Start the stdio MCP server (used by AI clients) |

### Environment Variables

| Variable | Purpose |
|---|---|
| `MONORITY_DATA_FILE` / `MONOMORY_DATA_FILE` | Explicit path to the SQLite database file (default: `~/.monority/memory.sqlite`) |
| `MONORITY_DATA_DIR` / `MONOMORY_DATA_DIR` | Directory where `memory.sqlite` is stored |
| `MONORITY_MCP_TOKEN` / `MONORITY_MCP_TOKEN_FILE` | Bearer token (or secret file path) enabling Docker `/api/mcp` access |
| `MONOMORY_PORT` / `MONOMORY_BIND_HOST` | Server port (default `3300`) and bind host (default `127.0.0.1`) |
| `MONOMORY_NO_AUTO_SETUP=1` | Skip automatic AI client wiring on startup |
| `MONOMORY_NO_AUTOSTART=1` | Skip automatic login autostart registration on startup |
| `GEMINI_API_KEY` | Optional: enables semantic search, AI extraction, and audit tools |

---

## MCP Tools

Exposed over stdio (`monomory mcp`) and HTTP (`POST /api/mcp` with Bearer token):

| Tool | Purpose |
|---|---|
| `list_projects` | List local projects (`id`, name, status, counts) without loading payloads |
| `get_project_brief` | Return a compact, token-capped brief (~350 tokens) for the active project |
| `record_decision` | Submit an idempotent decision proposal to the human review queue |
| `record_open_question` | Submit an idempotent open question linked to the active project |

---

## Docker (Multi-Arch `amd64` + `arm64`)

```bash
docker pull monority/monomory:latest
docker run -d --name monomory \
  -p 127.0.0.1:3300:3300 \
  -v monomory_data:/data \
  monority/monomory:latest
```

Also published on GitHub Container Registry as `ghcr.io/monority/monomory:latest`.

---

## Security & Architecture

- **Loopback-first isolation**: binds strictly to `127.0.0.1` by default; all local, AI, and sync API routes enforce strict same-origin / loopback verification (`403` on cross-site requests).
- **Protected Docker MCP bridge**: `POST /api/mcp` requires a timing-safe Bearer token (`MONORITY_MCP_TOKEN` / `MONORITY_MCP_TOKEN_FILE`) and applies dedicated rate limiting.
- **No browser secret storage**: API keys (`GEMINI_API_KEY`) and database URLs (`NEON_DATABASE_URL`) stay server-side only; Cloud Sync sessions stay in memory and are stored SHA-256 hashed.
- **Hardened headers & installer integrity**: strict production CSP (`connect-src 'self'`, `frame-ancestors 'none'`, `X-Frame-Options: DENY`) and SHA-256 checksum verification for portable Node 22 downloads.

### Repository Layout

```text
bin/          CLI entrypoint (app, mcp, setup, doctor, autostart, docker-init, bridge)
server/       Modular Express backend (security, SQLite WAL store, MCP, AI, Cloud Sync, routes/)
src/          React + @monority/ui frontend (components/, domain/, hooks/, services/, storage/)
public/       One-line installers (install.sh, install.ps1) and PWA icons
scripts/      Build bundler (esbuild), MCP stdio/Docker bridge, and doc/sync verification harnesses
docs/         Product specs, architecture docs, SQL/JSON schemas, and ADRs
```

---

## Development

```bash
npm install
npm run dev        # Vite + Express dev server
npm run lint       # TypeScript checks
npm run build      # Local app -> dist/ (app.html + PWA)
npm run build:site # Marketing site -> dist-site/ (mory.monority.dev)
npm run build:dist # Local app + compiled CLI bundles -> dist/cli/*.mjs
python3 scripts/verify_docs.py && python3 scripts/sync_harness.py
```

`@monority/ui` (>= 1.2.1) provides the component library and modular CSS (`core.css`, `themes/oled.css`, `recipes/*.css`).

## License

See [LICENSE](LICENSE).
