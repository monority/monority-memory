import { Pool, type PoolClient } from 'pg';

let pool: Pool | null = null;
let schemaReadyPromise: Promise<void> | null = null;

export function isNeonConfigured(): boolean {
  const url = process.env.NEON_DATABASE_URL?.trim();
  return Boolean(url && (url.startsWith('postgres://') || url.startsWith('postgresql://')));
}

export function getNeonPool(): Pool {
  const connectionString = process.env.NEON_DATABASE_URL?.trim();
  if (!connectionString || (!connectionString.startsWith('postgres://') && !connectionString.startsWith('postgresql://'))) {
    const err = new Error(
      'Base PostgreSQL Neon non configurée. Définissez la variable d’environnement NEON_DATABASE_URL (ex. dans .env).',
    ) as Error & { statusCode?: number; code?: string };
    err.statusCode = 503;
    err.code = 'CLOUD_NOT_CONFIGURED';
    throw err;
  }

  if (!pool) {
    const isLocalHost =
      connectionString.includes('localhost') || connectionString.includes('127.0.0.1');
    pool = new Pool({
      connectionString,
      ssl: isLocalHost ? false : { rejectUnauthorized: true },
      max: 5,
      idleTimeoutMillis: 15_000,
      connectionTimeoutMillis: 10_000,
    });
    pool.on('error', (err) => {
      console.error('Neon PostgreSQL idle client error:', err.message);
    });
  }

  return pool;
}

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS mm_users (
    id UUID PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS mm_sessions (
    token_hash TEXT PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES mm_users(id) ON DELETE CASCADE,
    device_id TEXT NOT NULL,
    device_label TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL,
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_mm_sessions_user ON mm_sessions(user_id)`,
  `CREATE TABLE IF NOT EXISTS mm_workspaces (
    id UUID PRIMARY KEY,
    owner_user_id UUID UNIQUE NOT NULL REFERENCES mm_users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    workspace_revision BIGINT NOT NULL DEFAULT 0,
    state_json JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by_device_id TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS mm_devices (
    workspace_id UUID NOT NULL REFERENCES mm_workspaces(id) ON DELETE CASCADE,
    id TEXT NOT NULL,
    label TEXT NOT NULL,
    last_sync_revision BIGINT NOT NULL DEFAULT 0,
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (workspace_id, id)
  )`,
  `CREATE TABLE IF NOT EXISTS mm_sync_operations (
    workspace_id UUID NOT NULL REFERENCES mm_workspaces(id) ON DELETE CASCADE,
    seq BIGINT NOT NULL,
    operation_id UUID NOT NULL,
    device_id TEXT NOT NULL,
    action TEXT NOT NULL,
    summary TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (workspace_id, seq),
    UNIQUE (workspace_id, operation_id)
  )`,
];

export async function ensureNeonSchema(): Promise<void> {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      const p = getNeonPool();
      const client = await p.connect();
      try {
        for (const sql of SCHEMA_STATEMENTS) {
          await client.query(sql);
        }
      } catch (err) {
        schemaReadyPromise = null;
        throw err;
      } finally {
        client.release();
      }
    })();
  }
  return schemaReadyPromise;
}

export async function withNeonTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  await ensureNeonSchema();
  const p = getNeonPool();
  const client = await p.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Ignore secondary rollback error
    }
    throw err;
  } finally {
    client.release();
  }
}
