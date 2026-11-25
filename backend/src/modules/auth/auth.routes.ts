import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth.js';
import { csrfProtection } from '../../middlewares/csrf.js';
import {
  loginRateLimiter,
  passwordResetRateLimiter,
  registerRateLimiter,
} from '../../middlewares/rateLimit.js';
import * as controller from './auth.controller.js';

export const authRouter = Router();

// Les réponses d'authentification ne doivent jamais être mises en cache.
authRouter.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

// Public (rate limiting + anti-CSRF sur les mutations)
authRouter.post('/register', registerRateLimiter, csrfProtection, controller.register);
authRouter.post('/login', loginRateLimiter, csrfProtection, controller.login);
authRouter.post(
  '/password/forgot',
  passwordResetRateLimiter,
  csrfProtection,
  controller.forgotPassword,
);
authRouter.post('/password/reset', passwordResetRateLimiter, csrfProtection, controller.resetPassword);

// Authentifié
authRouter.use(requireAuth);

authRouter.get('/me', controller.me);
authRouter.patch('/profile', csrfProtection, controller.updateProfile);
authRouter.post('/password/change', csrfProtection, controller.changePassword);
authRouter.post('/logout', csrfProtection, controller.logout);
authRouter.get('/sessions', controller.listSessions);
authRouter.delete('/sessions/:id', csrfProtection, controller.revokeOneSession);
