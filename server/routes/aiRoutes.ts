import express, { type Response, type Router } from 'express';
import {
  runCoherenceAudit,
  runResumeSynthesis,
  runSemanticSearch,
  runSourceExtraction,
} from '../aiService';
import { createLocalOriginGuard, createRateLimiter } from '../security';

function sendAiRouteError(
  res: Response,
  err: unknown,
  fallbackCode: string,
  fallbackMessage: string,
): void {
  const error = err as Error & { statusCode?: number; code?: string };
  const status = typeof error.statusCode === 'number' ? error.statusCode : 500;
  const msg = error.message || fallbackMessage;

  if (msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
    res.status(403).json({
      error: {
        code: 'API_KEY_INVALID',
        message: 'Clé API Gemini refusée. Vérifiez la variable d’environnement GEMINI_API_KEY.',
      },
    });
    return;
  }

  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message: 'Quota API temporairement atteint. Réessayez dans quelques instants.',
      },
    });
    return;
  }

  res.status(status).json({
    error: {
      code: error.code || fallbackCode,
      message: msg,
    },
  });
}

export function createAiRouter(): Router {
  const router = express.Router();

  const aiRateLimiter = createRateLimiter({
    windowMs: 5 * 60 * 1000,
    maxRequests: 30,
    code: 'RATE_LIMITED',
    message: 'Trop de requêtes d’analyse IA. Patientez quelques instants avant de réessayer.',
  });

  router.use(createLocalOriginGuard({}));
  router.use(aiRateLimiter);

  router.post('/extract', async (req, res) => {
    try {
      res.json(await runSourceExtraction(req.body));
    } catch (err) {
      sendAiRouteError(res, err, 'AI_EXTRACTION_FAILED', 'Erreur lors de l’analyse IA.');
    }
  });

  router.post('/resume', async (req, res) => {
    try {
      res.json(await runResumeSynthesis(req.body));
    } catch (err) {
      sendAiRouteError(res, err, 'AI_RESUME_FAILED', 'Erreur lors de la synthèse de reprise.');
    }
  });

  router.post('/semantic-search', async (req, res) => {
    try {
      res.json(await runSemanticSearch(req.body));
    } catch (err) {
      sendAiRouteError(
        res,
        err,
        'AI_SEMANTIC_SEARCH_FAILED',
        'Erreur lors de la recherche sémantique.',
      );
    }
  });

  router.post('/audit', async (req, res) => {
    try {
      res.json(await runCoherenceAudit(req.body));
    } catch (err) {
      sendAiRouteError(res, err, 'AI_AUDIT_FAILED', 'Erreur lors de l’audit de cohérence.');
    }
  });

  return router;
}
