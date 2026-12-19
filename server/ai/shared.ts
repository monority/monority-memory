import { GoogleGenAI } from '@google/genai';

export const AI_MODEL_EXTRACTION = 'gemini-4-hydrogen';
export const AI_MODEL_EMBEDDING = 'gemini-embedding-2';
export const AI_PROVIDER = 'gemini';
export const PROMPT_VERSION_EXTRACT = 'extract-v1.0';
export const PROMPT_VERSION_RESUME = 'resume-v1.0';
export const PROMPT_VERSION_AUDIT = 'audit-v1.0';

let sharedClient: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error(
      'Clé API Gemini absente côté serveur. Définissez GEMINI_API_KEY dans votre environnement (.env) ou désactivez l’IA dans les Paramètres.',
    ) as Error & { statusCode?: number; code?: string };
    err.statusCode = 503;
    err.code = 'API_KEY_MISSING';
    throw err;
  }
  if (!sharedClient) {
    sharedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'monomory' } },
    });
  }
  return sharedClient;
}
