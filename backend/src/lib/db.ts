import { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';
import { env } from '../config/env.js';

/**
 * Accès aux données — SQL brut, aucun ORM.
 *
 * C'est le SEUL point de contact entre l'application et le PostgreSQL local :
 * - `pool`             : pool de connexions créé à partir de `DATABASE_URL`
 *                        (postgresql://keyvault_app:***@localhost:5432/keyvault) ;
 * - `query()`          : requête SQL paramétrée ($1, $2, …) — jamais de
 *                        concaténation de chaînes (anti-injection SQL) ;
 * - `withTransaction()` : transaction SQL explicite (BEGIN / COMMIT / ROLLBACK),
 *                        pour les opérations atomiques multi-requêtes ;
 * - `closeDatabase()`  : fermeture propre du pool à l'arrêt du serveur.
 *
 * Le frontend React ne se connecte jamais directement à PostgreSQL.
 */

const pool = new Pool({
  connectionString: env.DATABASE_URL,
  max: 10, // connexions simultanées — largement suffisant pour un usage local
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  application_name: 'keyvault-backend',
});

// Un client inactif en erreur (redémarrage de PostgreSQL, réseau…) ne doit
// jamais faire planter le processus Node.js.
pool.on('error', (error) => {
  console.error('[db] erreur inattendue sur une connexion PostgreSQL :', error.message);
});

/** Exécute une requête SQL paramétrée sur le pool. */
export function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: readonly unknown[] = [],
): Promise<QueryResult<T>> {
  return pool.query(text, params as unknown[]);
}

/**
 * Contrat minimal partagé par le pool et un client de transaction :
 * les services peuvent recevoir l'un ou l'autre (utile pour les futurs
 * modules qui composeront plusieurs requêtes au sein d'une transaction).
 */
export interface DbClient {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: readonly unknown[],
  ): Promise<QueryResult<T>>;
}

/**
 * Exécute `fn` dans une transaction SQL :
 * BEGIN → fn() → COMMIT, ou ROLLBACK si `fn` échoue (l'erreur est relancée).
 */
export async function withTransaction<T>(fn: (tx: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/** Vérifie la connexion (utilisable pour un endpoint de santé détaillé). */
export async function checkDatabase(): Promise<{ database: string; now: Date }> {
  const result = await query<{ database: string; now: Date }>(
    'SELECT current_database() AS database, now() AS now',
  );
  return result.rows[0];
}

/** Ferme proprement le pool (arrêt gracieux du serveur). */
export async function closeDatabase(): Promise<void> {
  await pool.end();
}
