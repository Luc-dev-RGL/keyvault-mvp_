import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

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
