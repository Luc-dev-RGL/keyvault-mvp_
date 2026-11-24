import { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { prisma } from '../lib/prisma.js';
import { hashToken } from '../lib/tokens.js';
import { HttpError } from './errors.js';

/**
 * Authentification par session opaque :
 * 1. lit le cookie httpOnly ;
 * 2. retrouve la session par empreinte SHA-256 ;
 * 3. évalue dynamiquement expiration (expiresAt) et révocation (revokedAt) ;
 * 4. attache l'utilisateur à la requête.
 * Refus par défaut : sans session valide, aucun accès.
 */
export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const token = req.cookies?.[env.SESSION_COOKIE_NAME];
    if (!token) {
      throw new HttpError(401, 'UNAUTHENTICATED', 'Authentification requise.');
    }

    const session = await prisma.session.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: true },
    });

    const now = new Date();
    if (!session || session.revokedAt || session.expiresAt <= now || session.user.status !== 'ACTIVE') {
      throw new HttpError(401, 'UNAUTHENTICATED', 'Session absente, expirée ou révoquée.');
    }

    req.user = {
      id: session.user.id,
      name: session.user.name,
      normalizedEmail: session.user.normalizedEmail,
      status: session.user.status,
      createdAt: session.user.createdAt.toISOString(),
    };
    req.authSession = { id: session.id };

    next();
  } catch (error) {
    next(error);
  }
}
