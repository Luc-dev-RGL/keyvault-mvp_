import { prisma } from '../../lib/prisma.js';
import { hashPassword, verifyPassword, fakeVerifyTiming } from '../../lib/password.js';
import { generateOpaqueToken, hashToken } from '../../lib/tokens.js';
import { env } from '../../config/env.js';
import { HttpError } from '../../middlewares/errors.js';

/**
 * Service d'identité — F01 (inscription/connexion), F02 (sessions),
 * F03 (compte et récupération). Messages d'erreur génériques, aucun
 * journal contenant des identifiants secrets.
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

function toSafeUser(user: {
  id: string;
  name: string;
  normalizedEmail: string;
  status: 'ACTIVE' | 'SUSPENDED';
  createdAt: Date;
}): SafeUser {
  return {
    id: user.id,
    name: user.name,
    normalizedEmail: user.normalizedEmail,
    status: user.status,
    createdAt: user.createdAt.toISOString(),
  };
}

// ── F01 — Inscription et connexion ──────────────────────────────────────

export async function registerUser(input: {
  name: string;
  email: string;
  password: string;
}): Promise<SafeUser> {
  const existing = await prisma.user.findUnique({ where: { normalizedEmail: input.email } });
  if (existing) {
    throw new HttpError(409, 'EMAIL_TAKEN', 'Un compte existe déjà avec cet email.');
  }

  const passwordHash = await hashPassword(input.password);
  const user = await prisma.user.create({
    data: { name: input.name, normalizedEmail: input.email, passwordHash },
  });

  return toSafeUser(user);
}

export async function authenticateUser(email: string, password: string): Promise<SafeUser> {
  const user = await prisma.user.findUnique({ where: { normalizedEmail: email } });

  if (!user) {
    await fakeVerifyTiming(); // égalise la durée de réponse (anti-énumération)
    throw INVALID_CREDENTIALS;
  }

  const valid = await verifyPassword(user.passwordHash, password);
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

  const session = await prisma.session.create({
    data: { userId, tokenHash: hashToken(token), expiresAt },
  });

  return { sessionId: session.id, token, expiresAt };
}

/** Révoque une session par empreinte du jeton (déconnexion). */
export async function revokeSessionByToken(token: string): Promise<void> {
  await prisma.session.updateMany({
    where: { tokenHash: hashToken(token), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

/** Révoque toutes les sessions actives d'un utilisateur sauf la session courante. */
export async function revokeOtherSessions(userId: string, keepSessionId: string): Promise<number> {
  const result = await prisma.session.updateMany({
    where: { userId, revokedAt: null, id: { not: keepSessionId } },
    data: { revokedAt: new Date() },
  });
  return result.count;
}

/** Liste les sessions actives de l'utilisateur (écran Sécurité). */
export async function listActiveSessions(userId: string) {
  return prisma.session.findMany({
    where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: 'desc' },
    select: { id: true, createdAt: true, expiresAt: true },
  });
}

export async function revokeSessionById(userId: string, sessionId: string): Promise<void> {
  const result = await prisma.session.updateMany({
    where: { id: sessionId, userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (result.count === 0) {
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
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new HttpError(401, 'UNAUTHENTICATED', 'Authentification requise.');
  }

  const valid = await verifyPassword(user.passwordHash, currentPassword);
  if (!valid) {
    throw new HttpError(400, 'INVALID_PASSWORD', 'Mot de passe actuel incorrect.');
  }

  const passwordHash = await hashPassword(newPassword);
  const [, revoked] = await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
    prisma.session.updateMany({
      where: { userId, revokedAt: null, id: { not: currentSessionId } },
      data: { revokedAt: new Date() },
    }),
  ]);

  return revoked.count;
}

/**
 * Réinitialisation par lien court à usage unique.
 * Réponse générique (pas d'énumération d'emails). En développement local
 * uniquement, le lien est renvoyé pour aperçu strictement local — en
 * production, remplacer par un transport email réel.
 */
export async function requestPasswordReset(email: string): Promise<{ devResetToken?: string }> {
  const user = await prisma.user.findUnique({ where: { normalizedEmail: email } });
  if (!user) return {};

  const token = generateOpaqueToken();
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // validité 1 heure
  await prisma.passwordResetToken.create({
    data: { userId: user.id, tokenHash: hashToken(token), expiresAt },
  });

  if (!env.isProd) return { devResetToken: token };
  return {};
}

export async function resetPassword(token: string, newPassword: string): Promise<void> {
  const record = await prisma.passwordResetToken.findUnique({ where: { tokenHash: hashToken(token) } });
  const now = new Date();

  if (!record || record.usedAt || record.expiresAt <= now) {
    throw new HttpError(400, 'INVALID_RESET_TOKEN', 'Lien invalide, expiré ou déjà utilisé.');
  }

  const passwordHash = await hashPassword(newPassword);
  await prisma.$transaction([
    prisma.passwordResetToken.update({ where: { id: record.id }, data: { usedAt: now } }),
    prisma.user.update({ where: { id: record.userId }, data: { passwordHash } }),
    // Changement sensible : révocation de toutes les sessions actives
    prisma.session.updateMany({
      where: { userId: record.userId, revokedAt: null },
      data: { revokedAt: now },
    }),
  ]);
}

export async function updateProfile(userId: string, name: string): Promise<SafeUser> {
  const user = await prisma.user.update({ where: { id: userId }, data: { name } });
  return toSafeUser(user);
}

export async function getCurrentUser(userId: string): Promise<SafeUser> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || user.status !== 'ACTIVE') {
    throw new HttpError(401, 'UNAUTHENTICATED', 'Session invalide.');
  }
  return toSafeUser(user);
}
