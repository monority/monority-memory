# Changelog

All notable changes to **monomory** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.6] — 2026-12-18

### Fixed

- **Navigation blocked on first run**: with a fresh store, the onboarding screen (`Démarrer avec monomory`) took precedence over the whole workspace, so clicking a navigation item looked like it did nothing (content never changed, no console error). Any navigation now dismisses the start screen and renders the selected view, which shows its own empty state.

## [0.2.5] — 2026-12-18

### Added

- **Boot-failure guard in the app shell**: if the JavaScript bundle cannot run (outdated browser, blocked or missing asset, JS error), the page now shows the reason, the browser user-agent and the list of failed assets instead of a frozen interface.

## [0.2.4] — 2026-12-18

### Changed

- **Site and application fully separated**: the local app server no longer serves the marketing site.
  `/site` and `/index.html` redirect to `/app`; `?site=1` is ignored; the `monomory site` command is removed (the landing page is deployed separately as a static site). Site assets (`index.html`, `assets/site-*`) are excluded from the npm package.

## [0.2.3] — 2026-12-18

### Fixed

- **PWA identity and launch behaviour**: manifest now uses `id: "/app"` and `start_url: "/app"` (an install created from the old `/` identity kept opening the marketing site), and `launch_handler.client_mode = "focus-existing"` so relaunching the installed app focuses the existing window instead of opening a second browser window.

## [0.2.2] — 2026-12-17

### Added

- **Automatic login autostart**: the app now installs a silent background launcher at login (Windows Startup script, macOS LaunchAgent, Linux XDG autostart). Manage with `monomory autostart [--install|--remove|--status]`; opt out with `MONOMORY_NO_AUTOSTART=1`; `doctor` reports its status.
- **Single-instance reuse**: running `npx monomory` while an instance already answers on the port opens the existing instance (and refreshes AI client configs when the store is local) instead of spawning a duplicate server on another port.

### Fixed

- **Stable per-user default store**: with no existing `<cwd>/.monority` store, the database now defaults to `~/.monority/memory.sqlite`, so the app, the login launcher and every MCP client share the same file regardless of the launch directory (existing cwd stores are still used when present).

## [0.2.1] — 2026-12-17

### Added

- **Zero-action AI auto-setup on startup**: `npx monomory` now auto-connects every detected AI client (Claude Code, Claude Desktop, Cursor, Windsurf, OpenCode, Codex CLI) at server boot, with `.monomory.bak` backups, idempotent and opt-out via `MONOMORY_NO_AUTO_SETUP=1`.
- **`monomory docker-init --up [--name <conteneur>]`**: generates the Docker kit, starts `docker compose up -d`, waits for `/api/health` and opens the browser in one command.

### Fixed

- **Codex CLI configuration target**: now writes the `[mcp_servers.monomory]` TOML table into `~/.codex/config.toml` (with `[mcp_servers.monomory.env]`), preserving existing TOML content instead of creating an unread `~/.codex/mcp.json`.
- **MCP entries pin the store path**: generated client entries now set `MONORITY_DATA_FILE` to the absolute store used by the app (env for Claude/Cursor/Windsurf/Codex, environment for OpenCode), preventing an empty brief when the client spawns `npx monomory mcp` from another working directory.
- **`doctor --fix`** now also connects detected-but-unconfigured AI clients, not just outdated entries.

## [0.2.0] — 2026-12-17

### Added

- **Zero-Friction Local Launch (`npx monomory`)**: Automatic free port fallback when `3300` is busy, plus safe cross-OS automatic browser opening (Windows, macOS, Linux; automatically skipped in Docker/CI/SSH or with `--no-open`).
- **1-Click AI Client Auto-Setup (`npx monomory setup` & In-App Hub)**: Cross-OS auto-detection and atomic JSON configuration with `.monomory.bak` backup and 1-click restore for Claude Code, Claude Desktop, Cursor, Windsurf, OpenCode, and Codex CLI.
- **Turnkey Docker Kit Generator (`npx monomory docker-init`)**: Generates a 32-byte CSPRNG secret (`secrets/monomory_mcp_token`, `0600`), standalone bridge script, `mcp-docker.json`, and universal `docker-compose.yml` with `monomory_net` for Windows, macOS, and native Linux.
- **Cross-OS Diagnostics & Self-Repair (`npx monomory doctor --fix` & `/api/local/doctor`)**: Inspects Node.js 22 / SQLite WAL, storage writability, port conflicts, Docker MCP token status, and AI client configs with automated repair.
- **3-Step First-Launch Guided Onboarding**: Beginner-friendly workspace onboarding flow (Create/Keep Project → 0-Token Markdown Scan → 1-Click AI Client Connect), dismissible anytime and re-openable from Settings.

### Fixed

- **Showcase Website Typography & Tabs Spacing**: Switched Install and MCP cards from `Tabs variant="flush"` to the default `@monority/ui` variant (restoring native 20px tab-to-content spacing) and aligned the Tauri v2 + Rust desktop target line cleanly with explicit `Text.Strong size="sm"` and tabular monospace specs.
- **Cross-Platform `clean` Script**: Replaced POSIX-only `rm -rf` in `package.json` with cross-platform Node `fs.rmSync`.

## [0.1.2] — 2026-12-17

### Fixed

- **Persistent Docker `/data` volume & `--data` flag**: `server/sqliteStore.ts` now honors `MONORITY_DATA_FILE` / `MONOMORY_DATA_FILE` (such as `/data/memory.sqlite` in Docker or `monomory --data <path>`) with strict directory confinement instead of forcing `<cwd>/.monority/memory.sqlite`.
- **Browser UI compatibility with `MONORITY_MCP_TOKEN`**: Separated loopback-only browser UI routes (`/api/local/state`, `/api/local/events`) from Bearer-authenticated Docker HTTP MCP (`POST /api/mcp`), allowing human proposal review in the browser while Docker MCP auth is active.
- **Docker secrets support (`*_TOKEN_FILE`)**: Both the server (`MONORITY_MCP_TOKEN_FILE` / `MONOMORY_MCP_TOKEN_FILE`) and the Docker stdio-to-HTTP bridge (`MONOMORY_MCP_TOKEN_FILE` / `MONORITY_MCP_TOKEN_FILE`) now read Bearer tokens from mounted secret files (e.g. `/run/secrets/monomory_mcp_token`).
- **Documentation & UI config parity**: Fixed `MONOMORY_URL` → `MONOMORY_MCP_URL` across `README.md` and landing page snippets, documented `docker-compose.yml` token passthrough and `.env.example`, and clarified that `momory.monority.dev` is a static showcase / browser preview.

### Added

- **Bundled Docker MCP bridge in npm package**: Shipped `dist/cli/monomory-docker-mcp-bridge.mjs` in the compiled npm distribution alongside new `monomory print-bridge` and `monomory bridge [--check]` CLI commands — no repository clone required.
- **Storage diagnostics in `/api/health`**: Added `storage_dir` alongside `storage_file` and `docker_mcp_ready` to confirm mounted volume persistence directly.
- **Docker Compose service hostname support**: Allowed `Host: monomory` (in addition to `host.docker.internal` / `gateway.docker.internal`) on `/api/mcp` when a Bearer token is configured.

## [0.1.1] — 2026-12-17

### Changed

- Updated package homepage and README links to `https://momory.monority.dev/`.

## [0.1.0] — 2026-12-17

### Added

- **Local Project Memory Engine**
  - Built-in Node.js 22 SQLite WAL persistence (`.monority/memory.sqlite`) with automatic, lossless migration from legacy JSON v1 files.
  - Structured entities with full lifecycle tracking: Projects, Decisions (with superseding chains), Knowledge items (facts, constraints, hypotheses, risks, guidelines), Open Questions, versioned Documents, Relations, and immutable Sources.
  - Real-time multi-tab synchronization over Server-Sent Events (SSE) and full JSON export/import backup.

- **Zero-Token Markdown & ADR Scanner**
  - Deterministic local Markdown scanner extracting structured proposals from ADR files and `<!-- monority:decision -->` blocks with 0 LLM tokens.
  - SHA-256 content fingerprinting and idempotent deduplication to prevent duplicate entries.

- **Minimal MCP Bridge (Host stdio & Docker HTTP)**
  - JSON-RPC 2.0 MCP server exposing 4 focused tools: `list_projects`, `get_project_brief`, `record_decision`, and `record_open_question`.
  - Token-capped compact project briefs (~350 tokens) reducing session-start context size compared to raw documentation.
  - Zero-dependency Node 18+ Docker stdio-to-HTTP bridge generator with Bearer token authentication (`MONORITY_MCP_TOKEN`) for AI CLIs inside containers.
  - Human-in-the-loop review queue separating pending AI proposals from validated project memory.

- **Workspace Application (`/app`) & Bilingual Showcase Site (`/`)**
  - Complete UI built with `@monority/ui` (`ui.monority.dev`), calibrated Light and Dark themes, responsive mobile navigation, and offline PWA support in production builds.
  - Bilingual FR/EN showcase website with live MCP brief preview, token budget benchmark, and 3-channel install guide.

- **Distribution & Packaging**
  - Single-command `npx monomory` and `npx monomory mcp` CLI launcher (`bin/monomory.mjs`).
  - Multi-stage production `Dockerfile` and `docker-compose.yml` with persistent `/data` volume and health check.
  - Tauri v2 desktop scaffold (`src-tauri/`) and automated GitHub Actions release workflow publishing npm, multi-arch Docker (GHCR), and macOS / Windows / Linux desktop installers.
