import { z } from 'zod';

/**
 * Configuration du serveur validée par Zod au démarrage.
 * Toute variable manquante ou invalide provoque un arrêt immédiat avec un
 * message explicite — pas de valeur par défaut silencieuse pour les secrets.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL est requis.'),
  ENCRYPTION_MASTER_KEY: z.string().min(1, 'ENCRYPTION_MASTER_KEY est requis (32 octets, base64 ou hex).'),
  ENCRYPTION_KEY_VERSION: z.coerce.number().int().positive().default(1),
  SESSION_COOKIE_NAME: z.string().min(1).default('keyvault_session'),
  SESSION_TTL_HOURS: z.coerce.number().int().positive().max(24 * 31).default(168),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  COOKIE_SECURE: z
    .string()
    .default('false')
    .transform((value) => value === 'true'),
  ACCESS_REQUEST_TTL_MINUTES: z.coerce.number().int().positive().default(120),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Configuration invalide — variables d’environnement :');
  for (const issue of parsed.error.issues) {
    console.error(`  - ${issue.path.join('.') || '(racine)'} : ${issue.message}`);
  }
  process.exit(1);
}

export const env = {
  ...parsed.data,
  isProd: parsed.data.NODE_ENV === 'production',
  isDev: parsed.data.NODE_ENV === 'development',
  corsOrigins: parsed.data.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
} as const;

export type Env = typeof env;
