import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { createSeedDatabase } from '../src/domain/seed';
import type { MemoryDatabase } from '../src/domain/types';

/**
 * Minimal structural typing for Node 22+ built-in `node:sqlite` (`DatabaseSync`)
 * so TypeScript compiles cleanly across @types/node versions without native addons.
 */
interface NodeSqliteStatement {
  get: (...params: unknown[]) => Record<string, unknown> | undefined;
  all: (...params: unknown[]) => Array<Record<string, unknown>>;
  run: (...params: unknown[]) => { changes: number | bigint; lastInsertRowid: number | bigint };
}

interface NodeSqliteDatabase {
  exec: (sql: string) => void;
  prepare: (sql: string) => NodeSqliteStatement;
  close: () => void;
}

interface NodeSqliteModule {
  DatabaseSync: new (location: string) => NodeSqliteDatabase;
}

export type LocalStorageEngine = 'sqlite-wal' | 'json';

export interface LocalStorageInfo {
  engine: LocalStorageEngine;
  fileName: string;
  baseDir: string;
}

const LEGACY_BASE_DIR = path.resolve(process.cwd(), '.monority');
const HOME_BASE_DIR = path.join(os.homedir(), '.monority');
// Keep an existing `<cwd>/.monority` store (backward compat); otherwise use a
// stable per-user store so the app, the autostart task and every MCP client
// always point at the same SQLite file, whatever directory they run from.
const DEFAULT_BASE_DIR =
  fs.existsSync(path.join(LEGACY_BASE_DIR, 'memory.sqlite')) ||
  fs.existsSync(path.join(LEGACY_BASE_DIR, 'memory.json'))
    ? LEGACY_BASE_DIR
    : HOME_BASE_DIR;
const DEFAULT_SQLITE_FILE = path.join(DEFAULT_BASE_DIR, 'memory.sqlite');
const LEGACY_JSON_FILE = path.join(DEFAULT_BASE_DIR, 'memory.json');

const require = createRequire(import.meta.url);
let cachedSqliteMod: NodeSqliteModule | null | undefined;
const openDatabases = new Map<string, NodeSqliteDatabase>();
let writeSequence = 0;
let asyncWriteChain: Promise<unknown> = Promise.resolve();

/**
 * Loads `node:sqlite` while filtering only the `ExperimentalWarning` that Node 22
 * emits for SQLite. This keeps MCP stdio sessions completely silent outside
 * JSON-RPC frames; every other warning is forwarded unchanged.
 */
function requireNodeSqlite(): Partial<NodeSqliteModule> {
  const originalEmitWarning = process.emitWarning;
  process.emitWarning = ((warning: string | Error, ...rest: unknown[]) => {
    const message = typeof warning === 'string' ? warning : warning.message;
    const first = rest[0];
    const type =
      (warning instanceof Error && warning.name) ||
      (typeof first === 'string'
        ? first
        : first && typeof first === 'object' && 'type' in first
          ? String((first as { type?: unknown }).type ?? '')
          : '');
    if (type === 'ExperimentalWarning' && /sqlite/i.test(message)) return;
    (originalEmitWarning as (...args: unknown[]) => void).call(process, warning, ...rest);
  }) as unknown as typeof process.emitWarning;
  try {
    return require('node:sqlite') as Partial<NodeSqliteModule>;
  } finally {
    process.emitWarning = originalEmitWarning;
  }
}

function loadNodeSqlite(): NodeSqliteModule | null {
  if (cachedSqliteMod !== undefined) return cachedSqliteMod;
  try {
    const mod = requireNodeSqlite();
    if (mod && typeof mod.DatabaseSync === 'function') {
      cachedSqliteMod = mod as NodeSqliteModule;
      return cachedSqliteMod;
    }
  } catch {
    // Older Node version without built-in node:sqlite — graceful JSON fallback
  }
  cachedSqliteMod = null;
  return null;
}

function getConfiguredDataFileFromEnv(): string | null {
  const rawFile = (process.env.MONORITY_DATA_FILE || process.env.MONOMORY_DATA_FILE || '').trim();
  if (rawFile && !rawFile.includes('\0')) {
    return path.resolve(process.cwd(), rawFile);
  }
  const rawDir = (process.env.MONORITY_DATA_DIR || process.env.MONOMORY_DATA_DIR || '').trim();
  if (rawDir && !rawDir.includes('\0')) {
    return path.join(path.resolve(process.cwd(), rawDir), 'memory.sqlite');
  }
  return null;
}

export function getLocalDataBaseDir(): string {
  const configured = getConfiguredDataFileFromEnv();
  return configured ? path.dirname(configured) : DEFAULT_BASE_DIR;
}

function resolveSafeDataFile(customPath?: string): { target: string; useSqlite: boolean; baseDir: string } {
  const sqliteAvailable = Boolean(loadNodeSqlite());
  const configuredEnvFile = getConfiguredDataFileFromEnv();
  const allowedBaseDir = configuredEnvFile ? path.dirname(configuredEnvFile) : DEFAULT_BASE_DIR;

  if (!customPath) {
    if (configuredEnvFile) {
      const explicitJson = configuredEnvFile.toLowerCase().endsWith('.json');
      return {
        target: configuredEnvFile,
        useSqlite: sqliteAvailable && !explicitJson,
        baseDir: allowedBaseDir,
      };
    }
    return sqliteAvailable
      ? { target: DEFAULT_SQLITE_FILE, useSqlite: true, baseDir: DEFAULT_BASE_DIR }
      : { target: LEGACY_JSON_FILE, useSqlite: false, baseDir: DEFAULT_BASE_DIR };
  }

  if (customPath.includes('\0')) {
    throw new Error('Chemin de stockage local invalide.');
  }

  const resolved = path.resolve(process.cwd(), customPath);
  const inDefaultDir =
    resolved.startsWith(DEFAULT_BASE_DIR + path.sep) ||
    resolved === DEFAULT_SQLITE_FILE ||
    resolved === LEGACY_JSON_FILE;
  const inConfiguredDir =
    Boolean(configuredEnvFile) &&
    (resolved === configuredEnvFile || resolved.startsWith(allowedBaseDir + path.sep));

  if (!inDefaultDir && !inConfiguredDir) {
    throw new Error(
      'Chemin de stockage local non autorisé (hors dossier configuré ou .monority/).',
    );
  }

  const explicitJson = resolved.toLowerCase().endsWith('.json');
  return {
    target: resolved,
    useSqlite: sqliteAvailable && !explicitJson,
    baseDir: path.dirname(resolved),
  };
}

export function getLocalStorageInfo(customPath?: string): LocalStorageInfo {
  const { target, useSqlite, baseDir } = resolveSafeDataFile(customPath);
  return {
    engine: useSqlite ? 'sqlite-wal' : 'json',
    fileName: path.basename(target),
    baseDir,
  };
}

function isValidMemoryDatabase(candidate: unknown): candidate is MemoryDatabase {
  if (!candidate || typeof candidate !== 'object') return false;
  const parsed = candidate as Partial<MemoryDatabase>;
  return Boolean(
    parsed.workspace &&
      typeof parsed.workspace.id === 'string' &&
      Array.isArray(parsed.projects) &&
      Array.isArray(parsed.decisions),
  );
}

function ensureSqliteSchema(db: NodeSqliteDatabase): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    PRAGMA temp_store = MEMORY;

    CREATE TABLE IF NOT EXISTS store_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workspace_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      workspace_id TEXT NOT NULL,
      workspace_name TEXT NOT NULL,
      updated_at_ms INTEGER NOT NULL,
      state_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      status TEXT NOT NULL,
      phase TEXT,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );

    CREATE TABLE IF NOT EXISTS decisions (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      question TEXT NOT NULL,
      choice TEXT NOT NULL,
      status TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );

    CREATE TABLE IF NOT EXISTS open_questions (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      question TEXT NOT NULL,
      status TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_projects_status ON projects (status, deleted_at);
    CREATE INDEX IF NOT EXISTS idx_decisions_project_status ON decisions (project_id, status, deleted_at);
    CREATE INDEX IF NOT EXISTS idx_questions_project_status ON open_questions (project_id, status, deleted_at);
  `);
}

function getSqliteDb(target: string): NodeSqliteDatabase {
  const existing = openDatabases.get(target);
  if (existing) {
    if (fs.existsSync(target)) {
      return existing;
    }
    try {
      existing.close();
    } catch {
      // Ignore close error on deleted file
    }
    openDatabases.delete(target);
  }

  const sqliteMod = loadNodeSqlite();
  if (!sqliteMod) {
    throw new Error('Module node:sqlite indisponible sur cette version de Node.js.');
  }

  fs.mkdirSync(path.dirname(target), { recursive: true });
  const db = new sqliteMod.DatabaseSync(target);
  ensureSqliteSchema(db);
  openDatabases.set(target, db);
  return db;
}

function getFileMtimeMs(filePath: string): number {
  let maxMtime = 0;
  for (const candidate of [filePath, `${filePath}-wal`]) {
    try {
      if (fs.existsSync(candidate)) {
        const mtime = Math.floor(fs.statSync(candidate).mtimeMs);
        if (mtime > maxMtime) maxMtime = mtime;
      }
    } catch {
      // Ignore transient stat error
    }
  }
  return maxMtime;
}

function writeMemoryDatabaseToSqlite(
  sqliteDb: NodeSqliteDatabase,
  memoryDb: MemoryDatabase,
  extraMeta?: Record<string, string>,
): number {
  const serialized = JSON.stringify(memoryDb);
  sqliteDb.exec('BEGIN IMMEDIATE');
  try {
    const prevRow = sqliteDb
      .prepare('SELECT updated_at_ms FROM workspace_state WHERE id = 1')
      .get();
    const prevMs = typeof prevRow?.updated_at_ms === 'number' ? prevRow.updated_at_ms : 0;
    const nextMs = Math.max(Date.now(), prevMs + 1);

    sqliteDb
      .prepare(
        `INSERT INTO workspace_state (id, workspace_id, workspace_name, updated_at_ms, state_json)
         VALUES (1, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           workspace_id = excluded.workspace_id,
           workspace_name = excluded.workspace_name,
           updated_at_ms = excluded.updated_at_ms,
           state_json = excluded.state_json`,
      )
      .run(memoryDb.workspace.id, memoryDb.workspace.name, nextMs, serialized);

    const upsertMeta = sqliteDb.prepare(
      `INSERT INTO store_meta (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    );
    upsertMeta.run('schema_version', '1');
    upsertMeta.run('updated_at_ms', String(nextMs));
    if (extraMeta) {
      for (const [k, v] of Object.entries(extraMeta)) {
        upsertMeta.run(k, v);
      }
    }

    // Keep indexed relational tables in sync atomically for fast queries & SQLite inspection
    sqliteDb.exec('DELETE FROM projects; DELETE FROM decisions; DELETE FROM open_questions;');

    const insertProject = sqliteDb.prepare(
      `INSERT INTO projects (id, name, status, phase, updated_at, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    for (const p of memoryDb.projects) {
      insertProject.run(
        p.id,
        p.name,
        p.status,
        p.phase ?? null,
        p.updated_at,
        p.deleted_at ?? null,
      );
    }

    const insertDecision = sqliteDb.prepare(
      `INSERT INTO decisions (id, project_id, question, choice, status, updated_at, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const d of memoryDb.decisions) {
      insertDecision.run(
        d.id,
        d.project_id,
        d.question,
        d.choice,
        d.status,
        d.updated_at,
        d.deleted_at ?? null,
      );
    }

    const insertQuestion = sqliteDb.prepare(
      `INSERT INTO open_questions (id, project_id, question, status, updated_at, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    for (const q of memoryDb.open_questions) {
      insertQuestion.run(
        q.id,
        q.project_id,
        q.question,
        q.status,
        q.updated_at,
        q.deleted_at ?? null,
      );
    }

    sqliteDb.exec('COMMIT');
    return nextMs;
  } catch (err) {
    try {
      sqliteDb.exec('ROLLBACK');
    } catch {
      // Ignore rollback error if transaction already aborted
    }
    throw err;
  }
}

function tryMigrateLegacyJson(target: string): MemoryDatabase | null {
  const dir = path.dirname(target);
  const legacyJson = path.join(dir, 'memory.json');
  if (target === legacyJson) return null;
  if (!fs.existsSync(legacyJson)) return null;
  try {
    const raw = fs.readFileSync(legacyJson, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    if (!isValidMemoryDatabase(parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function backupLegacyJsonAfterMigration(target: string): void {
  try {
    const dir = path.dirname(target);
    const legacyJson = path.join(dir, 'memory.json');
    const legacyBackup = path.join(dir, 'memory.json.bak');
    if (!fs.existsSync(legacyJson)) return;
    if (!fs.existsSync(legacyBackup)) {
      fs.renameSync(legacyJson, legacyBackup);
    } else {
      const datedBackup = path.join(dir, `memory.json.${Date.now()}.bak`);
      fs.renameSync(legacyJson, datedBackup);
    }
  } catch {
    // Keep original JSON untouched if rename fails (e.g. file locked on Windows)
  }
}

export function getLocalStoreMtimeMs(customPath?: string): number {
  const { target, useSqlite } = resolveSafeDataFile(customPath);
  const fileMtime = getFileMtimeMs(target);
  if (!useSqlite) return fileMtime;
  if (!fs.existsSync(target)) return 0;

  try {
    const sqliteDb = getSqliteDb(target);
    const row = sqliteDb
      .prepare('SELECT updated_at_ms FROM workspace_state WHERE id = 1')
      .get();
    const dbMs = typeof row?.updated_at_ms === 'number' ? row.updated_at_ms : 0;
    return Math.max(dbMs, fileMtime);
  } catch {
    return fileMtime;
  }
}

export function loadLocalMemoryStore(customPath?: string): MemoryDatabase {
  const { target, useSqlite } = resolveSafeDataFile(customPath);

  if (useSqlite) {
    const sqliteDb = getSqliteDb(target);
    try {
      const row = sqliteDb
        .prepare('SELECT state_json FROM workspace_state WHERE id = 1')
        .get();
      if (row && typeof row.state_json === 'string') {
        const parsed = JSON.parse(row.state_json) as unknown;
        if (isValidMemoryDatabase(parsed)) {
          return parsed;
        }
      }
    } catch {
      // Fall through to migration / seed
    }

    // One-time automatic lossless migration from legacy .monority/memory.json
    const migrated = tryMigrateLegacyJson(target);
    if (migrated) {
      writeMemoryDatabaseToSqlite(sqliteDb, migrated, {
        migrated_from_json: '1',
        migrated_at: new Date().toISOString(),
      });
      backupLegacyJsonAfterMigration(target);
      return migrated;
    }

    const seeded = createSeedDatabase();
    writeMemoryDatabaseToSqlite(sqliteDb, seeded, { seeded_at: new Date().toISOString() });
    return seeded;
  }

  // Fallback compact atomic JSON mode
  try {
    if (fs.existsSync(target)) {
      const raw = fs.readFileSync(target, 'utf8');
      const parsed = JSON.parse(raw) as unknown;
      if (isValidMemoryDatabase(parsed)) {
        return parsed;
      }
    }
  } catch {
    // Fallback to clean seed if corrupted
  }
  const seeded = createSeedDatabase();
  saveLocalMemoryStore(seeded, customPath);
  return seeded;
}

export function saveLocalMemoryStore(db: MemoryDatabase, customPath?: string): number {
  const { target, useSqlite } = resolveSafeDataFile(customPath);

  if (useSqlite) {
    const sqliteDb = getSqliteDb(target);
    const updatedMs = writeMemoryDatabaseToSqlite(sqliteDb, db);
    return Math.max(updatedMs, getFileMtimeMs(target));
  }

  fs.mkdirSync(path.dirname(target), { recursive: true });
  writeSequence += 1;
  const tmpFile = `${target}.${process.pid}.${writeSequence}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db), 'utf8');
  fs.renameSync(tmpFile, target);
  return getFileMtimeMs(target);
}

/**
 * Serialized write for Express HTTP saves.
 * Uses SQLite WAL transactions when available, or non-blocking atomic JSON renames otherwise.
 */
export function saveLocalMemoryStoreAsync(
  db: MemoryDatabase,
  customPath?: string,
): Promise<number> {
  const { target, useSqlite } = resolveSafeDataFile(customPath);

  if (useSqlite) {
    const task = asyncWriteChain.then(
      () =>
        new Promise<number>((resolve, reject) => {
          setImmediate(() => {
            try {
              const sqliteDb = getSqliteDb(target);
              const updatedMs = writeMemoryDatabaseToSqlite(sqliteDb, db);
              resolve(Math.max(updatedMs, getFileMtimeMs(target)));
            } catch (err) {
              reject(err);
            }
          });
        }),
    );
    asyncWriteChain = task.catch(() => undefined);
    return task;
  }

  const serialized = JSON.stringify(db);
  const task = asyncWriteChain.then(async () => {
    await fs.promises.mkdir(path.dirname(target), { recursive: true });
    writeSequence += 1;
    const tmpFile = `${target}.${process.pid}.${writeSequence}.tmp`;
    await fs.promises.writeFile(tmpFile, serialized, 'utf8');
    await fs.promises.rename(tmpFile, target);
    return getFileMtimeMs(target);
  });

  asyncWriteChain = task.catch(() => undefined);
  return task;
}

export function getSqliteDiagnostics(customPath?: string): {
  engine: LocalStorageEngine;
  journal_mode: string | null;
  projects: number;
  decisions: number;
  open_questions: number;
  migrated_from_json: boolean;
} {
  const { target, useSqlite } = resolveSafeDataFile(customPath);
  if (!useSqlite || !fs.existsSync(target)) {
    return {
      engine: 'json',
      journal_mode: null,
      projects: 0,
      decisions: 0,
      open_questions: 0,
      migrated_from_json: false,
    };
  }
  const sqliteDb = getSqliteDb(target);
  const jm = sqliteDb.prepare('PRAGMA journal_mode').get();
  const pCount = sqliteDb.prepare('SELECT COUNT(*) AS c FROM projects WHERE deleted_at IS NULL').get();
  const dCount = sqliteDb.prepare('SELECT COUNT(*) AS c FROM decisions WHERE deleted_at IS NULL').get();
  const qCount = sqliteDb
    .prepare('SELECT COUNT(*) AS c FROM open_questions WHERE deleted_at IS NULL')
    .get();
  const mig = sqliteDb.prepare("SELECT value FROM store_meta WHERE key = 'migrated_from_json'").get();

  return {
    engine: 'sqlite-wal',
    journal_mode: typeof jm?.journal_mode === 'string' ? jm.journal_mode : null,
    projects: Number(pCount?.c ?? 0),
    decisions: Number(dCount?.c ?? 0),
    open_questions: Number(qCount?.c ?? 0),
    migrated_from_json: mig?.value === '1',
  };
}

export function closeLocalStores(): void {
  for (const [key, db] of openDatabases.entries()) {
    try {
      db.close();
    } catch {
      // Ignore close errors during shutdown
    }
    openDatabases.delete(key);
  }
}

process.once('exit', closeLocalStores);
