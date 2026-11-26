import type { DbClient } from '../lib/db.js';
import { HttpError } from '../middlewares/errors.js';
import type { AuthUser } from '../types/user.js';

export type OrganizationRole = 'OWNER' | 'ADMIN' | 'MEMBER';
export type ProjectRole = 'MANAGER' | 'DEVELOPER' | 'READER' | 'OBSERVER';
export type SecretPermission = 'READ' | 'EXPORT';
export type ProjectCapability =
  | 'manage'
  | 'members'
  | 'metadata'
  | 'read'
  | 'write'
  | 'export'
  | 'request'
  | 'grant'
  | 'activity';

export type OrganizationMemberRow = {
  id: string;
  organization_id: string;
  user_id: string;
  role: OrganizationRole;
  status: 'ACTIVE' | 'REMOVED';
  joined_at: Date;
};

export type ProjectRow = {
  id: string;
  organization_id: string;
  name: string;
  slug: string;
  description: string | null;
  created_by_id: string;
  archived_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

export type ProjectAccess = {
  project: ProjectRow;
  organizationMember: OrganizationMemberRow;
  projectMember: { id: string; role: ProjectRole; status: 'ACTIVE' | 'REMOVED' } | null;
  permissions: ProjectCapability[];
};

export type EnvironmentRow = {
  id: string;
  project_id: string;
  name: string;
  protection_level: 'STANDARD' | 'PROTECTED';
  max_access_duration: number;
  requires_approval: boolean;
};

export type SecretRow = {
  id: string;
  environment_id: string;
  key: string;
  classification: 'CONFIDENTIAL' | 'INTERNAL';
  created_at: Date;
  updated_at: Date;
  updated_by_id: string | null;
  updated_by_name: string | null;
};

const PROJECT_ROLE_PERMISSIONS: Record<ProjectRole, ProjectCapability[]> = {
  MANAGER: ['manage', 'members', 'metadata', 'read', 'write', 'export', 'grant', 'activity'],
  DEVELOPER: ['metadata', 'request', 'activity'],
  READER: ['metadata', 'request', 'activity'],
  OBSERVER: ['activity'],
};

const ORGANIZATION_MANAGEMENT_PERMISSIONS: ProjectCapability[] = ['manage', 'members', 'metadata', 'activity'];

function notFound(resource: string): never {
  throw new HttpError(404, `${resource.toUpperCase()}_NOT_FOUND`, 'Ressource introuvable.');
}

export async function getOrganizationMembership(
  db: DbClient,
  userId: string,
  organizationId: string,
): Promise<OrganizationMemberRow> {
  const result = await db.query<OrganizationMemberRow>(
    `SELECT id, organization_id, user_id, role, status, joined_at
     FROM organization_members
     WHERE organization_id = $1 AND user_id = $2 AND status = 'ACTIVE'
     LIMIT 1`,
    [organizationId, userId],
  );
  const member = result.rows[0];
  if (!member) notFound('organization');
  return member;
}

export function requireOrganizationRole(
  member: OrganizationMemberRow,
  roles: readonly OrganizationRole[],
): void {
  if (!roles.includes(member.role)) {
    throw new HttpError(403, 'FORBIDDEN', 'Action non autorisée dans cette organisation.');
  }
}

export async function getProjectAccess(
  db: DbClient,
  user: AuthUser,
  projectId: string,
): Promise<ProjectAccess> {
  const result = await db.query<
    ProjectRow & {
      org_member_id: string | null;
      org_role: OrganizationRole | null;
      org_joined_at: Date | null;
      project_member_id: string | null;
      project_role: ProjectRole | null;
    }
  >(
    `SELECT p.id, p.organization_id, p.name, p.slug, p.description, p.created_by_id,
            p.archived_at, p.created_at, p.updated_at,
            om.id AS org_member_id, om.role AS org_role, om.joined_at AS org_joined_at,
            pm.id AS project_member_id, pm.role AS project_role
     FROM projects p
     LEFT JOIN organization_members om
       ON om.organization_id = p.organization_id AND om.user_id = $2 AND om.status = 'ACTIVE'
     LEFT JOIN project_members pm
       ON pm.project_id = p.id AND pm.user_id = $2 AND pm.status = 'ACTIVE'
     WHERE p.id = $1
     LIMIT 1`,
    [projectId, user.id],
  );
  const row = result.rows[0];
  if (!row || !row.org_member_id || !row.org_role) notFound('project');

  const organizationMember: OrganizationMemberRow = {
    id: row.org_member_id,
    organization_id: row.organization_id,
    user_id: user.id,
    role: row.org_role,
    status: 'ACTIVE',
    joined_at: row.org_joined_at as Date,
  };
  const isOrganizationManager = row.org_role === 'OWNER' || row.org_role === 'ADMIN';
  if (!row.project_member_id && !isOrganizationManager) notFound('project');

  const permissions = new Set<ProjectCapability>();
  if (row.project_member_id && row.project_role) {
    for (const permission of PROJECT_ROLE_PERMISSIONS[row.project_role]) permissions.add(permission);
  }
  if (isOrganizationManager) {
    for (const permission of ORGANIZATION_MANAGEMENT_PERMISSIONS) permissions.add(permission);
  }

  return {
    project: {
      id: row.id,
      organization_id: row.organization_id,
      name: row.name,
      slug: row.slug,
      description: row.description,
      created_by_id: row.created_by_id,
      archived_at: row.archived_at,
      created_at: row.created_at,
      updated_at: row.updated_at,
    },
    organizationMember,
    projectMember: row.project_member_id
      ? { id: row.project_member_id, role: row.project_role as ProjectRole, status: 'ACTIVE' }
      : null,
    permissions: Array.from(permissions),
  };
}

export function requireProjectCapability(access: ProjectAccess, capability: ProjectCapability): void {
  if (!access.permissions.includes(capability)) {
    throw new HttpError(403, 'FORBIDDEN', 'Action non autorisée dans ce projet.');
  }
}

export function requireMutableProject(access: ProjectAccess): void {
  if (access.project.archived_at) {
    throw new HttpError(409, 'PROJECT_ARCHIVED', 'Ce projet est archivé.');
  }
}

export async function getEnvironment(
  db: DbClient,
  environmentId: string,
  projectId?: string,
): Promise<EnvironmentRow> {
  const result = projectId
    ? await db.query<EnvironmentRow>(
        `SELECT id, project_id, name, protection_level, max_access_duration, requires_approval
         FROM environments WHERE id = $1 AND project_id = $2 LIMIT 1`,
        [environmentId, projectId],
      )
    : await db.query<EnvironmentRow>(
        `SELECT id, project_id, name, protection_level, max_access_duration, requires_approval
         FROM environments WHERE id = $1 LIMIT 1`,
        [environmentId],
      );
  const environment = result.rows[0];
  if (!environment) notFound('environment');
  return environment;
}

export async function getSecret(
  db: DbClient,
  secretId: string,
  environmentId?: string,
): Promise<SecretRow> {
  const result = environmentId
    ? await db.query<SecretRow>(
        `SELECT s.id, s.environment_id, s.key, s.classification, s.created_at, s.updated_at,
                s.updated_by_id, u.name AS updated_by_name
         FROM secrets s LEFT JOIN users u ON u.id = s.updated_by_id
         WHERE s.id = $1 AND s.environment_id = $2 LIMIT 1`,
        [secretId, environmentId],
      )
    : await db.query<SecretRow>(
        `SELECT s.id, s.environment_id, s.key, s.classification, s.created_at, s.updated_at,
                s.updated_by_id, u.name AS updated_by_name
         FROM secrets s LEFT JOIN users u ON u.id = s.updated_by_id
         WHERE s.id = $1 LIMIT 1`,
        [secretId],
      );
  const secret = result.rows[0];
  if (!secret) notFound('secret');
  return secret;
}

export async function requireActiveOrganizationMembership(
  db: DbClient,
  organizationId: string,
  userId: string,
): Promise<{ id: string; role: OrganizationRole }> {
  const result = await db.query<{ id: string; role: OrganizationRole }>(
    `SELECT om.id, om.role
     FROM organization_members om
     JOIN users u ON u.id = om.user_id AND u.status = 'ACTIVE'
     WHERE om.organization_id = $1 AND om.user_id = $2 AND om.status = 'ACTIVE'
     LIMIT 1`,
    [organizationId, userId],
  );
  const member = result.rows[0];
  if (!member) notFound('organization_member');
  return member;
}

export async function requireActiveProjectMembership(
  db: DbClient,
  projectId: string,
  userId: string,
): Promise<{ id: string; role: ProjectRole }> {
  const result = await db.query<{ id: string; role: ProjectRole }>(
    `SELECT pm.id, pm.role
     FROM project_members pm
     JOIN organization_members om
       ON om.organization_id = (SELECT organization_id FROM projects WHERE id = pm.project_id)
      AND om.user_id = pm.user_id AND om.status = 'ACTIVE'
     JOIN users u ON u.id = pm.user_id AND u.status = 'ACTIVE'
     WHERE pm.project_id = $1 AND pm.user_id = $2 AND pm.status = 'ACTIVE'
     LIMIT 1`,
    [projectId, userId],
  );
  const member = result.rows[0];
  if (!member) notFound('project_member');
  return member;
}

type EffectiveGrantRow = {
  permissions: SecretPermission[];
  scope_type: 'ENVIRONMENT' | 'SELECTED_SECRETS';
  secret_ids: string[];
};

async function activeGrants(
  db: DbClient,
  userId: string,
  environmentId: string,
): Promise<EffectiveGrantRow[]> {
  const result = await db.query<EffectiveGrantRow>(
    `SELECT g.permissions::text[] AS permissions, g.scope_type,
            COALESCE(array_agg(gs.secret_id) FILTER (WHERE gs.secret_id IS NOT NULL), '{}') AS secret_ids
     FROM access_grants g
     LEFT JOIN access_grant_secrets gs ON gs.grant_id = g.id
     JOIN environments e ON e.id = g.environment_id
     JOIN projects p ON p.id = e.project_id
     JOIN organization_members om ON om.organization_id = p.organization_id AND om.user_id = g.user_id
     JOIN project_members pm ON pm.project_id = p.id AND pm.user_id = g.user_id
     WHERE g.user_id = $1 AND g.environment_id = $2
       AND g.status = 'ACTIVE' AND g.revoked_at IS NULL
       AND g.starts_at <= now() AND g.expires_at > now()
       AND om.status = 'ACTIVE' AND pm.status = 'ACTIVE'
       AND pm.role IN ('DEVELOPER', 'READER')
     GROUP BY g.id`,
    [userId, environmentId],
  );
  return result.rows;
}

export interface SecretPermissions {
  read: boolean;
  write: boolean;
  export: boolean;
}

export async function getEffectiveSecretPermissions(
  db: DbClient,
  user: AuthUser,
  access: ProjectAccess,
  environmentId: string,
  secrets: readonly { id: string }[],
): Promise<Map<string, SecretPermissions>> {
  const manager = access.permissions.includes('read') && access.permissions.includes('write');
  const grants = manager ? [] : await activeGrants(db, user.id, environmentId);
  const permissions = new Map<string, SecretPermissions>();

  for (const secret of secrets) {
    let read = manager;
    let canExport = manager;
    if (!manager) {
      for (const grant of grants) {
        const inScope =
          grant.scope_type === 'ENVIRONMENT' ||
          (grant.scope_type === 'SELECTED_SECRETS' && grant.secret_ids.includes(secret.id));
        if (!inScope) continue;
        if (grant.permissions.includes('READ')) read = true;
        if (grant.permissions.includes('READ') && grant.permissions.includes('EXPORT')) canExport = true;
      }
    }
    permissions.set(secret.id, {
      read,
      write: manager && !access.project.archived_at,
      export: canExport,
    });
  }
  return permissions;
}

export async function requireSecretPermission(
  db: DbClient,
  user: AuthUser,
  access: ProjectAccess,
  environmentId: string,
  secretId: string,
  permission: keyof SecretPermissions,
): Promise<void> {
  const effective = await getEffectiveSecretPermissions(db, user, access, environmentId, [{ id: secretId }]);
  if (!effective.get(secretId)?.[permission]) {
    throw new HttpError(403, 'FORBIDDEN', 'Droit insuffisant pour ce secret.');
  }
}

export async function revokeGrantsForProjectUser(
  db: DbClient,
  projectId: string,
  userId: string,
  revokedAt: Date,
): Promise<number> {
  const result = await db.query(
    `UPDATE access_grants g
     SET status = 'REVOKED', revoked_at = $3
     FROM environments e
     WHERE e.id = g.environment_id AND e.project_id = $1 AND g.user_id = $2
       AND g.revoked_at IS NULL`,
    [projectId, userId, revokedAt],
  );
  return result.rowCount ?? 0;
}

const ROLE_RANK: Record<ProjectRole, number> = {
  OBSERVER: 0,
  READER: 1,
  DEVELOPER: 2,
  MANAGER: 3,
};

export function preventProjectSelfElevation(
  actorUserId: string,
  targetUserId: string,
  currentRole: ProjectRole | null,
  newRole: ProjectRole,
): void {
  if (actorUserId !== targetUserId) return;
  if (!currentRole) {
    throw new HttpError(403, 'SELF_ELEVATION_FORBIDDEN', 'Vous ne pouvez pas vous attribuer de rôle.');
  }
  if (ROLE_RANK[newRole] > ROLE_RANK[currentRole]) {
    throw new HttpError(403, 'SELF_ELEVATION_FORBIDDEN', 'Vous ne pouvez pas élever votre propre rôle.');
  }
}
