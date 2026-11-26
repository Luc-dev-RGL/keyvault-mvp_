import 'dotenv/config';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const sqlDirectory = path.resolve(scriptDirectory, '../sql');
const connectionString = process.env.DATABASE_URL;
const legacyCollaborationChecksum = 'acd6439bd21eb78f7231ede49e7024909bf175d4393fcbd3a95207b7e9fe6270';

if (!connectionString) {
  console.error('DATABASE_URL est requis. Copiez backend/.env.example vers backend/.env.');
  process.exit(1);
}

const pool = new pg.Pool({ connectionString, max: 1, application_name: 'keyvault-migrations' });

function checksum(content) {
  return createHash('sha256').update(content).digest('hex');
}

function stripTransactionWrapper(content) {
  return content
    .replace(/^[ \t]*BEGIN[ \t]*;[ \t]*\r?$/gm, '')
    .replace(/^[ \t]*COMMIT[ \t]*;[ \t]*\r?$/gm, '');
}

async function tableExists(client, tableName) {
  const result = await client.query('SELECT to_regclass($1) IS NOT NULL AS present', [`public.${tableName}`]);
  return result.rows[0].present;
}

try {
  await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    filename TEXT PRIMARY KEY,
    checksum TEXT NOT NULL,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);

  const files = (await readdir(sqlDirectory))
    .filter((filename) => /^\d{3}_.*\.sql$/.test(filename))
    .sort();

  for (const filename of files) {
    const content = await readFile(path.join(sqlDirectory, filename), 'utf8');
    const digest = checksum(content);
    const applied = await pool.query('SELECT checksum FROM schema_migrations WHERE filename = $1', [filename]);

    if (applied.rowCount > 0) {
      if (applied.rows[0].checksum !== digest) {
        if (filename === '002_collaboration.sql' && applied.rows[0].checksum === legacyCollaborationChecksum) {
          console.log(`= ${filename} (classification historique déléguée à 003)`);
          continue;
        }
        throw new Error(`La migration ${filename} a déjà été appliquée avec un contenu différent.`);
      }
      console.log(`= ${filename} (déjà appliquée)`);
      continue;
    }

    const legacySchema =
      filename === '001_init.sql' &&
      (await Promise.all(['users', 'organizations', 'projects', 'secrets', 'access_requests'].map((table) => tableExists(pool, table)))).every(Boolean);
    if (legacySchema) {
      await pool.query('INSERT INTO schema_migrations (filename, checksum) VALUES ($1, $2)', [filename, digest]);
      console.log(`= ${filename} (schéma existant détecté, baseline enregistrée)`);
      continue;
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      if (filename === '003_scope_backfill.sql') {
        const legacyCollaboration = await client.query(
          `SELECT EXISTS (
             SELECT 1 FROM schema_migrations
             WHERE filename = '002_collaboration.sql' AND checksum = $1
           ) AS present`,
          [legacyCollaborationChecksum],
        );
        if (legacyCollaboration.rows[0].present && process.env.CONFIRM_LEGACY_ACCESS_SCOPE !== 'true') {
          const ambiguous = await client.query(
            `SELECT EXISTS (
               SELECT 1 FROM access_requests ar
               WHERE ar.scope_type = 'ENVIRONMENT'
                 AND NOT EXISTS (
                   SELECT 1 FROM access_request_secrets ars WHERE ars.request_id = ar.id
                 )
             ) AS present`,
          );
          if (ambiguous.rows[0].present) {
            throw new Error('Ancienne migration 002 détectée : vérifiez les demandes ENVIRONMENT sans secrets explicites, puis relancez avec CONFIRM_LEGACY_ACCESS_SCOPE=true pour confirmer leur classification.');
          }
        }
      }
      await client.query(stripTransactionWrapper(content));
      await client.query('INSERT INTO schema_migrations (filename, checksum) VALUES ($1, $2)', [filename, digest]);
      await client.query('COMMIT');
      console.log(`+ ${filename}`);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  console.log('Migrations PostgreSQL terminées.');
} catch (error) {
  console.error('Échec des migrations :', error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
