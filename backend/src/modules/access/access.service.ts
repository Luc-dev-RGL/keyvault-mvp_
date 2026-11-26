import { env } from '../../config/env.js';
import { query, withTransaction, type DbClient } from '../../lib/db.js';
import { iso } from '../../lib/validation.js';
import { HttpError } from '../../middlewares/errors.js';
import type { AuthUser } from '../../types/user.js';
import {
  getEnvironment,
  getProjectAccess,
  requireActiveProjectMembership,
  requireMutableProject,
  requireProjectCapability,
  type EnvironmentRow,
  type ProjectAccess,
  type SecretPermission,
} from '../../services/authorization.js';
import { createNotification, notifyProjectManagers, recordActivity } from '../../services/traceability.js';

type ScopeType = 'ENVIRONMENT' | 'SELECTED_SECRETS';

type GrantRow = {
  id: string;
  user_id: string;
  user_name: string;
  user_email: string;
  environment_id: string;
  environment_name: string;
  project_id: string;
  project_name: string;
  permissions: SecretPermission[];
  scope_type: ScopeType;
  secret_ids: string[];
  starts_at: Date;
  expires_at: Date;
  revoked_at: Date | null;
  status: 'ACTIVE' | 'EXPIRED' | 'REVOKED';
  granted_by_name: string;
};

type RequestRow = {
  id: string;
  requester_id: string;
  requester_name: string;
  requester_email: string;
  environment_id: string;
  environment_name: string;
  project_id: string;
  project_name: string;
  scope_type: ScopeType;
  secret_ids: string[];
  permissions: SecretPermission[];
  reason: string;
  requested_duration: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'EXPIRED';
  expires_at: Date;
  created_at: Date;
};

export interface GrantDto {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  environmentId: string;
  environmentName: string;
  projectId: string;
  projectName: string;
  permissions: SecretPermission[];
  scopeType: ScopeType;
  secretIds: string[];
  startsAt: string;
  expiresAt: string;
  revokedAt: string | null;
  status: 'ACTIVE' | 'EXPIRED' | 'REVOKED';
  remainingSeconds: number;
  grantedByName: string;
}

export interface AccessRequestDto {
  id: string;
  requesterId: string;
  requesterName: string;
  requesterEmail: string;
  environmentId: string;
  environmentName: string;
  projectId: string;
  projectName: string;
  scopeType: ScopeType;
  secretIds: string[];
  permissions: SecretPermission[];
  reason: string;
  requestedDuration: number;
  status: RequestRow['status'];
  expiresAt: string;
  createdAt: string;
}

function toGrant(row: GrantRow, now = new Date()): GrantDto {
  const revoked = row.revoked_at !== null || row.status === 'REVOKED';
  const expired = !revoked && (row.status === 'EXPIRED' || row.expires_at <= now);
  const active = !revoked && !expired && row.starts_at <= now;
  return {
    id: row.id,
    userId: row.user_id,
    userName: row.user_name,
    userEmail: row.user_email,
    environmentId: row.environment_id,
    environmentName: row.environment_name,
    projectId: row.project_id,
    projectName: row.project_name,
    permissions: row.permissions,
    scopeType: row.scope_type,
    secretIds: row.secret_ids,
    startsAt: iso(row.starts_at),
    expiresAt: iso(row.expires_at),
    revokedAt: row.revoked_at ? iso(row.revoked_at) : null,
    status: revoked ? 'REVOKED' : expired ? 'EXPIRED' : 'ACTIVE',
    remainingSeconds: active ? Math.max(0, Math.ceil((row.expires_at.getTime() - now.getTime()) / 1000)) : 0,
    grantedByName: row.granted_by_name,
  };
}

function toRequest(row: RequestRow, now = new Date()): AccessRequestDto {
  return {
    id: row.id,
    requesterId: row.requester_id,
    requesterName: row.requester_name,
    requesterEmail: row.requester_email,
    environmentId: row.environment_id,
    environmentName: row.environment_name,
    projectId: row.project_id,
    projectName: row.project_name,
    scopeType: row.scope_type,
    secretIds: row.secret_ids,
    permissions: row.permissions,
    reason: row.reason,
    requestedDuration: row.requested_duration,
    status: row.status === 'PENDING' && row.expires_at <= now ? 'EXPIRED' : row.status,
    expiresAt: iso(row.expires_at),
    createdAt: iso(row.created_at),
  };
}

const GRANT_SELECT = `
  SELECT g.id, g.user_id, u.name AS user_name, u.normalized_email AS user_email,
         g.environment_id, e.name AS environment_name, p.id AS project_id, p.name AS project_name,
         g.permissions::text[] AS permissions, g.scope_type,
         COALESCE(array_agg(gs.secret_id) FILTER (WHERE gs.secret_id IS NOT NULL), '{}') AS secret_ids,
         g.starts_at, g.expires_at, g.revoked_at, g.status, gu.name AS granted_by_name
  FROM access_grants g
  JOIN users u ON u.id = g.user_id
  JOIN environments e ON e.id = g.environment_id
  JOIN projects p ON p.id = e.project_id
  JOIN users gu ON gu.id = g.granted_by_id
  LEFT JOIN access_grant_secrets gs ON gs.grant_id = g.id
`;

const REQUEST_SELECT = `
  SELECT ar.id, ar.requester_id, u.name AS requester_name, u.normalized_email AS requester_email,
         ar.environment_id, e.name AS environment_name, p.id AS project_id, p.name AS project_name,
         ar.scope_type,
         COALESCE(array_agg(ars.secret_id) FILTER (WHERE ars.secret_id IS NOT NULL), '{}') AS secret_ids,
         ar.permissions::text[] AS permissions, ar.reason, ar.requested_duration, ar.status, ar.expires_at, ar.created_at
  FROM access_requests ar
  JOIN users u ON u.id = ar.requester_id
  JOIN environments e ON e.id = ar.environment_id
  JOIN projects p ON p.id = e.project_id
  LEFT JOIN access_request_secrets ars ON ars.request_id = ar.id
`;

async function grantById(db: DbClient, grantId: string): Promise<GrantRow> {
  const result = await db.query<GrantRow>(
    `${GRANT_SELECT} WHERE g.id = $1 GROUP BY g.id, u.id, e.id, p.id, gu.id`,
    [grantId],
  );
  const grant = result.rows[0];
  if (!grant) throw new HttpError(404, 'GRANT_NOT_FOUND', 'Attribution introuvable.');
  return grant;
}

async function requestById(db: DbClient, requestId: string): Promise<RequestRow> {
  const result = await db.query<RequestRow>(
    `${REQUEST_SELECT} WHERE ar.id = $1 GROUP BY ar.id, u.id, e.id, p.id`,
    [requestId],
  );
  const request = result.rows[0];
  if (!request) throw new HttpError(404, 'ACCESS_REQUEST_NOT_FOUND', 'Demande introuvable.');
  return request;
}

async function requestedSecretIds(db: DbClient, requestId: string): Promise<string[]> {
  const result = await db.query<{ secret_id: string }>(
    `SELECT secret_id FROM access_request_secrets WHERE request_id = $1 ORDER BY secret_id`,
    [requestId],
  );
  return result.rows.map((row) => row.secret_id);
}

async function validateSecretScope(
  db: DbClient,
  environmentId: string,
  scopeType: ScopeType,
  secretIds: string[],
): Promise<void> {
  if (scopeType === 'ENVIRONMENT') {
    if (secretIds.length !== 0) {
      throw new HttpError(422, 'INVALID_SCOPE', 'Le périmètre ENVIRONMENT exige un tableau secretIds vide.');
    }
    return;
  }
  if (secretIds.length === 0) {
    throw new HttpError(422, 'INVALID_SCOPE', 'Le périmètre SELECTED_SECRETS exige au moins un secret.');
  }
  const result = await db.query<{ id: string }>(
    `SELECT id FROM secrets WHERE environment_id = $1 AND id = ANY($2::uuid[])`,
    [environmentId, secretIds],
  );
  if (result.rows.length !== new Set(secretIds).size) {
    throw new HttpError(404, 'SECRET_NOT_FOUND', 'Un ou plusieurs secrets sont hors de cet environnement.');
  }
}

function validatePermissions(permissions: SecretPermission[]): void {
  if (permissions.length === 0 || new Set(permissions).size !== permissions.length) {
    throw new HttpError(422, 'INVALID_PERMISSIONS', 'Permissions invalides ou dupliquées.');
  }
  if (permissions.includes('EXPORT') && !permissions.includes('READ')) {
    throw new HttpError(422, 'INVALID_PERMISSIONS', 'EXPORT exige également READ.');
  }
}

function validateDuration(duration: number, environment: EnvironmentRow): void {
  if (duration > environment.max_access_duration) {
    throw new HttpError(
      422,
      'DURATION_EXCEEDED',
      `La durée ne peut pas dépasser ${environment.max_access_duration} heures pour cet environnement.`,
    );
  }
}

function canManageProjectAccess(access: ProjectAccess): boolean {
  if (access.permissions.includes('grant')) return true;
  requireProjectCapability(access, 'request');
  return false;
}

export async function listMyGrants(user: AuthUser): Promise<{ grants: GrantDto[] }> {
  const result = await query<GrantRow>(
    `${GRANT_SELECT} WHERE g.user_id = $1 GROUP BY g.id, u.id, e.id, p.id, gu.id ORDER BY g.created_at DESC`,
    [user.id],
  );
  return { grants: result.rows.map((row) => toGrant(row)) };
}

export async function listProjectGrants(
  user: AuthUser,
  projectId: string,
): Promise<{ grants: GrantDto[] }> {
  const access = await getProjectAccess({ query }, user, projectId);
  const canManage = canManageProjectAccess(access);
  const result = await query<GrantRow>(
    `${GRANT_SELECT} WHERE p.id = $1 AND ($2 OR g.user_id = $3)
     GROUP BY g.id, u.id, e.id, p.id, gu.id ORDER BY g.created_at DESC`,
    [projectId, canManage, user.id],
  );
  return { grants: result.rows.map((row) => toGrant(row)) };
}

export async function createGrant(
  user: AuthUser,
  environmentId: string,
  input: {
    userId: string;
    scopeType: ScopeType;
    secretIds: string[];
    permissions: SecretPermission[];
    reason: string;
    durationHours: number;
  },
): Promise<{ grant: GrantDto }> {
  return withTransaction(async (tx) => {
    const environment = await getEnvironment(tx, environmentId);
    const access = await getProjectAccess(tx, user, environment.project_id);
    requireProjectCapability(access, 'grant');
    requireMutableProject(access);
    validateDuration(input.durationHours, environment);
    validatePermissions(input.permissions);
    await validateSecretScope(tx, environmentId, input.scopeType, input.secretIds);
    const recipient = await requireActiveProjectMembership(tx, environment.project_id, input.userId);
    if (recipient.role !== 'DEVELOPER' && recipient.role !== 'READER') {
      throw new HttpError(422, 'GRANT_RECIPIENT_ROLE', 'Seuls les développeurs et lecteurs peuvent recevoir un accès temporaire.');
    }

    const created = await tx.query<{ id: string }>(
      `INSERT INTO access_grants
         (user_id, environment_id, permissions, scope_type, reason, granted_by_id, starts_at, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, now(), now() + ($7 * interval '1 hour'))
       RETURNING id`,
      [
        input.userId,
        environmentId,
        input.permissions,
        input.scopeType,
        input.reason,
        user.id,
        input.durationHours,
      ],
    );
    const grantId = created.rows[0].id;
    if (input.secretIds.length > 0) {
      await tx.query(
        `INSERT INTO access_grant_secrets (grant_id, secret_id)
         SELECT $1, unnest($2::uuid[])`,
        [grantId, input.secretIds],
      );
    }
    await createNotification(tx, input.userId, access.project.organization_id, 'ACCESS_GRANTED', grantId);
    await recordActivity(tx, user.id, access.project.organization_id, {
      projectId: environment.project_id,
      environmentId,
      action: 'access.granted',
      targetId: grantId,
      safeMetadata: {
        scopeType: input.scopeType,
        permissionCount: input.permissions.length,
        durationHours: input.durationHours,
      },
    });
    return { grant: toGrant(await grantById(tx, grantId)) };
  });
}

export async function listEnvironmentRequests(
  user: AuthUser,
  environmentId: string,
): Promise<{ requests: AccessRequestDto[] }> {
  const environment = await getEnvironment({ query }, environmentId);
  const access = await getProjectAccess({ query }, user, environment.project_id);
  const canManage = canManageProjectAccess(access);
  const result = await query<RequestRow>(
    `${REQUEST_SELECT} WHERE ar.environment_id = $1 AND ($2 OR ar.requester_id = $3)
     GROUP BY ar.id, u.id, e.id, p.id ORDER BY ar.created_at DESC`,
    [environmentId, canManage, user.id],
  );
  return { requests: result.rows.map((row) => toRequest(row)) };
}

export async function listProjectRequests(
  user: AuthUser,
  projectId: string,
): Promise<{ requests: AccessRequestDto[] }> {
  const access = await getProjectAccess({ query }, user, projectId);
  const canManage = canManageProjectAccess(access);
  const result = await query<RequestRow>(
    `${REQUEST_SELECT} WHERE p.id = $1 AND ($2 OR ar.requester_id = $3)
     GROUP BY ar.id, u.id, e.id, p.id ORDER BY ar.created_at DESC`,
    [projectId, canManage, user.id],
  );
  return { requests: result.rows.map((row) => toRequest(row)) };
}

export async function createAccessRequest(
  user: AuthUser,
  environmentId: string,
  input: {
    scopeType: ScopeType;
    secretIds: string[];
    permissions: SecretPermission[];
    reason: string;
    durationHours: number;
  },
): Promise<{ request: AccessRequestDto }> {
  return withTransaction(async (tx) => {
    const environment = await getEnvironment(tx, environmentId);
    const access = await getProjectAccess(tx, user, environment.project_id);
    requireProjectCapability(access, 'request');
    requireMutableProject(access);
    validateDuration(input.durationHours, environment);
    validatePermissions(input.permissions);
    await validateSecretScope(tx, environmentId, input.scopeType, input.secretIds);
    const expiresAt = new Date(Date.now() + env.ACCESS_REQUEST_TTL_MINUTES * 60 * 1000);
    const created = await tx.query<{ id: string }>(
      `INSERT INTO access_requests
         (requester_id, environment_id, scope_type, permissions, reason, requested_duration, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id`,
      [
        user.id,
        environmentId,
        input.scopeType,
        input.permissions,
        input.reason,
        input.durationHours,
        expiresAt,
      ],
    );
    const requestId = created.rows[0].id;
    if (input.secretIds.length > 0) {
      await tx.query(
        `INSERT INTO access_request_secrets (request_id, secret_id)
         SELECT $1, unnest($2::uuid[])`,
        [requestId, input.secretIds],
      );
    }
    await notifyProjectManagers(tx, environment.project_id, 'ACCESS_REQUEST_SUBMITTED', requestId);
    await recordActivity(tx, user.id, access.project.organization_id, {
      projectId: environment.project_id,
      environmentId,
      action: 'access.requested',
      targetId: requestId,
      safeMetadata: {
        scopeType: input.scopeType,
        permissionCount: input.permissions.length,
        durationHours: input.durationHours,
      },
    });
    return { request: toRequest(await requestById(tx, requestId)) };
  });
}

export async function cancelAccessRequest(
  user: AuthUser,
  requestId: string,
): Promise<{ request: AccessRequestDto }> {
  return withTransaction(async (tx) => {
    const result = await tx.query<RequestRow>(
      `SELECT ar.id, ar.requester_id, ar.environment_id, ar.scope_type, ar.permissions::text[] AS permissions,
              ar.requested_duration, ar.status, ar.expires_at
       FROM access_requests ar WHERE ar.id = $1 FOR UPDATE`,
      [requestId],
    );
    const request = result.rows[0];
    if (!request || request.requester_id !== user.id) {
      throw new HttpError(404, 'ACCESS_REQUEST_NOT_FOUND', 'Demande introuvable.');
    }
    const environment = await getEnvironment(tx, request.environment_id);
    const access = await getProjectAccess(tx, user, environment.project_id);
    if (request.status !== 'PENDING' || request.expires_at <= new Date()) {
      throw new HttpError(409, 'REQUEST_NOT_PENDING', 'Cette demande n’est plus en attente.');
    }
    await tx.query(`UPDATE access_requests SET status = 'CANCELLED' WHERE id = $1`, [requestId]);
    await notifyProjectManagers(tx, environment.project_id, 'ACCESS_REQUEST_DECIDED', requestId);
    await recordActivity(tx, user.id, access.project.organization_id, {
      projectId: environment.project_id,
      environmentId: environment.id,
      action: 'access.request_cancelled',
      targetId: requestId,
    });
    return { request: toRequest(await requestById(tx, requestId)) };
  });
}

export async function decideAccessRequest(
  user: AuthUser,
  requestId: string,
  input: {
    decision: 'APPROVED' | 'REJECTED';
    comment?: string;
    grantedDurationHours?: number;
    permissions?: SecretPermission[];
    secretIds?: string[];
  },
): Promise<{ request: AccessRequestDto; grant?: GrantDto }> {
  return withTransaction(async (tx) => {
    const result = await tx.query<RequestRow>(
      `SELECT ar.id, ar.requester_id, ar.environment_id, ar.scope_type, ar.permissions::text[] AS permissions,
              ar.reason, ar.requested_duration, ar.status, ar.expires_at
       FROM access_requests ar WHERE ar.id = $1 FOR UPDATE`,
      [requestId],
    );
    const request = result.rows[0];
    if (!request) throw new HttpError(404, 'ACCESS_REQUEST_NOT_FOUND', 'Demande introuvable.');
    const environment = await getEnvironment(tx, request.environment_id);
    const access = await getProjectAccess(tx, user, environment.project_id);
    requireProjectCapability(access, 'grant');
    requireMutableProject(access);
    if (request.requester_id === user.id) {
      throw new HttpError(403, 'SELF_APPROVAL_FORBIDDEN', 'Une demande ne peut pas être décidée par son demandeur.');
    }
    if (request.status !== 'PENDING' || request.expires_at <= new Date()) {
      throw new HttpError(409, 'REQUEST_NOT_PENDING', 'Cette demande n’est plus en attente.');
    }

    let grantId: string | undefined;
    if (input.decision === 'APPROVED') {
      const duration = input.grantedDurationHours ?? request.requested_duration;
      if (duration > request.requested_duration) {
        throw new HttpError(422, 'DURATION_EXCEEDED', 'La durée accordée ne peut pas dépasser la durée demandée.');
      }
      validateDuration(duration, environment);
      const permissions = input.permissions ?? request.permissions;
      validatePermissions(permissions);
      if (permissions.some((permission) => !request.permissions.includes(permission))) {
        throw new HttpError(403, 'PERMISSION_ESCALATION', 'La décision ne peut pas accorder plus de permissions que demandé.');
      }
      const requestedIds = await requestedSecretIds(tx, requestId);
      const secretIds = input.secretIds ?? requestedIds;
      if (secretIds.some((secretId) => !requestedIds.includes(secretId))) {
        throw new HttpError(403, 'SCOPE_ESCALATION', 'La décision ne peut pas élargir le périmètre demandé.');
      }
      await validateSecretScope(tx, environment.id, request.scope_type, secretIds);
      const recipient = await requireActiveProjectMembership(tx, environment.project_id, request.requester_id);
      if (recipient.role !== 'DEVELOPER' && recipient.role !== 'READER') {
        throw new HttpError(422, 'GRANT_RECIPIENT_ROLE', 'Le demandeur n’a plus un rôle éligible aux accès temporaires.');
      }
      const created = await tx.query<{ id: string }>(
        `INSERT INTO access_grants
           (user_id, environment_id, permissions, scope_type, reason, granted_by_id,
            source_request_id, starts_at, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, now(), now() + ($8 * interval '1 hour'))
         RETURNING id`,
        [
          request.requester_id,
          environment.id,
          permissions,
          request.scope_type,
          request.reason,
          user.id,
          requestId,
          duration,
        ],
      );
      grantId = created.rows[0].id;
      if (secretIds.length > 0) {
        await tx.query(
          `INSERT INTO access_grant_secrets (grant_id, secret_id)
           SELECT $1, unnest($2::uuid[])`,
          [grantId, secretIds],
        );
      }
    }

    await tx.query(`UPDATE access_requests SET status = $2 WHERE id = $1`, [requestId, input.decision]);
    await tx.query(
      `INSERT INTO approval_decisions
         (request_id, approver_id, decision, comment, granted_duration, decided_at)
       VALUES ($1, $2, $3, $4, $5, now())`,
      [
        requestId,
        user.id,
        input.decision,
        input.comment ?? null,
        input.decision === 'APPROVED' ? input.grantedDurationHours ?? request.requested_duration : null,
      ],
    );
    await createNotification(
      tx,
      request.requester_id,
      access.project.organization_id,
      'ACCESS_REQUEST_DECIDED',
      requestId,
    );
    if (grantId) {
      await createNotification(
        tx,
        request.requester_id,
        access.project.organization_id,
        'ACCESS_GRANTED',
        grantId,
      );
    }
    await recordActivity(tx, user.id, access.project.organization_id, {
      projectId: environment.project_id,
      environmentId: environment.id,
      action: input.decision === 'APPROVED' ? 'access.approved' : 'access.rejected',
      targetId: requestId,
      safeMetadata: {
        decision: input.decision,
        durationHours:
          input.decision === 'APPROVED' ? input.grantedDurationHours ?? request.requested_duration : null,
      },
    });
    const requestDto = toRequest(await requestById(tx, requestId));
    return grantId ? { request: requestDto, grant: toGrant(await grantById(tx, grantId)) } : { request: requestDto };
  });
}

export async function revokeGrant(user: AuthUser, grantId: string): Promise<{ grant: GrantDto }> {
  return withTransaction(async (tx) => {
    const result = await tx.query<GrantRow>(`SELECT id FROM access_grants WHERE id = $1 FOR UPDATE`, [grantId]);
    const grant = result.rows[0];
    if (!grant) throw new HttpError(404, 'GRANT_NOT_FOUND', 'Attribution introuvable.');
    const full = await grantById(tx, grantId);
    const environment = await getEnvironment(tx, full.environment_id);
    const access = await getProjectAccess(tx, user, environment.project_id);
    requireProjectCapability(access, 'grant');
    if (full.revoked_at || full.status === 'REVOKED') {
      throw new HttpError(409, 'GRANT_ALREADY_REVOKED', 'Cette attribution est déjà révoquée.');
    }
    await tx.query(
      `UPDATE access_grants SET status = 'REVOKED', revoked_at = now() WHERE id = $1`,
      [grantId],
    );
    await createNotification(tx, full.user_id, access.project.organization_id, 'ACCESS_REVOKED', grantId);
    await recordActivity(tx, user.id, access.project.organization_id, {
      projectId: environment.project_id,
      environmentId: environment.id,
      action: 'access.revoked',
      targetId: grantId,
    });
    return { grant: toGrant(await grantById(tx, grantId)) };
  });
}

export async function extendGrant(
  user: AuthUser,
  grantId: string,
  durationHours: number,
): Promise<{ grant: GrantDto }> {
  return withTransaction(async (tx) => {
    const result = await tx.query<GrantRow>(`SELECT id FROM access_grants WHERE id = $1 FOR UPDATE`, [grantId]);
    if (!result.rows[0]) throw new HttpError(404, 'GRANT_NOT_FOUND', 'Attribution introuvable.');
    const full = await grantById(tx, grantId);
    const environment = await getEnvironment(tx, full.environment_id);
    const access = await getProjectAccess(tx, user, environment.project_id);
    requireProjectCapability(access, 'grant');
    requireMutableProject(access);
    if (full.revoked_at || full.status === 'REVOKED') {
      throw new HttpError(409, 'GRANT_ALREADY_REVOKED', 'Cette attribution est révoquée.');
    }
    if (full.expires_at <= new Date() || full.status === 'EXPIRED') {
      throw new HttpError(409, 'GRANT_EXPIRED', 'Une attribution expirée ne peut plus être prolongée.');
    }
    const maximumExpiry = full.starts_at.getTime() + environment.max_access_duration * 60 * 60 * 1000;
    const newExpiry = full.expires_at.getTime() + durationHours * 60 * 60 * 1000;
    if (newExpiry > maximumExpiry) {
      throw new HttpError(422, 'DURATION_EXCEEDED', 'La prolongation dépasserait la durée maximale de l’environnement.');
    }
    await tx.query(`UPDATE access_grants SET expires_at = $2 WHERE id = $1`, [grantId, new Date(newExpiry)]);
    await createNotification(tx, full.user_id, access.project.organization_id, 'ACCESS_GRANTED', grantId);
    await recordActivity(tx, user.id, access.project.organization_id, {
      projectId: environment.project_id,
      environmentId: environment.id,
      action: 'access.extended',
      targetId: grantId,
      safeMetadata: { durationHours },
    });
    return { grant: toGrant(await grantById(tx, grantId)) };
  });
}
