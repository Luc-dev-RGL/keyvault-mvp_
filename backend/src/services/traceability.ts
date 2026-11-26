import type { DbClient } from '../lib/db.js';

export type ActivityResult = 'SUCCESS' | 'DENIED' | 'FAILURE';
export type NotificationType =
  | 'INVITATION_SENT'
  | 'INVITATION_ACCEPTED'
  | 'ACCESS_REQUEST_SUBMITTED'
  | 'ACCESS_REQUEST_DECIDED'
  | 'ACCESS_GRANTED'
  | 'ACCESS_REVOKED'
  | 'ACCESS_EXPIRED';

const FORBIDDEN_METADATA_KEYS = new Set([
  'value',
  'plaintext',
  'content',
  'token',
  'password',
  'passwordhash',
  'ciphertext',
  'nonce',
  'authtag',
  'reason',
  'secretids',
  'key',
]);

function assertSafeMetadata(value: unknown): void {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  for (const [key, nested] of Object.entries(value)) {
    if (FORBIDDEN_METADATA_KEYS.has(key.toLowerCase())) {
      throw new Error(`Métadonnée d’activité interdite : ${key}`);
    }
    assertSafeMetadata(nested);
  }
}

export async function recordActivity(
  db: DbClient,
  actorId: string,
  organizationId: string,
  input: {
    projectId?: string | null;
    environmentId?: string | null;
    action: string;
    targetId?: string | null;
    result?: ActivityResult;
    safeMetadata?: Record<string, unknown> | null;
  },
): Promise<void> {
  assertSafeMetadata(input.safeMetadata);
  await db.query(
    `INSERT INTO activity_logs
       (actor_id, organization_id, project_id, environment_id, action, target_id, result, safe_metadata)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      actorId,
      organizationId,
      input.projectId ?? null,
      input.environmentId ?? null,
      input.action,
      input.targetId ?? null,
      input.result ?? 'SUCCESS',
      input.safeMetadata ?? null,
    ],
  );
}

export async function createNotification(
  db: DbClient,
  userId: string,
  organizationId: string,
  type: NotificationType,
  relatedEntityId?: string | null,
): Promise<void> {
  await db.query(
    `INSERT INTO notifications (user_id, organization_id, type, related_entity_id)
     VALUES ($1, $2, $3, $4)`,
    [userId, organizationId, type, relatedEntityId ?? null],
  );
}

export async function notifyProjectManagers(
  db: DbClient,
  projectId: string,
  type: NotificationType,
  relatedEntityId: string,
): Promise<void> {
  await db.query(
    `INSERT INTO notifications (user_id, organization_id, type, related_entity_id)
     SELECT pm.user_id, p.organization_id, $2, $3
     FROM project_members pm
     JOIN projects p ON p.id = pm.project_id
     JOIN organization_members om
       ON om.organization_id = p.organization_id AND om.user_id = pm.user_id AND om.status = 'ACTIVE'
     WHERE pm.project_id = $1 AND pm.status = 'ACTIVE' AND pm.role = 'MANAGER'`,
    [projectId, type, relatedEntityId],
  );
}
