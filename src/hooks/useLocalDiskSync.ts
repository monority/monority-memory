import { useCallback, useEffect, useRef, useState } from 'react';
import type { MemoryDatabase } from '../domain/types';
import { localRepository } from '../storage/localRepository';

export type RuntimeMode = 'local-app' | 'site-preview';

const DISK_SAVE_DEBOUNCE_MS = 300;

interface UseLocalDiskSyncOptions {
  onHydrateDb: (next: MemoryDatabase) => void;
  onSyncViewMode: (nextMode: 'landing' | 'app') => void;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
}

export function useLocalDiskSync({
  onHydrateDb,
  onSyncViewMode,
  onNotify,
}: UseLocalDiskSyncOptions) {
  const [runtimeMode, setRuntimeMode] = useState<RuntimeMode>(() => {
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    return host === 'localhost' || host === '127.0.0.1' || host === '::1'
      ? 'local-app'
      : 'site-preview';
  });

  const diskMtimeRef = useRef<number>(0);
  const diskSaveInFlightRef = useRef<boolean>(false);
  const pendingDiskDbRef = useRef<MemoryDatabase | null>(null);
  const diskSaveTimerRef = useRef<number | null>(null);

  const flushLocalDiskSave = useCallback((keepalive = false) => {
    const next = pendingDiskDbRef.current;
    if (!next) return;
    pendingDiskDbRef.current = null;
    if (diskSaveTimerRef.current !== null) {
      window.clearTimeout(diskSaveTimerRef.current);
      diskSaveTimerRef.current = null;
    }

    diskSaveInFlightRef.current = true;
    void fetch('/api/local/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state: next }),
      keepalive,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { mtime_ms?: number } | null) => {
        if (data && typeof data.mtime_ms === 'number') {
          diskMtimeRef.current = data.mtime_ms;
        }
      })
      .catch(() => {
        // Offline or preview fallback — localStorage already persisted
      })
      .finally(() => {
        diskSaveInFlightRef.current = false;
      });
  }, []);

  const persistToLocalDisk = useCallback(
    (next: MemoryDatabase) => {
      pendingDiskDbRef.current = next;
      if (diskSaveTimerRef.current !== null) {
        window.clearTimeout(diskSaveTimerRef.current);
      }
      diskSaveTimerRef.current = window.setTimeout(() => {
        diskSaveTimerRef.current = null;
        flushLocalDiskSave(false);
      }, DISK_SAVE_DEBOUNCE_MS);
    },
    [flushLocalDiskSave],
  );

  // Flush any debounced local disk save before page unload or tab hide
  useEffect(() => {
    if (runtimeMode !== 'local-app') return;
    const onPageHide = () => flushLocalDiskSave(true);
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushLocalDiskSave(true);
      }
    };
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisibility);
      flushLocalDiskSave(true);
    };
  }, [runtimeMode, flushLocalDiskSave]);

  // Detect server runtime mode (real local-app vs hosted site-preview) and hydrate from disk
  useEffect(() => {
    let cancelled = false;
    void fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then(async (health: { runtime_mode?: RuntimeMode } | null) => {
        if (cancelled || !health?.runtime_mode) return;
        const mode = health.runtime_mode;
        setRuntimeMode(mode);
        const params = new URLSearchParams(window.location.search);
        if (mode === 'local-app' && params.get('site') !== '1') {
          onSyncViewMode('app');
          try {
            const stateRes = await fetch('/api/local/state');
            if (!stateRes.ok || cancelled) return;
            const payload = (await stateRes.json()) as {
              state?: MemoryDatabase;
              mtime_ms?: number;
            };
            if (payload.state && !cancelled) {
              onHydrateDb(payload.state);
              localRepository.save(payload.state);
              if (typeof payload.mtime_ms === 'number') {
                diskMtimeRef.current = payload.mtime_ms;
              }
            }
          } catch {
            // Keep localStorage state if disk bridge unreachable
          }
        } else if (
          mode === 'site-preview' &&
          params.get('app') !== '1' &&
          !window.location.pathname.startsWith('/app')
        ) {
          const saved = window.sessionStorage.getItem('monority_view_mode');
          if (!saved && !window.matchMedia?.('(display-mode: standalone)').matches) {
            onSyncViewMode('landing');
          }
        }
      })
      .catch(() => {
        // Offline PWA startup — continue with localStorage
      });
    return () => {
      cancelled = true;
    };
  }, [onHydrateDb, onSyncViewMode]);

  // Real-time Server-Sent Events sync for MCP & local disk updates (zero idle polling)
  useEffect(() => {
    if (runtimeMode !== 'local-app' || typeof EventSource === 'undefined') return;
    let cancelled = false;

    const pullLatestFromDisk = (sourceLabel?: string) => {
      if (cancelled || diskSaveInFlightRef.current || pendingDiskDbRef.current) return;
      const since = diskMtimeRef.current;
      void fetch(`/api/local/state?since=${since}`)
        .then((r) => (r.ok ? r.json() : null))
        .then(
          (payload: { unchanged?: boolean; mtime_ms?: number; state?: MemoryDatabase } | null) => {
            if (cancelled || !payload || payload.unchanged || !payload.state) return;
            if (typeof payload.mtime_ms === 'number' && payload.mtime_ms <= diskMtimeRef.current) {
              return;
            }
            if (typeof payload.mtime_ms === 'number') {
              diskMtimeRef.current = payload.mtime_ms;
            }
            onHydrateDb(payload.state);
            localRepository.save(payload.state);
            onNotify(
              sourceLabel === 'mcp'
                ? 'Mémoire actualisée en temps réel (MCP).'
                : 'Mémoire synchronisée depuis le disque local.',
            );
          },
        )
        .catch(() => {
          // Ignore transient offline errors
        });
    };

    const eventSource = new EventSource('/api/local/events');
    const onStoreUpdated = (evt: MessageEvent) => {
      try {
        const data = JSON.parse(String(evt.data || '{}')) as {
          mtime_ms?: number;
          source?: string;
        };
        if (typeof data.mtime_ms === 'number' && data.mtime_ms <= diskMtimeRef.current) {
          return;
        }
        pullLatestFromDisk(data.source);
      } catch {
        pullLatestFromDisk();
      }
    };

    eventSource.addEventListener('store_updated', onStoreUpdated as EventListener);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        pullLatestFromDisk();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      eventSource.removeEventListener('store_updated', onStoreUpdated as EventListener);
      eventSource.close();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [runtimeMode, onHydrateDb, onNotify]);

  return {
    runtimeMode,
    persistToLocalDisk,
  };
}
