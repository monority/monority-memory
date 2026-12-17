import { useCallback, useEffect, useState } from 'react';
import type { MemoryDatabase } from '../domain/types';
import type { CloudSession } from '../services/syncClient';
import { loadDeviceMeta, pushWorkspaceToCloud, saveDeviceMeta } from '../services/syncClient';

const PENDING_SYNC_STORAGE_KEY = 'monority_pending_sync_v1';

interface UseCloudAutoSyncOptions {
  db: MemoryDatabase;
  isOnline: boolean;
  cloudSession: CloudSession | null;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
}

export function useCloudAutoSync({
  db,
  isOnline,
  cloudSession,
  onNotify,
}: UseCloudAutoSyncOptions) {
  const [hasPendingCloudSync, setHasPendingCloudSync] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(PENDING_SYNC_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  const markPendingSync = useCallback((pending: boolean) => {
    setHasPendingCloudSync(pending);
    try {
      if (pending) window.localStorage.setItem(PENDING_SYNC_STORAGE_KEY, '1');
      else window.localStorage.removeItem(PENDING_SYNC_STORAGE_KEY);
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  // Automatically push queued offline changes to Neon when connectivity returns (never silently overwrites)
  useEffect(() => {
    if (!isOnline || !cloudSession || !hasPendingCloudSync) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const meta = loadDeviceMeta();
      try {
        const res = await pushWorkspaceToCloud({
          token: cloudSession.token,
          device_id: meta.device_id,
          device_label: meta.device_label,
          expected_revision: meta.last_synced_revision,
          state: db,
          summary: `Sync auto au retour en ligne (${db.projects.length} projet(s), ${db.decisions.length} décision(s))`,
          force: false,
        });
        if (cancelled) return;
        if (res.status === 'conflict') {
          onNotify(
            'Connexion rétablie : conflit de révision détecté dans le Cloud. Ouvrez Paramètres pour choisir la version.',
            'error',
          );
          return;
        }
        saveDeviceMeta({
          ...meta,
          last_synced_revision: res.workspace_revision,
          last_synced_at: res.synced_at,
        });
        markPendingSync(false);
        onNotify(`Synchronisation automatique effectuée vers Neon (rév. ${res.workspace_revision}).`);
      } catch {
        // Keep pending flag set for next reconnect or manual push
      }
    }, 1200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOnline, cloudSession, hasPendingCloudSync, db, markPendingSync, onNotify]);

  return {
    hasPendingCloudSync,
    markPendingSync,
  };
}
