import { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { query } from '../lib/db.js';
import { hashToken } from '../lib/tokens.js';
import { HttpError } from './errors.js';

/** Ligne SQL issue de la jointure sessions ⋈ users (colonnes snake_case). */
type SessionWithUserRow = {
  session_id: string;
  revoked_at: Date | null;
  expires_at: Date;
  user_id: string;
  name: string;
  normalized_email: string;
  status: 'ACTIVE' | 'SUSPENDED';
  created_at: Date;
};

/**
 * Authentification par session opaque :
 * 1. lit le cookie httpOnly ;
 * 2. retrouve la session par empreinte SHA-256 (jointure SQL sessions ⋈ users) ;
 * 3. évalue dynamiquement l'expiration (expires_at) et la révocation (revoked_at) ;
 * 4. attache l'utilisateur à la requête.
 * Refus par défaut : sans session valide, aucun accès.
 */
export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const token = req.cookies?.[env.SESSION_COOKIE_NAME];
    if (!token) {
      throw new HttpError(401, 'UNAUTHENTICATED', 'Authentification requise.');
    }

    const result = await query<SessionWithUserRow>(
      `SELECT s.id AS session_id, s.revoked_at, s.expires_at,
              u.id AS user_id, u.name, u.normalized_email, u.status, u.created_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1
       LIMIT 1`,
      [hashToken(token)],
    );
    const row = result.rows[0];

    const now = new Date();
    if (!row || row.revoked_at || row.expires_at <= now || row.status !== 'ACTIVE') {
      throw new HttpError(401, 'UNAUTHENTICATED', 'Session absente, expirée ou révoquée.');
    }

    req.user = {
      id: row.user_id,
      name: row.name,
      normalizedEmail: row.normalized_email,
      status: row.status,
      createdAt: row.created_at.toISOString(),
    };
    req.authSession = { id: row.session_id };

    next();
  } catch (error) {
    next(error);
  }
}
