import 'dotenv/config';
import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import pg from 'pg';
import argon2 from 'argon2';

const connectionString = process.env.DATABASE_URL;
const masterKey = process.env.ENCRYPTION_MASTER_KEY?.trim();
const keyVersion = Number(process.env.ENCRYPTION_KEY_VERSION ?? 1);

if (!connectionString || !masterKey) {
  console.error('DATABASE_URL et ENCRYPTION_MASTER_KEY sont requis pour le seed.');
  process.exit(1);
}

let key;
if (/^[0-9a-fA-F]{64}$/.test(masterKey)) {
  key = Buffer.from(masterKey, 'hex');
} else {
  key = Buffer.from(masterKey, 'base64');
}
if (key.length !== 32) {
  console.error('ENCRYPTION_MASTER_KEY doit contenir exactement 32 octets.');
  process.exit(1);
}

const pool = new pg.Pool({ connectionString, max: 1, application_name: 'keyvault-seed' });
if (process.env.NODE_ENV !== 'development') {
  console.error('Le seed est réservé à NODE_ENV=development.');
  process.exit(1);
}
const password = randomBytes(24).toString('base64url');
const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
const tokenHash = (token) => createHash('sha256').update(token).digest('hex');

function encrypt(value) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return {
    ciphertext: ciphertext.toString('base64'),
    nonce: nonce.toString('base64'),
    authTag: cipher.getAuthTag().toString('base64'),
  };
}

const ids = {
  owner: '00000000-0000-4000-8000-000000000001',
  admin: '00000000-0000-4000-8000-000000000002',
  developer: '00000000-0000-4000-8000-000000000003',
  reader: '00000000-0000-4000-8000-000000000004',
  org: '10000000-0000-4000-8000-000000000001',
  shop: '20000000-0000-4000-8000-000000000001',
  pay: '20000000-0000-4000-8000-000000000002',
  shopDev: '30000000-0000-4000-8000-000000000001',
  shopStaging: '30000000-0000-4000-8000-000000000002',
  shopProd: '30000000-0000-4000-8000-000000000003',
  payDev: '30000000-0000-4000-8000-000000000004',
  payStaging: '30000000-0000-4000-8000-000000000005',
  payProd: '30000000-0000-4000-8000-000000000006',
  databaseUrl: '40000000-0000-4000-8000-000000000001',
  stagingDatabaseUrl: '40000000-0000-4000-8000-000000000002',
  jwtKey: '40000000-0000-4000-8000-000000000003',
  shopStripeKey: '40000000-0000-4000-8000-000000000004',
  payStripeKey: '40000000-0000-4000-8000-000000000005',
  request: '50000000-0000-4000-8000-000000000001',
  grant: '60000000-0000-4000-8000-000000000001',
  invitation: '70000000-0000-4000-8000-000000000001',
};

const users = [
  [ids.owner, 'Amina Ould', 'owner@keyvault.local'],
  [ids.admin, 'Marc Dubois', 'admin@keyvault.local'],
  [ids.developer, 'Sofia Almeida', 'developer@keyvault.local'],
  [ids.reader, 'Léa Fontaine', 'reader@keyvault.local'],
];

try {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    for (const [id, name, email] of users) {
      await client.query(
        `INSERT INTO users (id, name, normalized_email, password_hash)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (id) DO UPDATE
         SET name = EXCLUDED.name, normalized_email = EXCLUDED.normalized_email,
             password_hash = EXCLUDED.password_hash`,
        [id, name, email, passwordHash],
      );
    }

    await client.query(
      `INSERT INTO organizations (id, name, slug, owner_id)
       VALUES ($1, 'Acme Demo', 'acme-demo', $2)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, owner_id = EXCLUDED.owner_id`,
      [ids.org, ids.owner],
    );

    for (const [userId, role] of [
      [ids.owner, 'OWNER'],
      [ids.admin, 'ADMIN'],
      [ids.developer, 'MEMBER'],
      [ids.reader, 'MEMBER'],
    ]) {
      await client.query(
        `INSERT INTO organization_members (organization_id, user_id, role)
         VALUES ($1, $2, $3)
         ON CONFLICT (organization_id, user_id) DO UPDATE SET role = EXCLUDED.role, status = 'ACTIVE'`,
        [ids.org, userId, role],
      );
    }

    const projects = [
      [ids.shop, 'ShopFlow', 'shopflow', 'Boutique headless de démonstration.'],
      [ids.pay, 'PayGate API', 'paygate-api', 'Passerelle de paiement fictive.'],
    ];
    for (const [id, name, slug, description] of projects) {
      await client.query(
        `INSERT INTO projects (id, organization_id, name, slug, description, created_by_id)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, slug = EXCLUDED.slug,
           description = EXCLUDED.description, archived_at = NULL`,
        [id, ids.org, name, slug, description, ids.owner],
      );
    }

    const environments = [
      [ids.shopDev, ids.shop, 'development', 'STANDARD', 24, false],
      [ids.shopStaging, ids.shop, 'staging', 'STANDARD', 8, true],
      [ids.shopProd, ids.shop, 'production', 'PROTECTED', 4, true],
      [ids.payDev, ids.pay, 'development', 'STANDARD', 24, false],
      [ids.payStaging, ids.pay, 'staging', 'STANDARD', 8, true],
      [ids.payProd, ids.pay, 'production', 'PROTECTED', 4, true],
    ];
    for (const [id, projectId, name, protection, maxDuration, approval] of environments) {
      await client.query(
        `INSERT INTO environments (id, project_id, name, protection_level, max_access_duration, requires_approval)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name,
           protection_level = EXCLUDED.protection_level,
           max_access_duration = EXCLUDED.max_access_duration,
           requires_approval = EXCLUDED.requires_approval`,
        [id, projectId, name, protection, maxDuration, approval],
      );
    }

    const memberships = [
      [ids.shop, ids.owner, 'MANAGER'],
      [ids.shop, ids.developer, 'DEVELOPER'],
      [ids.shop, ids.reader, 'READER'],
      [ids.pay, ids.admin, 'MANAGER'],
      [ids.pay, ids.developer, 'DEVELOPER'],
    ];
    for (const [projectId, userId, role] of memberships) {
      await client.query(
        `INSERT INTO project_members (project_id, user_id, role)
         VALUES ($1, $2, $3)
         ON CONFLICT (project_id, user_id) DO UPDATE SET role = EXCLUDED.role, status = 'ACTIVE'`,
        [projectId, userId, role],
      );
    }

    const secrets = [
      [ids.databaseUrl, ids.shopDev, 'DATABASE_URL', 'postgresql://demo:demo@localhost:5432/shopflow_demo'],
      [ids.jwtKey, ids.shopDev, 'JWT_SIGNING_KEY', 'demo-jwt-signing-key-not-for-production'],
      [ids.stagingDatabaseUrl, ids.shopStaging, 'DATABASE_URL', 'postgresql://demo:demo@localhost:5432/shopflow_staging_demo'],
      [ids.shopStripeKey, ids.shopProd, 'STRIPE_API_KEY', 'sk_test_demo_not_a_real_key'],
      [ids.payStripeKey, ids.payProd, 'STRIPE_API_KEY', 'sk_test_demo_paygate_not_a_real_key'],
    ];
    for (const [id, environmentId, name, value] of secrets) {
      const encrypted = encrypt(value);
      await client.query(
        `INSERT INTO secrets (id, environment_id, key, ciphertext, nonce, auth_tag, encryption_key_version, created_by_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (id) DO UPDATE SET key = EXCLUDED.key,
           ciphertext = EXCLUDED.ciphertext, nonce = EXCLUDED.nonce,
           auth_tag = EXCLUDED.auth_tag,
           encryption_key_version = EXCLUDED.encryption_key_version, updated_by_id = $8`,
        [id, environmentId, name, encrypted.ciphertext, encrypted.nonce, encrypted.authTag, keyVersion, ids.owner],
      );
    }

    const seededRequest = await client.query(
      `INSERT INTO access_requests (id, requester_id, environment_id, scope_type, permissions, reason, requested_duration, expires_at)
       VALUES ($1, $2, $3, 'SELECTED_SECRETS', ARRAY['READ']::secret_permission[], $4, 4, now() + interval '2 hours')
       ON CONFLICT (id) DO UPDATE SET expires_at = now() + interval '2 hours'
         WHERE access_requests.status = 'PENDING' AND access_requests.expires_at > now()
       RETURNING id, status`,
      [ids.request, ids.reader, ids.shopStaging, 'Validation de la recette sur la base de démonstration.'],
    );
    if (seededRequest.rows[0]?.status === 'PENDING') {
      await client.query('DELETE FROM access_request_secrets WHERE request_id = $1', [ids.request]);
      await client.query(
        `INSERT INTO access_request_secrets (request_id, secret_id) VALUES ($1, $2)`,
        [ids.request, ids.stagingDatabaseUrl],
      );
    }

    await client.query(
      `INSERT INTO access_grants (id, user_id, environment_id, permissions, scope_type, reason, granted_by_id, expires_at)
       VALUES ($1, $2, $3, ARRAY['READ','EXPORT']::secret_permission[], 'ENVIRONMENT', 'Recette de la release de démonstration.', $4, now() + interval '4 hours')
       ON CONFLICT (id) DO UPDATE SET expires_at = now() + interval '4 hours'
         WHERE access_grants.status = 'ACTIVE' AND access_grants.revoked_at IS NULL
           AND access_grants.expires_at > now()`,
      [ids.grant, ids.developer, ids.shopStaging, ids.owner],
    );

    const invitationToken = `invitation-demo-${randomBytes(12).toString('hex')}`;
    await client.query(
      `INSERT INTO invitations (id, organization_id, normalized_email, proposed_role, token_hash, invited_by_id, expires_at)
       VALUES ($1, $2, 'guest@keyvault.local', 'MEMBER', $3, $4, now() + interval '7 days')
       ON CONFLICT (id) DO UPDATE SET token_hash = EXCLUDED.token_hash, status = 'PENDING',
         revoked_at = NULL, accepted_at = NULL, expires_at = now() + interval '7 days'`,
      [ids.invitation, ids.org, tokenHash(invitationToken), ids.owner],
    );

    await client.query(
      `INSERT INTO notifications (id, user_id, organization_id, type, related_entity_id)
       VALUES ($1, $2, $3, 'ACCESS_REQUEST_SUBMITTED', $4)
       ON CONFLICT (id) DO UPDATE SET read_at = NULL`,
      ['80000000-0000-4000-8000-000000000001', ids.owner, ids.org, ids.request],
    );
    await client.query(
      `INSERT INTO notifications (id, user_id, organization_id, type, related_entity_id)
       VALUES ($1, $2, $3, 'ACCESS_GRANTED', $4)
       ON CONFLICT (id) DO UPDATE SET read_at = NULL`,
      ['80000000-0000-4000-8000-000000000002', ids.developer, ids.org, ids.grant],
    );

    await client.query(
      `INSERT INTO activity_logs (id, actor_id, organization_id, project_id, environment_id, action, target_id, result, safe_metadata)
       VALUES ($1, $2, $3, $4, $5, 'project.created', $7, 'SUCCESS', $6)
       ON CONFLICT (id) DO NOTHING`,
      ['90000000-0000-4000-8000-000000000001', ids.owner, ids.org, ids.shop, ids.shopDev, JSON.stringify({ source: 'demo-seed' }), ids.shop],
    );
    await client.query(
      `INSERT INTO activity_logs (id, actor_id, organization_id, project_id, environment_id, action, target_id, result, safe_metadata)
       VALUES ($1, $2, $3, $4, $5, 'access.granted', $6, 'SUCCESS', $7)
       ON CONFLICT (id) DO NOTHING`,
      ['90000000-0000-4000-8000-000000000002', ids.owner, ids.org, ids.shop, ids.shopStaging, ids.grant, JSON.stringify({ durationHours: 4, source: 'demo-seed' })],
    );

    await client.query('COMMIT');
    console.log('Seed de démonstration terminé.');
    console.log(`Comptes : owner@keyvault.local, admin@keyvault.local, developer@keyvault.local, reader@keyvault.local`);
    console.log(`Mot de passe temporaire : ${password}`);
    console.log(`Invitation : http://localhost:5173/invitation?token=${invitationToken}`);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
} catch (error) {
  console.error('Échec du seed :', error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
