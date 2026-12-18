# Architecture Cible : Monority Local Engine (Rust + Tauri v2 + SQLite + MCP)

## 1. Pourquoi Rust + Tauri v2 pour le moteur local ?
- **Empreinte minimale** : ~15 Mo de RAM en arrière-plan (vs 150–300 Mo pour Electron), démarrage du binaire MCP stdio en < 30 ms.
- **Zéro réécriture de l’interface** : le frontend React + Vite (`dist/`) actuel s’exécute directement dans la WebView Tauri v2, ou en mode navigateur local.
- **100 % hors ligne & souverain** : un seul fichier SQLite en mode WAL (`~/.monority/memory.sqlite`) partagé entre l’interface, le file watcher et le serveur MCP.

## 2. Pipeline Low-Token en 3 étages (ordre de priorité)
1. **Étage 1 — 0 token (Pull déterministe)** :
   - Crate `notify` surveille les dossiers projets configurés (`docs/`, `adr/`, `*.md`).
   - Empreinte `sha2` par fichier : si inchangé, aucune opération.
   - Parseur déterministe Rust (strictement aligné sur `src/domain/lowTokenPipeline.ts`) :
     - Blocs `<!-- monority:decision --> ... <!-- /monority:decision -->` et `:::decision ... :::`
     - Documents ADR standard (`# ADR-...` + `## Décision` / `## Raisonnement`)
     - Questions ouvertes `- [?] ...`
   - Déduplication par empreinte stable avant insertion SQLite (`status = 'Proposed'` par défaut).
2. **Étage 2 — Quasi 0 token (Push/Pull MCP)** :
   - Binaire `monomory-mcp` en transport **stdio** (JSON-RPC 2.0) appelé directement par Claude Code, Claude Desktop, Cursor ou Windsurf.
   - Seulement **4 outils minimalistes** (< 320 tokens de schéma total) :
     - `list_projects` (~40 tok)
     - `get_project_brief(project_id, max_tokens)` (~300–600 tok au lieu de 10 000+ tok de docs bruts)
     - `record_decision(project_id, question, choice, reasoning, alternatives?)` (~80 tok, idempotent, **toujours `Proposed`** pour garantir la validation humaine)
     - `record_open_question(project_id, question, context?)` (~50 tok, idempotent)
3. **Étage 3 — À la demande (Diff IA optionnel)** :
   - Uniquement déclenché par clic utilisateur sur des notes non structurées ou des diffs incrémentaux.

## 3. Structure du Workspace Cargo cible
```text
monority-desktop/
├── Cargo.toml                  # Workspace Cargo
├── crates/
│   ├── monority-core/          # Domaine pur, invariants, parseur Markdown 0-token, brief compact
│   ├── monority-store/         # rusqlite (WAL + FTS5 + migrations DDL de docs/schemas/)
│   ├── monority-watcher/       # notify + debounce 300ms + sha2 incremental scan
│   └── monomory-mcp/           # Binaire CLI stdio JSON-RPC 2.0 (partage memory.sqlite en WAL)
└── src-tauri/                  # Shell Tauri v2 chargeant le frontend React existant (dist/)
```

## 4. Crates recommandées
- `rusqlite` (`bundled`, `fts5`) : SQLite embarqué zéro dépendance système, lecture/écriture concurrente en `PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;`.
- `notify` + `notify-debouncer-mini` : surveillance native OS (FSEvents macOS, inotify Linux, ReadDirectoryChangesW Windows).
- `serde` + `serde_json` : sérialisation JSON-RPC 2.0 et Export v1 strictement compatibles avec l’app web actuelle.
- `sha2` : hash incrémental des fichiers Markdown pour ne jamais re-traiter un fichier inchangé.
- `tauri` v2 : fenêtre desktop + icône barre de menu + commandes IPC vers `monority-store`.

## 5. Compatibilité garantie dès aujourd’hui
Le schéma JSON Export v1, les 4 outils MCP (`server/mcpService.ts` et `scripts/monomory-mcp.ts`) et le parseur Markdown déterministe (`src/domain/lowTokenPipeline.ts`) définissent le contrat exact que le moteur Rust implémentera sans aucune perte de données lors de la migration.
