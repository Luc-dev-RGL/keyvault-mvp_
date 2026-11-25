import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { csrfProtection } from './middlewares/csrf.js';
import { errorHandler, notFoundHandler } from './middlewares/errors.js';
import { apiRouter } from './routes/index.js';

/**
 * Application Express — chaîne de middlewares strictement ordonnée :
 * en-têtes de sécurité → CORS restrictif → parsing → anti-CSRF → routes.
 */
export function createApp(): express.Express {
  const app = express();

  app.disable('x-powered-by');
  if (env.isProd) {
    app.set('trust proxy', 1); // derrière un reverse proxy HTTPS en production
  }

  app.use(
    helmet({
      // API JSON : pas de rendu HTML, CSP désactivée
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  app.use(
    cors({
      origin: env.corsOrigins, // liste blanche explicite — pas de '*'
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-Requested-With'],
    }),
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use(csrfProtection);

  app.use('/api/v1', apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
