import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { createInvitationSchema, exportSecretsSchema, secretIdsSchema } from '../src/lib/domain.schemas.js';

const email = 'new.admin@example.test';

test('une invitation ne peut jamais proposer le rôle propriétaire', () => {
  assert.equal(createInvitationSchema.safeParse({ email, proposedRole: 'OWNER' }).success, false);
  assert.equal(createInvitationSchema.safeParse({ email, proposedRole: 'ADMIN' }).success, true);
  assert.equal(createInvitationSchema.safeParse({ email, proposedRole: 'MEMBER' }).success, true);
});

test('un export explicite ou implicite est borné à 100 secrets distincts', () => {
  const ids = Array.from({ length: 100 }, (_, index) =>
    `123e4567-e89b-42d3-a456-${String(index).padStart(12, '0')}`,
  );
  assert.equal(exportSecretsSchema.safeParse({ secretIds: ids }).success, true);
  assert.equal(exportSecretsSchema.safeParse({}).success, true);
  assert.equal(exportSecretsSchema.safeParse({ secretIds: [...ids, ...ids] }).success, false);
  assert.equal(secretIdsSchema.safeParse(ids).success, true);
});

test('le quota export accepte 100 valeurs puis refuse la suivante sans bloquer un autre utilisateur', async () => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = 'postgresql://unused';
  process.env.ENCRYPTION_MASTER_KEY = 'test-only-key';
  const { consumeSecretExportQuota } = await import('../src/middlewares/rateLimit.js');
  const userId = randomUUID();
  for (let index = 0; index < 100; index += 1) {
    await consumeSecretExportQuota(userId, 1);
  }
  await assert.rejects(consumeSecretExportQuota(userId, 1), { status: 429, code: 'RATE_LIMITED' });
  await consumeSecretExportQuota(randomUUID(), 100);
});

test('la migration 003 classe les périmètres explicites et refuse les demandes historiques ambiguës', async () => {
  const { readFile } = await import('node:fs/promises');
  const collaboration = await readFile(new URL('../sql/002_collaboration.sql', import.meta.url), 'utf8');
  const sql = await readFile(new URL('../sql/003_scope_backfill.sql', import.meta.url), 'utf8');
  const migrationRunner = await readFile(new URL('../scripts/migrate.mjs', import.meta.url), 'utf8');
  const seed = await readFile(new URL('../scripts/seed.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(collaboration, /ALTER COLUMN scope_type SET NOT NULL/);
  assert.match(sql, /SET scope_type = 'SELECTED_SECRETS'/);
  assert.match(sql, /ar\.scope_type IS NULL/);
  assert.match(sql, /Classification historique ambigüe/);
  assert.match(sql, /ALTER COLUMN scope_type SET NOT NULL/);
  assert.match(migrationRunner, /CONFIRM_LEGACY_ACCESS_SCOPE !== 'true'/);
  assert.match(migrationRunner, /applied\.rows\[0\]\.checksum === legacyCollaborationChecksum/);
  assert.match(migrationRunner, /stripTransactionWrapper\(content\)/);
  const organizationService = await readFile(new URL('../src/modules/organizations/organizations.service.ts', import.meta.url), 'utf8');
  assert.match(organizationService, /const role = invitationRoleSchema\.parse\(invitation\.proposed_role\)/);
  assert.match(organizationService, /DO UPDATE SET role = EXCLUDED\.role, status = 'ACTIVE'/);
  assert.doesNotMatch(organizationService, /member\?\.role \?\? invitation\.proposed_role/);
  const vaultService = await readFile(new URL('../src/modules/vault/vault.service.ts', import.meta.url), 'utf8');
  assert.match(vaultService, /await consumeSecretExportQuota\(user\.id, authorizedIds\.length\);\s+const encrypted = await query/);
  assert.doesNotMatch(vaultService, /consumeSecretExportQuota\(user\.id, entries\.length\)/);
  assert.match(seed, /process\.env\.NODE_ENV !== 'development'/);
  assert.match(seed, /WHERE access_requests\.status = 'PENDING'/);
  assert.doesNotMatch(seed, /SET status = 'PENDING'/);
  assert.doesNotMatch(seed, /SET revoked_at = NULL/);
});
