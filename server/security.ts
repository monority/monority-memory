import type { NextFunction, Request, RequestHandler, Response } from 'express';

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  maxEntries?: number;
  code?: string;
  message?: string;
}

interface RateBucket {
  count: number;
  resetAt: number;
}

/**
 * Bounded, self-pruning in-memory rate limiter (no memory leak over long uptime).
 * Uses .unref() on the cleanup timer so CLI/test processes can exit cleanly.
 */
export function createRateLimiter(options: RateLimiterOptions): RequestHandler {
  const {
    windowMs,
    maxRequests,
    maxEntries = 5000,
    code = 'RATE_LIMITED',
    message = 'Trop de requêtes. Patientez quelques instants avant de réessayer.',
  } = options;

  const buckets = new Map<string, RateBucket>();

  const pruneExpired = (now: number) => {
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) {
        buckets.delete(key);
      }
    }
  };

  const timer = setInterval(() => pruneExpired(Date.now()), Math.max(30_000, windowMs));
  timer.unref?.();

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const key = req.ip || req.socket.remoteAddress || 'unknown';

    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      if (buckets.size >= maxEntries) {
        pruneExpired(now);
        if (buckets.size >= maxEntries) {
          const oldestKey = buckets.keys().next().value;
          if (oldestKey !== undefined) {
            buckets.delete(oldestKey);
          }
        }
      }
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }

    existing.count += 1;
    if (existing.count > maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: {
          code,
          message,
        },
      });
      return;
    }

    next();
  };
}

/**
 * Baseline HTTP security headers compatible with Vite dev mode and AI Studio preview iframe.
 * Intentionally omits X-Frame-Options: DENY / frame-ancestors 'none' so preview embedding works.
 */
export function securityHeadersMiddleware(): RequestHandler {
  const csp = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob:",
    "connect-src 'self' ws: wss:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');

  return (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Content-Security-Policy', csp);
    next();
  };
}

function isLoopbackHost(hostname: string): boolean {
  const normalized = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  return normalized === 'localhost' || normalized === '127.0.0.1' || normalized === '::1';
}

function isDockerBridgeHost(hostname: string): boolean {
  const normalized = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  return (
    normalized === 'host.docker.internal' ||
    normalized === 'gateway.docker.internal' ||
    normalized === 'monomory'
  );
}

function parseHostHeader(rawHost: string | undefined): { host: string; hostname: string } | null {
  if (!rawHost || typeof rawHost !== 'string') return null;
  const trimmed = rawHost.trim().toLowerCase();
  if (!trimmed || trimmed.includes('/') || trimmed.includes('@') || trimmed.includes(' ')) {
    return null;
  }
  try {
    const parsed = new URL(`http://${trimmed}`);
    return { host: parsed.host.toLowerCase(), hostname: parsed.hostname.toLowerCase() };
  } catch {
    return null;
  }
}

export interface LocalOriginGuardOptions {
  isAiStudioSandbox: boolean;
  jsonRpc?: boolean;
  /**
   * Optional dynamic predicate enabling Docker host bridge access (host.docker.internal)
   * strictly when server-side bearer authentication (MONORITY_MCP_TOKEN) is active.
   */
  allowDockerHost?: () => boolean;
}

/**
 * Protects local persistence (/api/local/*) and MCP (/api/mcp) endpoints against
 * cross-site browser requests and local DNS rebinding.
 * - Rejects invalid or non-loopback Host headers in local mode, except host.docker.internal
 *   when explicitly enabled via allowDockerHost() (with mandatory Bearer token on /api/mcp).
 * - Rejects cross-site Sec-Fetch-Site headers and browser Origins on Docker bridge requests.
 * - When Origin is present on loopback, verifies it matches the target Host (same port).
 * - Allows non-browser local/Docker CLI clients that omit Origin when Host is valid.
 */
export function createLocalOriginGuard(options: LocalOriginGuardOptions): RequestHandler {
  const { isAiStudioSandbox, jsonRpc = false, allowDockerHost } = options;

  const reject = (req: Request, res: Response, message: string) => {
    if (jsonRpc) {
      res.status(403).json({
        jsonrpc: '2.0',
        id: req.body?.id ?? null,
        error: { code: -32003, message },
      });
      return;
    }
    res.status(403).json({
      error: {
        code: 'FORBIDDEN_ORIGIN',
        message,
      },
    });
  };

  return (req: Request, res: Response, next: NextFunction) => {
    const rawForwardedHost = isAiStudioSandbox
      ? (Array.isArray(req.headers['x-forwarded-host'])
          ? req.headers['x-forwarded-host'][0]
          : req.headers['x-forwarded-host'])
      : undefined;
    const forwardedHost = rawForwardedHost?.split(',')[0]?.trim();
    const rawHost = forwardedHost || req.headers.host;
    const parsedHost = parseHostHeader(rawHost);

    if (!parsedHost) {
      reject(req, res, 'En-tête Host invalide.');
      return;
    }

    const dockerHost = isDockerBridgeHost(parsedHost.hostname);

    if (!isAiStudioSandbox && !isLoopbackHost(parsedHost.hostname)) {
      if (dockerHost) {
        if (!allowDockerHost?.()) {
          reject(
            req,
            res,
            'Accès Docker (host.docker.internal) refusé : configurez MONORITY_MCP_TOKEN sur le serveur hôte.',
          );
          return;
        }
      } else {
        reject(req, res, 'Accès restreint à localhost (127.0.0.1) uniquement.');
        return;
      }
    }

    const secFetchSite = req.headers['sec-fetch-site'];
    if (typeof secFetchSite === 'string' && secFetchSite.toLowerCase() === 'cross-site') {
      reject(req, res, 'Requête inter-sites refusée sur l’API locale.');
      return;
    }

    const originHeader = req.headers.origin;
    if (typeof originHeader === 'string' && originHeader.trim() !== '') {
      // Docker bridge host is strictly for non-browser CLI/MCP agents — never allow browser Origins
      if (dockerHost) {
        reject(req, res, 'Requêtes navigateur refusées sur le pont MCP Docker.');
        return;
      }

      let originUrl: URL;
      try {
        originUrl = new URL(originHeader);
      } catch {
        reject(req, res, 'En-tête Origin invalide.');
        return;
      }

      if (originUrl.protocol !== 'http:' && originUrl.protocol !== 'https:') {
        reject(req, res, 'Protocole Origin non autorisé.');
        return;
      }

      const originHost = originUrl.host.toLowerCase();
      const originMatchesHost = originHost === parsedHost.host;

      // Also allow localhost <-> 127.0.0.1 on the exact same port in local mode
      const originPort = originUrl.port || (originUrl.protocol === 'https:' ? '443' : '80');
      const hostPort = parsedHost.host.includes(':')
        ? parsedHost.host.slice(parsedHost.host.lastIndexOf(':') + 1)
        : '80';
      const bothLoopbackSamePort =
        !isAiStudioSandbox &&
        isLoopbackHost(originUrl.hostname) &&
        isLoopbackHost(parsedHost.hostname) &&
        originPort === hostPort;

      if (!originMatchesHost && !bothLoopbackSamePort) {
        reject(req, res, 'Origine non autorisée pour l’API locale.');
        return;
      }
    }

    next();
  };
}
