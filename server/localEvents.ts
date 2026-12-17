import fs from 'node:fs';
import path from 'node:path';
import type { Response } from 'express';
import { getLocalDataBaseDir, getLocalStoreMtimeMs } from './mcpService';

export type LocalStoreUpdateSource = 'api' | 'mcp' | 'disk';

export interface LocalEventHub {
  subscribe: (res: Response) => () => void;
  broadcastStoreUpdated: (mtimeMs: number, source: LocalStoreUpdateSource) => void;
  getClientCount: () => number;
}

const MAX_SSE_CLIENTS = 50;
const HEARTBEAT_INTERVAL_MS = 25_000;
const FS_WATCH_DEBOUNCE_MS = 60;

/**
 * Lightweight Server-Sent Events hub that pushes local store updates (< 50ms)
 * to open browser tabs whenever MCP (HTTP or stdio) or disk changes occur.
 * Starts fs.watch lazily only while at least one client is subscribed.
 */
export function createLocalEventHub(): LocalEventHub {
  const clients = new Set<Response>();
  let watcher: fs.FSWatcher | null = null;
  let watchDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  let lastBroadcastMtime = 0;

  const stopWatcherIfIdle = () => {
    if (clients.size > 0) return;
    if (watchDebounceTimer) {
      clearTimeout(watchDebounceTimer);
      watchDebounceTimer = null;
    }
    if (watcher) {
      try {
        watcher.close();
      } catch {
        // Ignore watcher close errors
      }
      watcher = null;
    }
  };

  const broadcastStoreUpdated = (mtimeMs: number, source: LocalStoreUpdateSource) => {
    if (mtimeMs <= 0) return;
    if (source === 'disk' && mtimeMs <= lastBroadcastMtime) {
      return;
    }
    if (mtimeMs > lastBroadcastMtime) {
      lastBroadcastMtime = mtimeMs;
    }
    if (clients.size === 0) return;

    const payload = `event: store_updated\ndata: ${JSON.stringify({
      mtime_ms: mtimeMs,
      source,
    })}\n\n`;

    for (const client of clients) {
      try {
        client.write(payload);
      } catch {
        clients.delete(client);
      }
    }
    stopWatcherIfIdle();
  };

  const ensureWatcherStarted = () => {
    if (watcher) return;
    const baseDir = getLocalDataBaseDir();
    try {
      fs.mkdirSync(baseDir, { recursive: true });
      watcher = fs.watch(baseDir, { persistent: false }, (_eventType, filename) => {
        if (filename) {
          const name = String(filename);
          if (name.endsWith('.tmp') || name.endsWith('.bak') || name.endsWith('-shm')) {
            return;
          }
        }
        if (watchDebounceTimer) clearTimeout(watchDebounceTimer);
        watchDebounceTimer = setTimeout(() => {
          watchDebounceTimer = null;
          const mtime = getLocalStoreMtimeMs();
          if (mtime > lastBroadcastMtime) {
            broadcastStoreUpdated(mtime, 'disk');
          }
        }, FS_WATCH_DEBOUNCE_MS);
        watchDebounceTimer.unref?.();
      });
      watcher.on('error', () => {
        stopWatcherIfIdle();
      });
    } catch {
      watcher = null;
    }
  };

  const heartbeat = setInterval(() => {
    if (clients.size === 0) return;
    for (const client of clients) {
      try {
        client.write(': keepalive\n\n');
      } catch {
        clients.delete(client);
      }
    }
    stopWatcherIfIdle();
  }, HEARTBEAT_INTERVAL_MS);
  heartbeat.unref?.();

  const subscribe = (res: Response): (() => void) => {
    if (clients.size >= MAX_SSE_CLIENTS) {
      const oldest = clients.values().next().value;
      if (oldest) {
        try {
          oldest.end();
        } catch {
          // Ignore
        }
        clients.delete(oldest);
      }
    }

    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const currentMtime = getLocalStoreMtimeMs();
    if (currentMtime > lastBroadcastMtime) {
      lastBroadcastMtime = currentMtime;
    }
    res.write(
      `event: ready\ndata: ${JSON.stringify({
        mtime_ms: currentMtime,
        watched_dir: path.basename(getLocalDataBaseDir()),
      })}\n\n`,
    );

    clients.add(res);
    ensureWatcherStarted();

    return () => {
      clients.delete(res);
      stopWatcherIfIdle();
    };
  };

  return {
    subscribe,
    broadcastStoreUpdated,
    getClientCount: () => clients.size,
  };
}
