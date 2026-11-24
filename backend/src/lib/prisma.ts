import { PrismaClient } from '@prisma/client';

/**
 * Client Prisma — accès aux données confiné au backend Node.js.
 * Le frontend React ne se connecte jamais directement à PostgreSQL.
 */
declare global {
  // eslint-disable-next-line no-var
  var __keyvaultPrisma: PrismaClient | undefined;
}

export const prisma =
  globalThis.__keyvaultPrisma ??
  new PrismaClient({
    log: ['warn', 'error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalThis.__keyvaultPrisma = prisma;
}
