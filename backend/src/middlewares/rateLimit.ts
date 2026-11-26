import rateLimit from 'express-rate-limit';
import type { Request, Response } from 'express';
import { env } from '../config/env.js';
import { HttpError } from './errors.js';

/**
 * Limitation des tentatives (in-memory, suffisante pour le déploiement local).
 * Messages volontairement génériques — aucune information sur les comptes.
 */
function makeLimiter(windowMs: number, limit: number) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => env.NODE_ENV === 'test',
    handler: (_req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Trop de tentatives. Réessayez plus tard.',
        },
      });
    },
  });
}

/** Connexion : 10 tentatives par tranche de 15 minutes par IP. */
export const loginRateLimiter = makeLimiter(15 * 60 * 1000, 10);

/** Inscription : 20 créations de compte par heure par IP. */
export const registerRateLimiter = makeLimiter(60 * 60 * 1000, 20);

/** Récupération de compte et réinitialisation : 5 requêtes par heure par IP. */
export const passwordResetRateLimiter = makeLimiter(60 * 60 * 1000, 5);

function secretRateLimitHandler(_req: Request, res: Response): void {
  res.status(429).json({
    error: {
      code: 'RATE_LIMITED',
      message: 'Trop de tentatives. Réessayez plus tard.',
    },
  });
}

/** Révélation d’un secret : 30 requêtes par minute et par utilisateur. */
export const secretReadRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? req.ip ?? 'unknown',
  skip: () => env.NODE_ENV === 'test',
  handler: secretRateLimitHandler,
});

const EXPORT_QUOTA_LIMIT = 100;
const EXPORT_QUOTA_WINDOW_MS = 60 * 1000;
const exportQuotas = new Map<string, { count: number; resetAt: number }>();

setInterval(() => {
  const now = Date.now();
  for (const [userId, quota] of exportQuotas) {
    if (quota.resetAt <= now) exportQuotas.delete(userId);
  }
}, EXPORT_QUOTA_WINDOW_MS).unref();

export async function consumeSecretExportQuota(userId: string, secretCount: number): Promise<void> {
  if (secretCount <= 0) return;
  const now = Date.now();
  const quota = exportQuotas.get(userId);
  const current = quota && quota.resetAt > now ? quota : { count: 0, resetAt: now + EXPORT_QUOTA_WINDOW_MS };
  if (current.count + secretCount > EXPORT_QUOTA_LIMIT) {
    throw new HttpError(429, 'RATE_LIMITED', 'Quota d’export atteint. Réessayez dans une minute.');
  }
  current.count += secretCount;
  exportQuotas.set(userId, current);
}
