import { Request, Response } from 'express';
import { env } from '../../config/env.js';
import { hashToken } from '../../lib/tokens.js';
import { HttpError, asyncHandler } from '../../middlewares/errors.js';
import * as authService from './auth.service.js';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  updateProfileSchema,
} from './auth.schemas.js';

function requireUser(req: Request): { userId: string; sessionId: string } {
  if (!req.user || !req.authSession) {
    throw new HttpError(401, 'UNAUTHENTICATED', 'Authentification requise.');
  }
  return { userId: req.user.id, sessionId: req.authSession.id };
}

function setSessionCookie(res: Response, token: string, expiresAt: Date): void {
  res.cookie(env.SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.COOKIE_SECURE, // true en HTTPS ; exception documentée pour localhost HTTP
    path: '/',
    expires: expiresAt,
  });
}

function clearSessionCookie(res: Response): void {
  res.clearCookie(env.SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.COOKIE_SECURE,
    path: '/',
  });
}

// ── Public ──────────────────────────────────────────────────────────────

export const register = asyncHandler(async (req: Request, res: Response) => {
  const input = registerSchema.parse(req.body);
  const user = await authService.registerUser(input);
  res.status(201).json({ user });
});

export const login = asyncHandler(async (req: Request, res: Response) => {
  const input = loginSchema.parse(req.body);
  const user = await authService.authenticateUser(input.email, input.password);

  // Renouvellement du jeton à chaque connexion (nouvelle session en base).
  const session = await authService.createSession(user.id);
  setSessionCookie(res, session.token, session.expiresAt);

  res.status(200).json({ user });
});

export const forgotPassword = asyncHandler(async (req: Request, res: Response) => {
  const input = forgotPasswordSchema.parse(req.body);
  const result = await authService.requestPasswordReset(input.email);

  res.status(200).json({
    message: 'Si un compte existe pour cet email, un lien de réinitialisation a été généré.',
    ...(result.devResetToken
      ? { devResetUrl: `/reinitialisation?token=${result.devResetToken}` }
      : {}),
  });
});

export const resetPassword = asyncHandler(async (req: Request, res: Response) => {
  const input = resetPasswordSchema.parse(req.body);
  await authService.resetPassword(input.token, input.password);
  res.status(200).json({ message: 'Mot de passe réinitialisé. Vous pouvez vous connecter.' });
});

// ── Authentifié ─────────────────────────────────────────────────────────

export const me = asyncHandler(async (req: Request, res: Response) => {
  const { userId } = requireUser(req);
  const user = await authService.getCurrentUser(userId);
  res.status(200).json({ user });
});

export const updateProfile = asyncHandler(async (req: Request, res: Response) => {
  const { userId } = requireUser(req);
  const input = updateProfileSchema.parse(req.body);
  const user = await authService.updateProfile(userId, input.name);
  res.status(200).json({ user });
});

export const changePassword = asyncHandler(async (req: Request, res: Response) => {
  const { userId, sessionId } = requireUser(req);
  const input = changePasswordSchema.parse(req.body);
  const revokedCount = await authService.changePassword(
    userId,
    input.currentPassword,
    input.newPassword,
    sessionId,
  );
  res.status(200).json({
    message:
      revokedCount > 0
        ? `Mot de passe mis à jour. ${revokedCount} autre(s) session(s) révoquée(s).`
        : 'Mot de passe mis à jour.',
  });
});

export const logout = asyncHandler(async (req: Request, res: Response) => {
  const token = req.cookies?.[env.SESSION_COOKIE_NAME];
  if (token) {
    await authService.revokeSessionByToken(token);
  }
  clearSessionCookie(res);
  res.status(200).json({ message: 'Déconnexion effectuée.' });
});

export const listSessions = asyncHandler(async (req: Request, res: Response) => {
  const { userId } = requireUser(req);
  const sessions = await authService.listActiveSessions(userId);
  res.status(200).json({ sessions });
});

export const revokeOneSession = asyncHandler(async (req: Request, res: Response) => {
  const { userId } = requireUser(req);
  await authService.revokeSessionById(userId, req.params.id);
  res.status(200).json({ message: 'Session révoquée.' });
});
