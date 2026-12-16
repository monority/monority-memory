import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response, type Router } from 'express';
import { ensureNeonSchema, getNeonPool, isNeonConfigured, withNeonTransaction } from './neonDb';

const SESSION_TTL_DAYS = 7;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_AUTH_ATTEMPTS = 25;

const authAttempts = new Map<string, { count: number; resetAt: number }>();

interface AuthenticatedUser {
  id: string;
  email: string;
  display_name: string;
}

interface AuthedRequest extends Request {
  user?: AuthenticatedUser;
  sessionTokenHash?: string;
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hashHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hashHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const email = raw.trim().toLowerCase();
  if (email.length < 5 || email.length > 200) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

function isValidUuid(raw: unknown): raw is string {
  return (
    typeof raw === 'string' &&
    /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(raw)
  );
}

function checkRateLimit(req: Request, res: Response): boolean {
  const key = req.ip || 'unknown';
  const now = Date.now();
  const entry = authAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    authAttempts.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  entry.count += 1;
  if (entry.count > MAX_AUTH_ATTEMPTS) {
    res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message: 'Trop de tentatives. Patientez quelques minutes avant de réessayer.',
      },
    });
    return false;
  }
  return true;
}

function handleDbError(res: Response, err: unknown, fallbackMessage: string) {
  const error = err as Error & { statusCode?: number; code?: string };
  if (error?.code === 'CLOUD_NOT_CONFIGURED' || error?.statusCode === 503) {
    res.status(503).json({
      error: {
        code: 'CLOUD_NOT_CONFIGURED',
        message:
          'Base Neon non configurée. Ajoutez votre variable NEON_DATABASE_URL dans Settings > Secrets.',
      },
    });
    return;
  }
  console.error('Neon cloud sync error:', error?.message || err);
  res.status(500).json({
    error: {
      code: 'CLOUD_DB_ERROR',
      message: fallbackMessage,
    },
  });
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({
      error: { code: 'UNAUTHORIZED', message: 'Connexion requise pour accéder à la synchronisation.' },
    });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  if (token.length < 32) {
    res.status(401).json({
      error: { code: 'UNAUTHORIZED', message: 'Session invalide ou expirée.' },
    });
    return;
  }
  try {
    await ensureNeonSchema();
    const tokenHash = hashToken(token);
    const pool = getNeonPool();
    const { rows } = await pool.query<{
      user_id: string;
      email: string;
      display_name: string;
    }>(
      `SELECT u.id AS user_id, u.email, u.display_name
       FROM mm_sessions s
       JOIN mm_users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.expires_at > now()`,
      [tokenHash],
    );
    if (rows.length === 0) {
      res.status(401).json({
        error: { code: 'UNAUTHORIZED', message: 'Session expirée. Veuillez vous reconnecter.' },
      });
      return;
    }
    req.user = {
      id: rows[0].user_id,
      email: rows[0].email,
      display_name: rows[0].display_name,
    };
    req.sessionTokenHash = tokenHash;
    void pool
      .query('UPDATE mm_sessions SET last_seen_at = now() WHERE token_hash = $1', [tokenHash])
      .catch(() => {});
    next();
  } catch (err) {
    handleDbError(res, err, 'Impossible de vérifier votre session Cloud.');
  }
}

function validateWorkspaceState(raw: unknown): { ok: true; workspaceId: string; workspaceName: string } | { ok: false; message: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, message: 'État de workspace manquant.' };
  }
  const db = raw as Record<string, unknown>;
  const ws = db.workspace as Record<string, unknown> | undefined;
  if (!ws || !isValidUuid(ws.id) || typeof ws.name !== 'string' || !ws.name.trim()) {
    return { ok: false, message: 'Métadonnées de workspace invalides.' };
  }
  const requiredArrays = [
    'projects',
    'sources',
    'project_sources',
    'source_chunks',
    'documents',
    'document_versions',
    'decisions',
    'decision_revisions',
    'knowledge_items',
    'open_questions',
    'provenances',
    'relations',
    'events',
    'snapshots',
  ];
  for (const key of requiredArrays) {
    if (!Array.isArray(db[key])) {
      return { ok: false, message: `Structure incomplète pour la synchronisation (${key}).` };
    }
  }
  return { ok: true, workspaceId: ws.id, workspaceName: ws.name.trim().slice(0, 120) };
}

export function createCloudSyncRouter(): Router {
  const router = express.Router();

  // Status check (never leaks secrets or connection details)
  router.get('/cloud/status', (_req, res) => {
    res.json({
      provider: 'neon-postgresql',
      configured: isNeonConfigured(),
    });
  });

  // Register account
  router.post('/auth/register', async (req, res) => {
    if (!checkRateLimit(req, res)) return;
    const email = normalizeEmail(req.body?.email);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const displayName =
      typeof req.body?.display_name === 'string' && req.body.display_name.trim()
        ? req.body.display_name.trim().slice(0, 80)
        : email?.split('@')[0] || 'Utilisateur';
    const deviceId =
      typeof req.body?.device_id === 'string' && req.body.device_id.trim()
        ? req.body.device_id.trim().slice(0, 80)
        : 'web-browser';
    const deviceLabel =
      typeof req.body?.device_label === 'string' && req.body.device_label.trim()
        ? req.body.device_label.trim().slice(0, 80)
        : 'Navigateur Web';

    if (!email) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Adresse e-mail invalide.' } });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Le mot de passe doit contenir au moins 8 caractères.' },
      });
      return;
    }

    try {
      const result = await withNeonTransaction(async (client) => {
        const existing = await client.query('SELECT id FROM mm_users WHERE email = $1', [email]);
        if (existing.rows.length > 0) {
          return { conflict: true as const };
        }
        const userId = crypto.randomUUID();
        const passwordHash = hashPassword(password);
        await client.query(
          'INSERT INTO mm_users (id, email, display_name, password_hash) VALUES ($1, $2, $3, $4)',
          [userId, email, displayName, passwordHash],
        );

        const rawToken = crypto.randomBytes(32).toString('hex');
        const tokenHash = hashToken(rawToken);
        const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 86400 * 1000).toISOString();
        await client.query(
          `INSERT INTO mm_sessions (token_hash, user_id, device_id, device_label, expires_at)
           VALUES ($1, $2, $3, $4, $5)`,
          [tokenHash, userId, deviceId, deviceLabel, expiresAt],
        );

        return {
          conflict: false as const,
          token: rawToken,
          user: { id: userId, email, display_name: displayName },
        };
      });

      if (result.conflict) {
        res.status(409).json({
          error: {
            code: 'EMAIL_EXISTS',
            message: 'Un compte existe déjà avec cette adresse e-mail. Connectez-vous.',
          },
        });
        return;
      }

      res.status(201).json({
        token: result.token,
        user: result.user,
      });
    } catch (err) {
      handleDbError(res, err, 'Impossible de créer le compte sur la base Cloud.');
    }
  });

  // Login account
  router.post('/auth/login', async (req, res) => {
    if (!checkRateLimit(req, res)) return;
    const email = normalizeEmail(req.body?.email);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const deviceId =
      typeof req.body?.device_id === 'string' && req.body.device_id.trim()
        ? req.body.device_id.trim().slice(0, 80)
        : 'web-browser';
    const deviceLabel =
      typeof req.body?.device_label === 'string' && req.body.device_label.trim()
        ? req.body.device_label.trim().slice(0, 80)
        : 'Navigateur Web';

    if (!email || !password) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'E-mail et mot de passe requis.' },
      });
      return;
    }

    try {
      await ensureNeonSchema();
      const pool = getNeonPool();
      const { rows } = await pool.query<{
        id: string;
        email: string;
        display_name: string;
        password_hash: string;
      }>('SELECT id, email, display_name, password_hash FROM mm_users WHERE email = $1', [email]);

      if (rows.length === 0 || !verifyPassword(password, rows[0].password_hash)) {
        res.status(401).json({
          error: { code: 'INVALID_CREDENTIALS', message: 'Identifiants incorrects.' },
        });
        return;
      }

      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 86400 * 1000).toISOString();

      await pool.query(
        `INSERT INTO mm_sessions (token_hash, user_id, device_id, device_label, expires_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [tokenHash, rows[0].id, deviceId, deviceLabel, expiresAt],
      );

      res.json({
        token: rawToken,
        user: {
          id: rows[0].id,
          email: rows[0].email,
          display_name: rows[0].display_name,
        },
      });
    } catch (err) {
      handleDbError(res, err, 'Impossible de vous connecter à la base Cloud.');
    }
  });

  // Logout
  router.post('/auth/logout', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const pool = getNeonPool();
      await pool.query('DELETE FROM mm_sessions WHERE token_hash = $1', [req.sessionTokenHash]);
      res.json({ ok: true });
    } catch (err) {
      handleDbError(res, err, 'Erreur lors de la déconnexion.');
    }
  });

  // Current user + remote sync summary
  router.get('/auth/me', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const pool = getNeonPool();
      const wsRes = await pool.query<{
        id: string;
        name: string;
        workspace_revision: string;
        updated_at: string;
        updated_by_device_id: string | null;
      }>(
        `SELECT id, name, workspace_revision, updated_at, updated_by_device_id
         FROM mm_workspaces
         WHERE owner_user_id = $1`,
        [req.user!.id],
      );

      if (wsRes.rows.length === 0) {
        res.json({
          user: req.user,
          workspace_meta: null,
          devices: [],
          recent_syncs: [],
        });
        return;
      }

      const ws = wsRes.rows[0];
      const [devicesRes, opsRes] = await Promise.all([
        pool.query<{
          id: string;
          label: string;
          last_sync_revision: string;
          last_seen_at: string;
        }>(
          `SELECT id, label, last_sync_revision, last_seen_at
           FROM mm_devices
           WHERE workspace_id = $1
           ORDER BY last_seen_at DESC
           LIMIT 20`,
          [ws.id],
        ),
        pool.query<{
          seq: string;
          device_id: string;
          action: string;
          summary: string;
          created_at: string;
        }>(
          `SELECT seq, device_id, action, summary, created_at
           FROM mm_sync_operations
           WHERE workspace_id = $1
           ORDER BY seq DESC
           LIMIT 10`,
          [ws.id],
        ),
      ]);

      res.json({
        user: req.user,
        workspace_meta: {
          id: ws.id,
          name: ws.name,
          workspace_revision: Number(ws.workspace_revision),
          updated_at: ws.updated_at,
          updated_by_device_id: ws.updated_by_device_id,
        },
        devices: devicesRes.rows.map((d) => ({
          id: d.id,
          label: d.label,
          last_sync_revision: Number(d.last_sync_revision),
          last_seen_at: d.last_seen_at,
        })),
        recent_syncs: opsRes.rows.map((o) => ({
          seq: Number(o.seq),
          device_id: o.device_id,
          action: o.action,
          summary: o.summary,
          created_at: o.created_at,
        })),
      });
    } catch (err) {
      handleDbError(res, err, 'Impossible de lire l’état de synchronisation.');
    }
  });

  // Pull authenticated user's remote workspace
  router.get('/sync/pull', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const pool = getNeonPool();
      const wsRes = await pool.query<{
        id: string;
        name: string;
        workspace_revision: string;
        state_json: unknown;
        updated_at: string;
        updated_by_device_id: string | null;
      }>(
        `SELECT id, name, workspace_revision, state_json, updated_at, updated_by_device_id
         FROM mm_workspaces
         WHERE owner_user_id = $1`,
        [req.user!.id],
      );

      if (wsRes.rows.length === 0) {
        res.json({
          exists: false,
          workspace_revision: 0,
          state: null,
          devices: [],
          recent_syncs: [],
        });
        return;
      }

      const ws = wsRes.rows[0];
      const [devicesRes, opsRes] = await Promise.all([
        pool.query(
          `SELECT id, label, last_sync_revision, last_seen_at
           FROM mm_devices WHERE workspace_id = $1 ORDER BY last_seen_at DESC LIMIT 20`,
          [ws.id],
        ),
        pool.query(
          `SELECT seq, device_id, action, summary, created_at
           FROM mm_sync_operations WHERE workspace_id = $1 ORDER BY seq DESC LIMIT 10`,
          [ws.id],
        ),
      ]);

      res.json({
        exists: true,
        workspace_revision: Number(ws.workspace_revision),
        updated_at: ws.updated_at,
        updated_by_device_id: ws.updated_by_device_id,
        state: ws.state_json,
        devices: devicesRes.rows.map((d) => ({
          id: d.id,
          label: d.label,
          last_sync_revision: Number(d.last_sync_revision),
          last_seen_at: d.last_seen_at,
        })),
        recent_syncs: opsRes.rows.map((o) => ({
          seq: Number(o.seq),
          device_id: o.device_id,
          action: o.action,
          summary: o.summary,
          created_at: o.created_at,
        })),
      });
    } catch (err) {
      handleDbError(res, err, 'Échec de récupération de votre espace Cloud.');
    }
  });

  // Push local workspace with optimistic locking (monotonic revision + conflict detection)
  router.post(
    '/sync/push',
    requireAuth,
    async (req: AuthedRequest, res) => {
      const operationId = isValidUuid(req.body?.operation_id)
        ? req.body.operation_id
        : crypto.randomUUID();
      const deviceId =
        typeof req.body?.device_id === 'string' && req.body.device_id.trim()
          ? req.body.device_id.trim().slice(0, 80)
          : 'web-browser';
      const deviceLabel =
        typeof req.body?.device_label === 'string' && req.body.device_label.trim()
          ? req.body.device_label.trim().slice(0, 80)
          : 'Navigateur Web';
      const expectedRevision =
        typeof req.body?.expected_revision === 'number' && Number.isInteger(req.body.expected_revision)
          ? req.body.expected_revision
          : 0;
      const force = Boolean(req.body?.force);
      const summary =
        typeof req.body?.summary === 'string' && req.body.summary.trim()
          ? req.body.summary.trim().slice(0, 160)
          : 'Synchronisation locale → Cloud';

      const validated = validateWorkspaceState(req.body?.state);
      if (!validated.ok) {
        res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: validated.message } });
        return;
      }

      try {
        const outcome = await withNeonTransaction(async (client) => {
          const existingRes = await client.query<{
            id: string;
            workspace_revision: string;
            state_json: unknown;
            updated_at: string;
            updated_by_device_id: string | null;
          }>(
            `SELECT id, workspace_revision, state_json, updated_at, updated_by_device_id
             FROM mm_workspaces
             WHERE owner_user_id = $1
             FOR UPDATE`,
            [req.user!.id],
          );

          // Bootstrap local -> Cloud on first push (server-generated row ID prevents cross-user collisions on seeded backups)
          if (existingRes.rows.length === 0) {
            const wsId = crypto.randomUUID();
            const nextRev = 1;
            await client.query(
              `INSERT INTO mm_workspaces (id, owner_user_id, name, workspace_revision, state_json, updated_by_device_id)
               VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
              [wsId, req.user!.id, validated.workspaceName, nextRev, JSON.stringify(req.body.state), deviceId],
            );
            await client.query(
              `INSERT INTO mm_devices (workspace_id, id, label, last_sync_revision, last_seen_at)
               VALUES ($1, $2, $3, $4, now())
               ON CONFLICT (workspace_id, id)
               DO UPDATE SET label = EXCLUDED.label, last_sync_revision = EXCLUDED.last_sync_revision, last_seen_at = now()`,
              [wsId, deviceId, deviceLabel, nextRev],
            );
            await client.query(
              `INSERT INTO mm_sync_operations (workspace_id, seq, operation_id, device_id, action, summary)
               VALUES ($1, $2, $3, $4, 'bootstrap', $5)`,
              [wsId, nextRev, operationId, deviceId, summary],
            );
            return {
              kind: 'ok' as const,
              workspaceId: wsId,
              workspace_revision: nextRev,
              action: 'bootstrap',
            };
          }

          const row = existingRes.rows[0];
          const remoteRev = Number(row.workspace_revision);

          // Idempotency check (retry of already-committed operation_id)
          const dupOp = await client.query<{ seq: string }>(
            'SELECT seq FROM mm_sync_operations WHERE workspace_id = $1 AND operation_id = $2',
            [row.id, operationId],
          );
          if (dupOp.rows.length > 0) {
            return {
              kind: 'ok' as const,
              workspaceId: row.id,
              workspace_revision: remoteRev,
              action: 'idempotent_replay',
            };
          }

          // Optimistic concurrency conflict check (no silent overwrite!)
          if (!force && remoteRev !== expectedRevision) {
            return {
              kind: 'conflict' as const,
              remote_revision: remoteRev,
              remote_updated_at: row.updated_at,
              remote_device_id: row.updated_by_device_id,
              remote_state: row.state_json,
            };
          }

          const nextRev = remoteRev + 1;
          await client.query(
            `UPDATE mm_workspaces
             SET name = $1, workspace_revision = $2, state_json = $3::jsonb, updated_at = now(), updated_by_device_id = $4
             WHERE id = $5 AND owner_user_id = $6`,
            [validated.workspaceName, nextRev, JSON.stringify(req.body.state), deviceId, row.id, req.user!.id],
          );
          await client.query(
            `INSERT INTO mm_devices (workspace_id, id, label, last_sync_revision, last_seen_at)
             VALUES ($1, $2, $3, $4, now())
             ON CONFLICT (workspace_id, id)
             DO UPDATE SET label = EXCLUDED.label, last_sync_revision = EXCLUDED.last_sync_revision, last_seen_at = now()`,
            [row.id, deviceId, deviceLabel, nextRev],
          );
          await client.query(
            `INSERT INTO mm_sync_operations (workspace_id, seq, operation_id, device_id, action, summary)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [row.id, nextRev, operationId, deviceId, force ? 'conflict_override' : 'push', summary],
          );

          return {
            kind: 'ok' as const,
            workspaceId: row.id,
            workspace_revision: nextRev,
            action: force ? 'conflict_override' : 'push',
          };
        });

        if (outcome.kind === 'conflict') {
          res.status(409).json({
            error: {
              code: 'REVISION_CONFLICT',
              message:
                'Une version plus récente existe dans le Cloud (modifiée depuis un autre appareil). Choisissez comment résoudre le conflit.',
            },
            remote_revision: outcome.remote_revision,
            remote_updated_at: outcome.remote_updated_at,
            remote_device_id: outcome.remote_device_id,
            remote_state: outcome.remote_state,
          });
          return;
        }

        const pool = getNeonPool();
        const [devicesRes, opsRes] = await Promise.all([
          pool.query(
            `SELECT id, label, last_sync_revision, last_seen_at
             FROM mm_devices WHERE workspace_id = $1 ORDER BY last_seen_at DESC LIMIT 20`,
            [outcome.workspaceId],
          ),
          pool.query(
            `SELECT seq, device_id, action, summary, created_at
             FROM mm_sync_operations WHERE workspace_id = $1 ORDER BY seq DESC LIMIT 10`,
            [outcome.workspaceId],
          ),
        ]);

        res.json({
          workspace_revision: outcome.workspace_revision,
          action: outcome.action,
          synced_at: new Date().toISOString(),
          devices: devicesRes.rows.map((d) => ({
            id: d.id,
            label: d.label,
            last_sync_revision: Number(d.last_sync_revision),
            last_seen_at: d.last_seen_at,
          })),
          recent_syncs: opsRes.rows.map((o) => ({
            seq: Number(o.seq),
            device_id: o.device_id,
            action: o.action,
            summary: o.summary,
            created_at: o.created_at,
          })),
        });
      } catch (err) {
        handleDbError(res, err, 'Échec de l’envoi vers la base Cloud.');
      }
    },
  );

  return router;
}
