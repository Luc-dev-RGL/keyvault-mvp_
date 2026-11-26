import { decryptValue, encryptValue, type EncryptedPayload } from '../../lib/crypto.js';
import { query, withTransaction, type DbClient } from '../../lib/db.js';
import { parseEnvFile, serializeEnvFile } from '../../lib/envFile.js';
import { iso, isUniqueViolation } from '../../lib/validation.js';
import { HttpError } from '../../middlewares/errors.js';
import { consumeSecretExportQuota } from '../../middlewares/rateLimit.js';
import type { AuthUser } from '../../types/user.js';
import {
  getEffectiveSecretPermissions,
  getEnvironment,
  getProjectAccess,
  getSecret,
  requireMutableProject,
  requireProjectCapability,
  requireSecretPermission,
  type SecretPermissions,
  type SecretRow,
} from '../../services/authorization.js';
import { recordActivity } from '../../services/traceability.js';

type EncryptedSecretRow = SecretRow & EncryptedPayload & {
  ciphertext: string;
  nonce: string;
  auth_tag: string;
  encryption_key_version: number;
};

export interface SecretDto {
  id: string;
  environmentId: string;
  key: string;
  classification: 'CONFIDENTIAL' | 'INTERNAL';
  createdAt: string;
  updatedAt: string;
  updatedBy: { id: string; name: string } | null;
  permissions: SecretPermissions;
}

function toSecret(row: SecretRow, permissions: SecretPermissions): SecretDto {
  return {
    id: row.id,
    environmentId: row.environment_id,
    key: row.key,
    classification: row.classification,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    updatedBy: row.updated_by_id && row.updated_by_name ? { id: row.updated_by_id, name: row.updated_by_name } : null,
    permissions,
  };
}

const SECRET_METADATA_COLUMNS = `s.id, s.environment_id, s.key, s.classification, s.created_at, s.updated_at,
  s.updated_by_id, u.name AS updated_by_name`;

async function secretsInEnvironment(db: DbClient, environmentId: string): Promise<SecretRow[]> {
  const result = await db.query<SecretRow>(
    `SELECT ${SECRET_METADATA_COLUMNS}
     FROM secrets s LEFT JOIN users u ON u.id = s.updated_by_id
     WHERE s.environment_id = $1 ORDER BY s.key ASC`,
    [environmentId],
  );
  return result.rows;
}

export async function listSecrets(
  user: AuthUser,
  projectId: string,
  environmentId: string,
): Promise<{ secrets: SecretDto[] }> {
  const access = await getProjectAccess({ query }, user, projectId);
  requireProjectCapability(access, 'metadata');
  await getEnvironment({ query }, environmentId, projectId);
  const secrets = await secretsInEnvironment({ query }, environmentId);
  const effective = await getEffectiveSecretPermissions({ query }, user, access, environmentId, secrets);
  return { secrets: secrets.map((secret) => toSecret(secret, effective.get(secret.id)!)) };
}

export async function createSecret(
  user: AuthUser,
  projectId: string,
  environmentId: string,
  input: { key: string; value: string; classification?: 'CONFIDENTIAL' | 'INTERNAL' },
): Promise<{ secret: SecretDto }> {
  const encrypted = encryptValue(input.value);
  return withTransaction(async (tx) => {
    const access = await getProjectAccess(tx, user, projectId);
    requireProjectCapability(access, 'write');
    requireMutableProject(access);
    await getEnvironment(tx, environmentId, projectId);
    try {
      const created = await tx.query<{ id: string }>(
        `INSERT INTO secrets
           (environment_id, key, ciphertext, nonce, auth_tag, encryption_key_version,
            classification, created_by_id, updated_by_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8)
         RETURNING id`,
        [
          environmentId,
          input.key,
          encrypted.ciphertext,
          encrypted.nonce,
          encrypted.authTag,
          encrypted.keyVersion,
          input.classification ?? 'CONFIDENTIAL',
          user.id,
        ],
      );
      const secret = await getSecret(tx, created.rows[0].id, environmentId);
      await recordActivity(tx, user.id, access.project.organization_id, {
        projectId,
        environmentId,
        action: 'secret.created',
        targetId: secret.id,
        safeMetadata: { classification: secret.classification },
      });
      const effective = await getEffectiveSecretPermissions(tx, user, access, environmentId, [secret]);
      return { secret: toSecret(secret, effective.get(secret.id)!) };
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new HttpError(409, 'SECRET_KEY_EXISTS', 'Une variable porte déjà ce nom dans cet environnement.');
      }
      throw error;
    }
  });
}

export async function updateSecret(
  user: AuthUser,
  secretId: string,
  input: { key?: string; value?: string; classification?: 'CONFIDENTIAL' | 'INTERNAL' },
): Promise<{ secret: SecretDto }> {
  const secret = await getSecret({ query }, secretId);
  const environment = await getEnvironment({ query }, secret.environment_id);
  const encrypted = input.value !== undefined ? encryptValue(input.value) : null;
  return withTransaction(async (tx) => {
    const access = await getProjectAccess(tx, user, environment.project_id);
    requireProjectCapability(access, 'write');
    requireMutableProject(access);
    await requireSecretPermission(tx, user, access, environment.id, secretId, 'write');
    const assignments: string[] = [];
    const values: unknown[] = [secretId];
    if (input.key !== undefined) {
      values.push(input.key);
      assignments.push(`key = $${values.length}`);
    }
    if (input.classification !== undefined) {
      values.push(input.classification);
      assignments.push(`classification = $${values.length}`);
    }
    if (encrypted) {
      values.push(encrypted.ciphertext, encrypted.nonce, encrypted.authTag, encrypted.keyVersion);
      assignments.push(
        `ciphertext = $${values.length - 3}`,
        `nonce = $${values.length - 2}`,
        `auth_tag = $${values.length - 1}`,
        `encryption_key_version = $${values.length}`,
      );
    }
    values.push(user.id);
    assignments.push(`updated_by_id = $${values.length}`);
    try {
      const updated = await tx.query<{ id: string }>(
        `UPDATE secrets SET ${assignments.join(', ')} WHERE id = $1 RETURNING id`,
        values,
      );
      const row = await getSecret(tx, updated.rows[0].id, environment.id);
      await recordActivity(tx, user.id, access.project.organization_id, {
        projectId: environment.project_id,
        environmentId: environment.id,
        action: 'secret.updated',
        targetId: secretId,
        safeMetadata: { valueChanged: encrypted !== null },
      });
      const effective = await getEffectiveSecretPermissions(tx, user, access, environment.id, [row]);
      return { secret: toSecret(row, effective.get(row.id)!) };
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new HttpError(409, 'SECRET_KEY_EXISTS', 'Une variable porte déjà ce nom dans cet environnement.');
      }
      throw error;
    }
  });
}

export async function deleteSecret(user: AuthUser, secretId: string): Promise<void> {
  const secret = await getSecret({ query }, secretId);
  const environment = await getEnvironment({ query }, secret.environment_id);
  await withTransaction(async (tx) => {
    const access = await getProjectAccess(tx, user, environment.project_id);
    requireProjectCapability(access, 'write');
    requireMutableProject(access);
    await requireSecretPermission(tx, user, access, environment.id, secretId, 'write');
    const deleted = await tx.query(`DELETE FROM secrets WHERE id = $1`, [secretId]);
    if ((deleted.rowCount ?? 0) === 0) throw new HttpError(404, 'SECRET_NOT_FOUND', 'Ressource introuvable.');
    await recordActivity(tx, user.id, access.project.organization_id, {
      projectId: environment.project_id,
      environmentId: environment.id,
      action: 'secret.deleted',
      targetId: secretId,
    });
  });
}

export async function previewImport(
  user: AuthUser,
  environmentId: string,
  content: string,
): Promise<{ entries: Array<{ key: string; conflict: boolean }>; total: number; conflicts: number }> {
  const environment = await getEnvironment({ query }, environmentId);
  const access = await getProjectAccess({ query }, user, environment.project_id);
  requireProjectCapability(access, 'write');
  requireMutableProject(access);
  const entries = parseEnvFile(content);
  const existing = await query<{ key: string }>(
    `SELECT key FROM secrets WHERE environment_id = $1 AND key = ANY($2::text[])`,
    [environmentId, entries.map((entry) => entry.key)],
  );
  const keys = new Set(existing.rows.map((row) => row.key));
  const preview = entries.map(({ key }) => ({ key, conflict: keys.has(key) }));
  return {
    entries: preview,
    total: preview.length,
    conflicts: preview.filter((entry) => entry.conflict).length,
  };
}

export async function importSecrets(
  user: AuthUser,
  environmentId: string,
  content: string,
  overwrite: boolean,
): Promise<{ created: number; updated: number }> {
  const environment = await getEnvironment({ query }, environmentId);
  const entries = parseEnvFile(content);
  const encryptedEntries = entries.map((entry) => ({ key: entry.key, encrypted: encryptValue(entry.value) }));
  return withTransaction(async (tx) => {
    const access = await getProjectAccess(tx, user, environment.project_id);
    requireProjectCapability(access, 'write');
    requireMutableProject(access);
    await tx.query(`SELECT id FROM environments WHERE id = $1 FOR UPDATE`, [environmentId]);
    if (!overwrite && encryptedEntries.length > 0) {
      const conflicts = await tx.query(
        `SELECT key FROM secrets WHERE environment_id = $1 AND key = ANY($2::text[]) LIMIT 1`,
        [environmentId, encryptedEntries.map((entry) => entry.key)],
      );
      if (conflicts.rows[0]) {
        throw new HttpError(409, 'IMPORT_CONFLICT', 'Certaines variables existent déjà; activez overwrite pour les remplacer.');
      }
    }

    let created = 0;
    let updated = 0;
    for (const entry of encryptedEntries) {
      const conflictAction = overwrite
        ? `DO UPDATE SET
             ciphertext = EXCLUDED.ciphertext,
             nonce = EXCLUDED.nonce,
             auth_tag = EXCLUDED.auth_tag,
             encryption_key_version = EXCLUDED.encryption_key_version,
             updated_by_id = EXCLUDED.updated_by_id`
        : 'DO NOTHING';
      const result = await tx.query<{ inserted: boolean }>(
        `INSERT INTO secrets
           (environment_id, key, ciphertext, nonce, auth_tag, encryption_key_version,
            classification, created_by_id, updated_by_id)
         VALUES ($1, $2, $3, $4, $5, $6, 'CONFIDENTIAL', $7, $7)
         ON CONFLICT (environment_id, key) ${conflictAction}
         RETURNING (xmax = 0) AS inserted`,
        [
          environmentId,
          entry.key,
          entry.encrypted.ciphertext,
          entry.encrypted.nonce,
          entry.encrypted.authTag,
          entry.encrypted.keyVersion,
          user.id,
        ],
      );
      if (!result.rows[0]) {
        throw new HttpError(409, 'IMPORT_CONFLICT', 'Une variable a été créée pendant l’import; réessayez.');
      }
      if (result.rows[0].inserted) created += 1;
      else updated += 1;
    }
    await recordActivity(tx, user.id, access.project.organization_id, {
      projectId: environment.project_id,
      environmentId,
      action: 'secret.imported',
      targetId: environmentId,
      safeMetadata: { created, updated },
    });
    return { created, updated };
  });
}

export async function revealSecret(user: AuthUser, secretId: string): Promise<{ value: string }> {
  const secret = await getSecret({ query }, secretId);
  const environment = await getEnvironment({ query }, secret.environment_id);
  const access = await getProjectAccess({ query }, user, environment.project_id);
  await requireSecretPermission({ query }, user, access, environment.id, secretId, 'read');
  const result = await query<EncryptedSecretRow>(
    `SELECT ciphertext, nonce, auth_tag, encryption_key_version FROM secrets WHERE id = $1`,
    [secretId],
  );
  const row = result.rows[0];
  if (!row) throw new HttpError(404, 'SECRET_NOT_FOUND', 'Ressource introuvable.');
  try {
    const value = decryptValue({
      ciphertext: row.ciphertext,
      nonce: row.nonce,
      authTag: row.auth_tag,
      keyVersion: row.encryption_key_version,
    });
    await recordActivity({ query }, user.id, access.project.organization_id, {
      projectId: environment.project_id,
      environmentId: environment.id,
      action: 'secret.revealed',
      targetId: secretId,
    });
    return { value };
  } catch (error) {
    await recordActivity({ query }, user.id, access.project.organization_id, {
      projectId: environment.project_id,
      environmentId: environment.id,
      action: 'secret.revealed',
      targetId: secretId,
      result: 'FAILURE',
    });
    throw error;
  }
}

export const EXPORT_MAX_SECRETS = 100;

export async function exportSecrets(
  user: AuthUser,
  environmentId: string,
  secretIds?: string[],
): Promise<{ content: string; filename: string; count: number }> {
  const environment = await getEnvironment({ query }, environmentId);
  const access = await getProjectAccess({ query }, user, environment.project_id);
  requireProjectCapability(access, 'metadata');
  const rows = secretIds
    ? await query<{ id: string }>(
        `SELECT id FROM secrets WHERE environment_id = $1 AND id = ANY($2::uuid[])`,
        [environmentId, secretIds],
      )
    : await query<{ id: string }>(`SELECT id FROM secrets WHERE environment_id = $1 ORDER BY key ASC`, [environmentId]);
  if (secretIds && rows.rows.length !== new Set(secretIds).size) {
    throw new HttpError(404, 'SECRET_NOT_FOUND', 'Un ou plusieurs secrets sont hors de cet environnement.');
  }
  const effective = await getEffectiveSecretPermissions({ query }, user, access, environmentId, rows.rows);
  let authorizedIds = rows.rows.map((row) => row.id).filter((id) => effective.get(id)?.export);
  if (secretIds) {
    const denied = rows.rows.find((row) => !effective.get(row.id)?.export);
    if (denied) throw new HttpError(403, 'FORBIDDEN', 'Droit d’export insuffisant pour un secret sélectionné.');
    authorizedIds = rows.rows.map((row) => row.id);
  }
  if (authorizedIds.length === 0) {
    throw new HttpError(403, 'FORBIDDEN', 'Aucun secret autorisé à l’export.');
  }
  if (authorizedIds.length > EXPORT_MAX_SECRETS) {
    throw new HttpError(
      413,
      'EXPORT_TOO_LARGE',
      `Un export est limité à ${EXPORT_MAX_SECRETS} secrets. Sélectionnez un lot plus restreint.`,
    );
  }

  await consumeSecretExportQuota(user.id, authorizedIds.length);

  const encrypted = await query<EncryptedSecretRow>(
    `SELECT ${SECRET_METADATA_COLUMNS}, ciphertext, nonce, auth_tag, encryption_key_version
     FROM secrets s LEFT JOIN users u ON u.id = s.updated_by_id
     WHERE s.environment_id = $1 AND s.id = ANY($2::uuid[]) ORDER BY s.key ASC`,
    [environmentId, authorizedIds],
  );
  const entries = encrypted.rows.map((row) => ({
    key: row.key,
    value: decryptValue({
      ciphertext: row.ciphertext,
      nonce: row.nonce,
      authTag: row.auth_tag,
      keyVersion: row.encryption_key_version,
    }),
  }));
  await recordActivity({ query }, user.id, access.project.organization_id, {
    projectId: environment.project_id,
    environmentId,
    action: 'secret.exported',
    targetId: environmentId,
    safeMetadata: { count: entries.length },
  });
  return {
    content: serializeEnvFile(entries),
    filename: `${environment.name}.env`,
    count: entries.length,
  };
}
