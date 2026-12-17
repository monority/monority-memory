# Changelog

All notable changes to **monomory** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
