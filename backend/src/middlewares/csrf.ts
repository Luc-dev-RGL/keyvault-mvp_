import { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { HttpError } from './errors.js';

const MUTATION_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Protection anti-CSRF sur les mutations authentifiées par cookie :
 * 1. l'en-tête Origin (s'il est présent) doit appartenir à la liste blanche ;
 * 2. les requêtes du client doivent porter l'en-tête personnalisé
 *    `X-Requested-With: XMLHttpRequest` — non envoyable cross-origin sans
 *    réponse CORS explicite, ce qui bloque les formulaires forgés.
 *
 * Le cookie de session est par ailleurs `SameSite=Lax`.
 */
export function csrfProtection(req: Request, _res: Response, next: NextFunction): void {
  if (!MUTATION_METHODS.has(req.method)) {
    next();
    return;
  }

  const origin = req.headers.origin;
  if (origin && !env.corsOrigins.includes(origin)) {
    next(new HttpError(403, 'ORIGIN_FORBIDDEN', 'Origine non autorisée.'));
    return;
  }

  const requestedWith = req.headers['x-requested-with'];
  if (requestedWith !== 'XMLHttpRequest') {
    next(
      new HttpError(403, 'CSRF_CHECK_FAILED', 'Requête de mutation invalide (protection anti-CSRF).'),
    );
    return;
  }

  next();
}
