import 'dotenv/config';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { closeDatabase } from './lib/db.js';
import { createApp } from './app.js';

function main(): void {
  const app = createApp();

  const server = app.listen(env.PORT, () => {
    logger.info(`API KeyVault démarrée sur http://localhost:${env.PORT}/api/v1`, {
      nodeEnv: env.NODE_ENV,
      corsOrigins: env.corsOrigins.join(','),
    });
  });

  const shutdown = (signal: string): void => {
    logger.info(`Signal ${signal} reçu : arrêt en cours…`);
    server.close(async () => {
      await closeDatabase(); // ferme le pool de connexions PostgreSQL
      process.exit(0);
    });
    // Filet de sécurité : forcer l'arrêt si des connexions restent ouvertes
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main();
