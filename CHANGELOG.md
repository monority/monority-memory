# Changelog

All notable changes to **monomory** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.16] — 2026-12-19

### Added

- **Installeurs 1 ligne double mode (local par défaut + option Docker)** : `mory.monority.dev/install.sh` (macOS/Linux) et `install.ps1` (Windows) détectent Node 22.13+ ou téléchargent un runtime Node 22 portable vérifié SHA-256 (sans droit admin), installent `monomory`, connectent les clients IA, configurent le démarrage auto et ouvrent `http://127.0.0.1:3300`.
- **Mode Docker optionnel en 1 ligne** : `--docker` (macOS/Linux) ou `$env:MONOMORY_MODE='docker'` (Windows) pour les agents IA en conteneur (ex. `agent-box`), avec options `--port`, `--dir`, `--no-autostart`, `--no-setup` et `--no-open`.
- **Section « Mises à jour / Changelog » sur `mory.monority.dev/#changelog`** : historique des versions directement consultable sur le site vitrine (FR/EN).

### Security

- **Protection origine locale étendue à toutes les routes API** : `/api/ai/*`, `/api/auth/*` et `/api/sync/*` refusent désormais toute requête cross-site (`403`) en plus des routes locales `/api/local/*`.
- **Limitation de débit sur le pont MCP HTTP** : rate limiter dédié (120 req/min) sur `POST /api/mcp`.
- **Connexion Cloud Sync en temps constant** : vérification `scrypt` homogène même lorsque l’adresse email est inconnue afin d’empêcher l’énumération de comptes.
- **CSP production durcie & IPv6 loopback corrigé** : suppression de `ws:`/`wss:` en production (`connect-src 'self'`) et correction de l’extraction du port pour les hôtes `[::1]`.

### Changed

- **Vitrine `mory.monority.dev` mise à jour & sans Preview** : suppression de tous les boutons « Preview » sur le site statique (remplacés par `#install` et `Voir sur npm`), onglets d’installation 1 ligne avec détection auto de l’OS, onglet Docker clairement indiqué comme optionnel pour conteneurs, et liste des 6 clients IA alignée.
- **README & documentation enrichis** : documentation complète pour npmjs.com et GitHub (installation 1 ligne local/Docker, options CLI, sécurité, architecture modulaire et variables d’environnement).
- **Bundles allégés** : CSS dédiée à la vitrine (`src/site.css` : 307 Ko → 201 Ko / 30,9 Ko gzip), split `vendor-react` sur `build:site` (0 warning Vite) et import modulaire `@monority/ui/theme-provider`.
- **Docker, stockage, CI & nettoyage** : fallback `npm install` dans `Dockerfile` et `.github/workflows/ci.yml` si `package-lock.json` est absent, support complet de `MONORITY_DATA_DIR` / `MONOMORY_DATA_DIR`, protection `autostart.ts` contre les chemins `_npx`, correction du champ `bin` dans `package.json` (plus d’avertissement `npm publish`), suppression du code mort dans `localMcpRoutes.ts` et nettoyage de `.env.example` / `.dockerignore`.


## [0.2.15] — 2026-12-18

### Changed

- **Nettoyage final** : suppression du code mort `site-preview` / `runtimeMode` (le serveur local est toujours en mode application), suppression des traces Google AI Studio (`isAiStudioSandbox`, `K_SERVICE`, `x-forwarded-host`, `User-Agent: aistudio-build`, `metadata.json`), script npm `site` retire, README reecrit.
- `useLocalDiskSync` simplifie : hydratation directe depuis `/api/local/state`.
## [0.2.14] — 2026-12-18

### Changed

- **Deux themes seulement : `light` (Clair) et `oled` (Noir pur)**. `themes.css` (7 themes, 30,6 Ko) remplace par `@monority/ui/themes/oled.css` (3,2 Ko) ; `light` reste le socle de tokens par defaut de `core.css`.
- UI : libelle « Noir » (FR) / « Black » (EN) a la place de « Sombre »/« Dark » ; `ThemeToggle` et `SegmentedControl` des parametres utilisent `light` et `oled` ; migration automatique des anciennes valeurs (`dark`, `dim`, `night`, ... -> `oled`, `sand`/`high-contrast` -> `light`) au demarrage et dans le script inline de `index.html` / `app.html`.
- `settings_json.theme` type `'light' | 'oled'`.
- app CSS : 299 Ko / ~40 Ko gzip (au lieu de 331 / 45).
## [0.2.13] — 2026-12-18

### Changed

- **CSS modulaire native `@monority/ui`** (remplace la purge 0.2.12) : `src/ui.css` importe `@monority/ui/core.css`, `@monority/ui/themes.css`, `@monority/ui/fonts/*.css`, `@monority/ui/utilities.css` et les 44 recettes `@monority/ui/recipes/*.css` reellement utilisees (dont `topbar/topbar-*.css`). `appMain` et le site (`src/site.css`) partagent ce socle.
  - app : 331 Ko brut / 45 Ko gzip (monolithe : 687 / 81)
  - site : 331 Ko / 45 Ko gzip (monolithe : 590 / 72)
  - `scripts/purge-ui-css.mjs` supprime ; scripts `build` / `build:site` revenus a `vite build`
  - styles calcules identiques (seul le token `--mr-bg-surface` de la sidebar differe legerement, valeur mise a jour dans `lib-monority-react` main vs 1.2.0)
  - dependance `@monority/ui` ciblee sur `^1.3.0` (necessite la prochaine release npm qui expose `recipes/*.css` et `themes/*.css`)
## [0.2.12] — 2026-12-18

### Performance

- **CSS utile uniquement** : nouveau script `scripts/purge-ui-css.mjs` integre a `npm run build` et `npm run build:site`. Il supprime du CSS final les regles `@monority/ui` (`.mr-*`) qu'aucun composant importe n'utilise, en conservant base/reset/tokens/keyframes/`@font-face` et les prefixes dynamiques (`mr-btn--` etc.).
  - app : 687 Ko -> 244 Ko brut (81 Ko -> 34 Ko gzip), 2610 regles inutilisees supprimees
  - site : 590 Ko -> 203 Ko brut (72 Ko -> 29 Ko gzip), 2174 regles supprimees
  - styles calcules identiques avant/apres (accueil + dialog), navigation verifiee, 0 erreur console
## [0.2.11] — 2026-12-18

### Fixed

- **Domaine du site corrigé : `mory.monority.dev`** (le site monomory y est deploye). `homepage` du paquet, lien README, notes de release, balises `canonical` / `og:url` pointent vers `https://mory.monority.dev/`. Les references `ui.monority.dev` restantes designent uniquement la bibliotheque `@monority/ui`.
## [0.2.10] — 2026-12-18

### Changed

- **UI 100 % `@monority/ui` pour l'application** : plus aucun élément HTML brut interactif ou typographique dans `src/` — les `<button>`, `<input>` (dont les champs fichier cachés) et les titres `<h2>/<h3>/<h4>` sont remplacés par `Button`, `Input` et `Title` de `@monority/ui` (imports par sous-chemin `@monority/ui/*`).
- **`MonomoryMark`** devient un wrapper de `LogoMark` (`@monority/ui/logo-mark`) au lieu d'un SVG maison.
- Footer du site : liens écosystème restaurés.
## [0.2.9] — 2026-12-18

### Changed

- **Domaine officiel du site : `mory.monority.dev`** — `homepage` du paquet, README, notes de release, footer du site et balises `canonical` / `og:url` pointent désormais vers `https://mory.monority.dev`. L'ancien domaine `momory.monority.dev` (DNS inexistant) est supprimé.
- **Site vitrine séparé sans lien mort** : le bouton « aperçu » du site ne redirige plus vers `/app` (absent du build statique) mais vers la section `#install`.
## [0.2.8] — 2026-12-18

### Security

- **CSP durcie** : suppression de `'unsafe-eval'` dans `script-src`, ajout de `frame-ancestors 'none'` et `X-Frame-Options: DENY` (plus aucun embarquement dans une iframe).
- **Installateur Windows** : le zip Node.js portable est désormais vérifié par **SHA-256** contre `SHASUMS256.txt` avant extraction (toute altération du téléchargement interrompt l'installation).

### Removed

- Lien mort « Retour au site » (`/?site=1`) et branche `site-preview` de la sidebar (le site est déployé séparément).
- Imports `React` inutilisés (5 fichiers), documentation d'architecture mise à jour (`monomory-mcp`).
- Archives `*.tgz` ignorées par git.
## [0.2.7] — 2026-12-18

### Changed

- **App and site build pipelines fully split**: the app build (`npm run build` → `dist/`) only contains `app.html` + PWA assets, while the marketing site has its own config (`site.vite.config.ts`, `npm run build:site` → `dist-site/`, no PWA). `vercel.json` now builds and serves only the site, and the npm/Docker artifacts contain no site files.
- Removed the temporary `build:app` script and the `MONOMORY_APP_ONLY` flag; the root build is app-only by construction.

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
