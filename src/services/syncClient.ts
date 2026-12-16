import type { MemoryDatabase } from '../domain/types';

const DEVICE_META_KEY = 'monority_device_meta_v1';

export interface DeviceMeta {
  device_id: string;
  device_label: string;
  last_synced_revision: number;
  last_synced_at: string | null;
}

export interface CloudUser {
  id: string;
  email: string;
  display_name: string;
}

export interface CloudSession {
  token: string;
  user: CloudUser;
}

export interface CloudDevice {
  id: string;
  label: string;
  last_sync_revision: number;
  last_seen_at: string;
}

export interface CloudSyncLogEntry {
  seq: number;
  device_id: string;
  action: string;
  summary: string;
  created_at: string;
}

export interface CloudMeResponse {
  user: CloudUser;
  workspace_meta: {
    id: string;
    name: string;
    workspace_revision: number;
    updated_at: string;
    updated_by_device_id: string | null;
  } | null;
  devices: CloudDevice[];
  recent_syncs: CloudSyncLogEntry[];
}

export type PushSyncResult =
  | {
      status: 'ok';
      workspace_revision: number;
      action: string;
      synced_at: string;
      devices: CloudDevice[];
      recent_syncs: CloudSyncLogEntry[];
    }
  | {
      status: 'conflict';
      message: string;
      remote_revision: number;
      remote_updated_at: string;
      remote_device_id: string | null;
      remote_state: MemoryDatabase;
    };

export interface PullSyncResult {
  exists: boolean;
  workspace_revision: number;
  updated_at?: string;
  updated_by_device_id?: string | null;
  state: MemoryDatabase | null;
  devices: CloudDevice[];
  recent_syncs: CloudSyncLogEntry[];
}

export function loadDeviceMeta(): DeviceMeta {
  try {
    const raw = window.localStorage.getItem(DEVICE_META_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DeviceMeta>;
      if (parsed.device_id) {
        return {
          device_id: parsed.device_id,
          device_label: parsed.device_label || detectDefaultDeviceLabel(),
          last_synced_revision: typeof parsed.last_synced_revision === 'number' ? parsed.last_synced_revision : 0,
          last_synced_at: parsed.last_synced_at ?? null,
        };
      }
    }
  } catch {
    // Fallback below
  }
  const fresh: DeviceMeta = {
    device_id: crypto.randomUUID(),
    device_label: detectDefaultDeviceLabel(),
    last_synced_revision: 0,
    last_synced_at: null,
  };
  saveDeviceMeta(fresh);
  return fresh;
}

export function saveDeviceMeta(meta: DeviceMeta): void {
  try {
    window.localStorage.setItem(DEVICE_META_KEY, JSON.stringify(meta));
  } catch {
    // Non-fatal
  }
}

function detectDefaultDeviceLabel(): string {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (/Macintosh|Mac OS/i.test(ua)) return 'Navigateur · macOS';
  if (/Windows/i.test(ua)) return 'Navigateur · Windows';
  if (/Linux/i.test(ua)) return 'Navigateur · Linux';
  if (/iPhone|iPad/i.test(ua)) return 'Navigateur · iOS';
  if (/Android/i.test(ua)) return 'Navigateur · Android';
  return 'Navigateur Web';
}

async function apiRequest<T>(
  url: string,
  options: { method?: string; token?: string; body?: unknown } = {},
): Promise<{ status: number; data: T & { error?: { code?: string; message?: string } } }> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  const res = await fetch(url, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T & {
    error?: { code?: string; message?: string };
  };
  return { status: res.status, data };
}

export async function getCloudStatus(): Promise<{ provider: string; configured: boolean }> {
  const { status, data } = await apiRequest<{ provider: string; configured: boolean }>(
    '/api/cloud/status',
  );
  if (status >= 400) {
    return { provider: 'neon-postgresql', configured: false };
  }
  return data;
}

export async function registerCloudAccount(input: {
  email: string;
  password: string;
  display_name?: string;
  device_id: string;
  device_label: string;
}): Promise<CloudSession> {
  const { status, data } = await apiRequest<CloudSession>('/api/auth/register', {
    method: 'POST',
    body: input,
  });
  if (status >= 400) {
    throw new Error(data.error?.message || 'Impossible de créer le compte.');
  }
  return data;
}

export async function loginCloudAccount(input: {
  email: string;
  password: string;
  device_id: string;
  device_label: string;
}): Promise<CloudSession> {
  const { status, data } = await apiRequest<CloudSession>('/api/auth/login', {
    method: 'POST',
    body: input,
  });
  if (status >= 400) {
    throw new Error(data.error?.message || 'Connexion impossible.');
  }
  return data;
}

export async function logoutCloudAccount(token: string): Promise<void> {
  await apiRequest('/api/auth/logout', { method: 'POST', token });
}

export async function fetchCloudMe(token: string): Promise<CloudMeResponse> {
  const { status, data } = await apiRequest<CloudMeResponse>('/api/auth/me', { token });
  if (status >= 400) {
    throw new Error(data.error?.message || 'Impossible de vérifier votre compte Cloud.');
  }
  return data;
}

export async function pushWorkspaceToCloud(input: {
  token: string;
  device_id: string;
  device_label: string;
  expected_revision: number;
  state: MemoryDatabase;
  summary: string;
  force?: boolean;
}): Promise<PushSyncResult> {
  const { status, data } = await apiRequest<{
    workspace_revision: number;
    action: string;
    synced_at: string;
    devices: CloudDevice[];
    recent_syncs: CloudSyncLogEntry[];
    remote_revision?: number;
    remote_updated_at?: string;
    remote_device_id?: string | null;
    remote_state?: MemoryDatabase;
  }>('/api/sync/push', {
    method: 'POST',
    token: input.token,
    body: {
      operation_id: crypto.randomUUID(),
      device_id: input.device_id,
      device_label: input.device_label,
      expected_revision: input.expected_revision,
      state: input.state,
      summary: input.summary,
      force: Boolean(input.force),
    },
  });

  if (status === 409 && data.remote_state) {
    return {
      status: 'conflict',
      message: data.error?.message || 'Conflit de révision détecté avec la version Cloud.',
      remote_revision: data.remote_revision ?? 0,
      remote_updated_at: data.remote_updated_at ?? new Date().toISOString(),
      remote_device_id: data.remote_device_id ?? null,
      remote_state: data.remote_state,
    };
  }
  if (status >= 400) {
    throw new Error(data.error?.message || 'Échec de l’envoi vers le Cloud.');
  }
  return {
    status: 'ok',
    workspace_revision: data.workspace_revision,
    action: data.action,
    synced_at: data.synced_at,
    devices: data.devices,
    recent_syncs: data.recent_syncs,
  };
}

export async function pullWorkspaceFromCloud(token: string): Promise<PullSyncResult> {
  const { status, data } = await apiRequest<PullSyncResult>('/api/sync/pull', { token });
  if (status >= 400) {
    throw new Error(data.error?.message || 'Échec de récupération depuis le Cloud.');
  }
  return data;
}
