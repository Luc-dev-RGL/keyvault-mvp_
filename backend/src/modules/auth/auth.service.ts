import { query, withTransaction } from '../../lib/db.js';
import { hashPassword, verifyPassword, fakeVerifyTiming } from '../../lib/password.js';
import { generateOpaqueToken, hashToken } from '../../lib/tokens.js';
import { env } from '../../config/env.js';
import { HttpError } from '../../middlewares/errors.js';

/**
 * Service d'identité — F01 (inscription/connexion), F02 (sessions),
 * F03 (compte et récupération).
 * SQL paramétré écrit à la main (aucun ORM) : chaque requête passe par le
 * pool PostgreSQL de `lib/db.ts`, jamais par concaténation de chaînes.
 * Messages d'erreur génériques, aucun journal contenant des identifiants secrets.
 */

const INVALID_CREDENTIALS = new HttpError(
  401,
  'INVALID_CREDENTIALS',
  'Email ou mot de passe incorrect.',
);

export interface SafeUser {
  id: string;
  name: string;
  normalizedEmail: string;
  status: 'ACTIVE' | 'SUSPENDED';
  createdAt: string;
}

/** Ligne SQL de la table `users` (colonnes snake_case, horodatages en Date UTC). */
type UserRow = {
  id: string;
  name: string;
  normalized_email: string;
  password_hash: string;
  status: 'ACTIVE' | 'SUSPENDED';
  created_at: Date;
  updated_at: Date;
};

const USER_COLUMNS = 'id, name, normalized_email, password_hash, status, created_at, updated_at';

function toSafeUser(user: UserRow): SafeUser {
  return {
    id: user.id,
    name: user.name,
    normalizedEmail: user.normalized_email,
    status: user.status,
    createdAt: user.created_at.toISOString(),
  };
}

/** Violation de contrainte d'unicité PostgreSQL (code SQLSTATE 23505). */
function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: string }).code === '23505';
}

// ── F01 — Inscription et connexion ──────────────────────────────────────

export async function registerUser(input: {
  name: string;
  email: string;
  password: string;
}): Promise<SafeUser> {
  // Le hachage est calculé AVANT l'insertion : la durée d'une tentative est
  // identique que l'email soit libre ou déjà pris (anti-énumération). La
  // contrainte UNIQUE de la base tranche définitivement les courses.
  const passwordHash = await hashPassword(input.password);

  try {
    const result = await query<UserRow>(
      `INSERT INTO users (name, normalized_email, password_hash)
       VALUES ($1, $2, $3)
       RETURNING ${USER_COLUMNS}`,
      [input.name, input.email, passwordHash],
    );
    return toSafeUser(result.rows[0]);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new HttpError(409, 'EMAIL_TAKEN', 'Un compte existe déjà avec cet email.');
    }
    throw error;
  }
}

export async function authenticateUser(email: string, password: string): Promise<SafeUser> {
  const result = await query<UserRow>(
    `SELECT ${USER_COLUMNS}
     FROM users
     WHERE normalized_email = $1`,
    [email],
  );
  const user = result.rows[0];

  if (!user) {
    await fakeVerifyTiming(); // égalise la durée de réponse (anti-énumération)
    throw INVALID_CREDENTIALS;
  }

  const valid = await verifyPassword(user.password_hash, password);
  if (!valid || user.status !== 'ACTIVE') {
    throw INVALID_CREDENTIALS;
  }

  return toSafeUser(user);
}

// ── F02 — Sessions opaques révocables ───────────────────────────────────

export interface CreatedSession {
  sessionId: string;
  token: string;
  expiresAt: Date;
}

/** Crée une session : jeton aléatoire, empreinte SHA-256 en base. */
export async function createSession(userId: string): Promise<CreatedSession> {
  const token = generateOpaqueToken();
  const expiresAt = new Date(Date.now() + env.SESSION_TTL_HOURS * 60 * 60 * 1000);

  const result = await query<{ id: string }>(
    `INSERT INTO sessions (user_id, token_hash, expires_at)
     VALUES ($1, $2, $3)
     RETURNING id`,
    [userId, hashToken(token), expiresAt],
  );

  return { sessionId: result.rows[0].id, token, expiresAt };
}

/** Révoque une session par empreinte du jeton (déconnexion). */
export async function revokeSessionByToken(token: string): Promise<void> {
  await query(
    `UPDATE sessions
     SET revoked_at = now()
     WHERE token_hash = $1 AND revoked_at IS NULL`,
    [hashToken(token)],
  );
}

/** Révoque toutes les sessions actives d'un utilisateur sauf la session courante. */
export async function revokeOtherSessions(userId: string, keepSessionId: string): Promise<number> {
  const result = await query(
    `UPDATE sessions
     SET revoked_at = now()
     WHERE user_id = $1 AND revoked_at IS NULL AND id <> $2`,
    [userId, keepSessionId],
  );
  return result.rowCount ?? 0;
}

/** Liste les sessions actives de l'utilisateur (écran Sécurité). */
export async function listActiveSessions(userId: string) {
  const result = await query<{ id: string; created_at: Date; expires_at: Date }>(
    `SELECT id, created_at, expires_at
     FROM sessions
     WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now()
     ORDER BY created_at DESC`,
    [userId],
  );

  return result.rows.map((row) => ({
    id: row.id,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
  }));
}

export async function revokeSessionById(userId: string, sessionId: string): Promise<void> {
  const result = await query(
    `UPDATE sessions
     SET revoked_at = now()
     WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL`,
    [sessionId, userId],
  );
  if ((result.rowCount ?? 0) === 0) {
    throw new HttpError(404, 'SESSION_NOT_FOUND', 'Session introuvable ou déjà révoquée.');
  }
}

// ── F03 — Compte et récupération ────────────────────────────────────────

/** Modification du mot de passe après vérification du mot de passe actuel. */
export async function changePassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
  currentSessionId: string,
): Promise<number> {
  const userResult = await query<UserRow>(
    `SELECT ${USER_COLUMNS}
     FROM users
     WHERE id = $1`,
    [userId],
  );
  const user = userResult.rows[0];
  if (!user) {
    throw new HttpError(401, 'UNAUTHENTICATED', 'Authentification requise.');
  }

  const valid = await verifyPassword(user.password_hash, currentPassword);
  if (!valid) {
    throw new HttpError(400, 'INVALID_PASSWORD', 'Mot de passe actuel incorrect.');
  }

  const passwordHash = await hashPassword(newPassword);

  // Transaction SQL explicite : le mot de passe et la révocation des autres
  // sessions réussissent ou échouent ensemble (BEGIN → COMMIT / ROLLBACK).
  return withTransaction(async (tx) => {
    await tx.query(`UPDATE users SET password_hash = $2 WHERE id = $1`, [userId, passwordHash]);

    const revoked = await tx.query(
      `UPDATE sessions
       SET revoked_at = now()
       WHERE user_id = $1 AND revoked_at IS NULL AND id <> $2`,
      [userId, currentSessionId],
    );
    return revoked.rowCount ?? 0;
  });
}

/**
 * Réinitialisation par lien court à usage unique.
 * Réponse générique (pas d'énumération d'emails). En développement local
 * uniquement, le lien est renvoyé pour aperçu strictement local — en
 * production, remplacer par un transport email réel.
 */
export async function requestPasswordReset(email: string): Promise<{ devResetToken?: string }> {
  const result = await query<{ id: string }>(
    `SELECT id FROM users WHERE normalized_email = $1`,
    [email],
  );
  const user = result.rows[0];
  if (!user) return {};

  const token = generateOpaqueToken();
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // validité 1 heure
  await query(
    `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [user.id, hashToken(token), expiresAt],
  );

  if (!env.isProd) return { devResetToken: token };
  return {};
}

export async function resetPassword(token: string, newPassword: string): Promise<void> {
  const now = new Date();
  const passwordHash = await hashPassword(newPassword);

  await withTransaction(async (tx) => {
    // Usage unique garanti au niveau SQL : la ligne n'est marquée « utilisée »
    // que si elle ne l'est pas déjà (WHERE used_at IS NULL) — une seconde
    // requête concurrente ne récupérera aucun enregistrement.
    const claimed = await tx.query<{ id: string; user_id: string }>(
      `UPDATE password_reset_tokens
       SET used_at = $1
       WHERE token_hash = $2 AND used_at IS NULL AND expires_at > $1
       RETURNING id, user_id`,
      [now, hashToken(token)],
    );
    const record = claimed.rows[0];
    if (!record) {
      throw new HttpError(400, 'INVALID_RESET_TOKEN', 'Lien invalide, expiré ou déjà utilisé.');
    }

    await tx.query(`UPDATE users SET password_hash = $2 WHERE id = $1`, [
      record.user_id,
      passwordHash,
    ]);

    // Changement sensible : révocation de toutes les sessions actives
    await tx.query(
      `UPDATE sessions
       SET revoked_at = $2
       WHERE user_id = $1 AND revoked_at IS NULL`,
      [record.user_id, now],
    );
  });
}

export async function updateProfile(userId: string, name: string): Promise<SafeUser> {
  // updated_at est maintenu automatiquement par le trigger PostgreSQL.
  const result = await query<UserRow>(
    `UPDATE users
     SET name = $2
     WHERE id = $1
     RETURNING ${USER_COLUMNS}`,
    [userId, name],
  );
  const user = result.rows[0];
  if (!user) {
    throw new HttpError(401, 'UNAUTHENTICATED', 'Session invalide.');
  }
  return toSafeUser(user);
}

export async function getCurrentUser(userId: string): Promise<SafeUser> {
  const result = await query<UserRow>(
    `SELECT ${USER_COLUMNS}
     FROM users
     WHERE id = $1`,
    [userId],
  );
  const user = result.rows[0];
  if (!user || user.status !== 'ACTIVE') {
    throw new HttpError(401, 'UNAUTHENTICATED', 'Session invalide.');
  }
  return toSafeUser(user);
}
