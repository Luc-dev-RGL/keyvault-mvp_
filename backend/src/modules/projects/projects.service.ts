import { randomBytes } from 'node:crypto';
import { query, withTransaction, type DbClient } from '../../lib/db.js';
import { iso, isUniqueViolation } from '../../lib/validation.js';
import { HttpError } from '../../middlewares/errors.js';
import type { AuthUser } from '../../types/user.js';
import {
  getEnvironment,
  getOrganizationMembership,
  getProjectAccess,
  preventProjectSelfElevation,
  requireActiveOrganizationMembership,
  requireMutableProject,
  requireOrganizationRole,
  requireProjectCapability,
  revokeGrantsForProjectUser,
  type EnvironmentRow,
  type ProjectRole,
} from '../../services/authorization.js';
import { createNotification, recordActivity } from '../../services/traceability.js';

type ProjectListRow = {
  id: string;
  organization_id: string;
  name: string;
  slug: string;
  description: string | null;
  created_by_id: string;
  archived_at: Date | null;
  created_at: Date;
  updated_at: Date;
  role: ProjectRole;
  secret_count: string;
  member_count: string;
  environments: Array<{
    id: string;
    name: string;
    protectionLevel: 'STANDARD' | 'PROTECTED';
    maxAccessDuration: number;
    requiresApproval: boolean;
  }> | null;
};

export interface EnvironmentDto {
  id: string;
  name: string;
  protectionLevel: 'STANDARD' | 'PROTECTED';
  maxAccessDuration: number;
  requiresApproval: boolean;
}

export interface ProjectDto {
  id: string;
  organizationId: string;
  name: string;
  slug: string;
  description: string | null;
  createdById: string;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  role: ProjectRole;
  environments: EnvironmentDto[];
  secretCount: number;
  memberCount: number;
}

export interface ProjectMemberDto {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: ProjectRole;
  status: 'ACTIVE' | 'REMOVED';
  joinedAt: string;
}

function toEnvironment(row: EnvironmentRow): EnvironmentDto {
  return {
    id: row.id,
    name: row.name,
    protectionLevel: row.protection_level,
    maxAccessDuration: row.max_access_duration,
    requiresApproval: row.requires_approval,
  };
}

function toProject(row: ProjectListRow): ProjectDto {
  return {
    id: row.id,
    organizationId: row.organization_id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    createdById: row.created_by_id,
    archivedAt: row.archived_at ? iso(row.archived_at) : null,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    role: row.role,
    environments: row.environments ?? [],
    secretCount: Number(row.secret_count),
    memberCount: Number(row.member_count),
  };
}

function slugify(name: string): string {
  return (
    name
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'project'
  );
}

const PROJECT_SELECT = `
  SELECT p.id, p.organization_id, p.name, p.slug, p.description, p.created_by_id,
         p.archived_at, p.created_at, p.updated_at,
         COALESCE(pm.role, 'MANAGER') AS role,
         (SELECT count(*) FROM secrets s JOIN environments e ON e.id = s.environment_id
           WHERE e.project_id = p.id) AS secret_count,
         (SELECT count(*) FROM project_members m WHERE m.project_id = p.id AND m.status = 'ACTIVE') AS member_count,
         (SELECT json_agg(json_build_object(
             'id', e.id,
             'name', e.name,
             'protectionLevel', e.protection_level,
             'maxAccessDuration', e.max_access_duration,
             'requiresApproval', e.requires_approval
           ) ORDER BY CASE e.name WHEN 'development' THEN 1 WHEN 'staging' THEN 2 WHEN 'production' THEN 3 ELSE 4 END)
          FROM environments e WHERE e.project_id = p.id) AS environments
`;

export async function listProjects(
  user: AuthUser,
  organizationId?: string,
): Promise<{ projects: ProjectDto[] }> {
  if (organizationId) await getOrganizationMembership({ query }, user.id, organizationId);
  const result = organizationId
    ? await query<ProjectListRow>(
        `${PROJECT_SELECT}
         FROM projects p
         JOIN organization_members om ON om.organization_id = p.organization_id AND om.user_id = $2 AND om.status = 'ACTIVE'
         LEFT JOIN project_members pm ON pm.project_id = p.id AND pm.user_id = $2 AND pm.status = 'ACTIVE'
         WHERE p.organization_id = $1 AND (pm.id IS NOT NULL OR om.role IN ('OWNER', 'ADMIN'))
         ORDER BY p.created_at DESC`,
        [organizationId, user.id],
      )
    : await query<ProjectListRow>(
        `${PROJECT_SELECT}
         FROM projects p
         JOIN organization_members om ON om.organization_id = p.organization_id AND om.user_id = $1 AND om.status = 'ACTIVE'
         LEFT JOIN project_members pm ON pm.project_id = p.id AND pm.user_id = $1 AND pm.status = 'ACTIVE'
         WHERE pm.id IS NOT NULL OR om.role IN ('OWNER', 'ADMIN')
         ORDER BY p.created_at DESC`,
        [user.id],
      );
  return { projects: result.rows.map(toProject) };
}

export async function createProject(
  user: AuthUser,
  organizationId: string,
  input: { name: string; description?: string },
): Promise<{ project: ProjectDto }> {
  const membership = await getOrganizationMembership({ query }, user.id, organizationId);
  requireOrganizationRole(membership, ['OWNER', 'ADMIN']);

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const suffix = attempt === 0 ? '' : `-${randomBytes(4).toString('hex')}`;
    try {
      return await withTransaction(async (tx) => {
        const created = await tx.query<{ id: string }>(
          `INSERT INTO projects (organization_id, name, slug, description, created_by_id)
           VALUES ($1, $2, $3, $4, $5) RETURNING id`,
          [organizationId, input.name, `${slugify(input.name)}${suffix}`, input.description ?? null, user.id],
        );
        const projectId = created.rows[0].id;
        await tx.query(
          `INSERT INTO environments (project_id, name, protection_level, max_access_duration, requires_approval)
           VALUES
             ($1, 'development', 'STANDARD', 24, false),
             ($1, 'staging', 'STANDARD', 24, false),
             ($1, 'production', 'PROTECTED', 24, true)`,
          [projectId],
        );
        await tx.query(
          `INSERT INTO project_members (project_id, user_id, role, status)
           VALUES ($1, $2, 'MANAGER', 'ACTIVE')`,
          [projectId, user.id],
        );
        await recordActivity(tx, user.id, organizationId, {
          projectId,
          action: 'project.created',
          targetId: projectId,
          safeMetadata: { environmentCount: 3 },
        });
        const result = await tx.query<ProjectListRow>(
          `${PROJECT_SELECT} FROM projects p
           LEFT JOIN project_members pm ON pm.project_id = p.id AND pm.user_id = $2 AND pm.status = 'ACTIVE'
           WHERE p.id = $1`,
          [projectId, user.id],
        );
        return { project: toProject(result.rows[0]) };
      });
    } catch (error) {
      if (!isUniqueViolation(error) || attempt === 4) throw error;
    }
  }
  throw new HttpError(409, 'SLUG_CONFLICT', 'Impossible de générer un identifiant de projet unique.');
}

export async function getProject(
  user: AuthUser,
  projectId: string,
): Promise<{ project: ProjectDto; permissions: string[] }> {
  const access = await getProjectAccess({ query }, user, projectId);
  const result = await query<ProjectListRow>(
    `${PROJECT_SELECT} FROM projects p
     LEFT JOIN project_members pm ON pm.project_id = p.id AND pm.user_id = $2 AND pm.status = 'ACTIVE'
     WHERE p.id = $1`,
    [projectId, user.id],
  );
  return { project: toProject(result.rows[0]), permissions: access.permissions };
}

export async function updateProject(
  user: AuthUser,
  projectId: string,
  input: { name?: string; description?: string | null },
): Promise<{ project: ProjectDto }> {
  const access = await getProjectAccess({ query }, user, projectId);
  requireProjectCapability(access, 'manage');
  requireMutableProject(access);
  return withTransaction(async (tx) => {
    const assignments: string[] = [];
    const values: unknown[] = [projectId];
    if (input.name !== undefined) {
      values.push(input.name);
      assignments.push(`name = $${values.length}`);
    }
    if (input.description !== undefined) {
      values.push(input.description);
      assignments.push(`description = $${values.length}`);
    }
    await tx.query(`UPDATE projects SET ${assignments.join(', ')} WHERE id = $1`, values);
    await recordActivity(tx, user.id, access.project.organization_id, {
      projectId,
      action: 'project.updated',
      targetId: projectId,
    });
    const result = await tx.query<ProjectListRow>(
      `${PROJECT_SELECT} FROM projects p
       LEFT JOIN project_members pm ON pm.project_id = p.id AND pm.user_id = $2 AND pm.status = 'ACTIVE'
       WHERE p.id = $1`,
      [projectId, user.id],
    );
    return { project: toProject(result.rows[0]) };
  });
}

export async function deleteProject(user: AuthUser, projectId: string): Promise<void> {
  const access = await getProjectAccess({ query }, user, projectId);
  requireProjectCapability(access, 'manage');
  await withTransaction(async (tx) => {
    const lockedProject = await tx.query(`SELECT id FROM projects WHERE id = $1 FOR UPDATE`, [projectId]);
    if (!lockedProject.rows[0]) throw new HttpError(404, 'PROJECT_NOT_FOUND', 'Ressource introuvable.');
    await tx.query(
      `SELECT id FROM organization_members
       WHERE organization_id = $1 AND user_id = $2 FOR UPDATE`,
      [access.project.organization_id, user.id],
    );
    await tx.query(
      `SELECT id FROM project_members
       WHERE project_id = $1 AND user_id = $2 FOR UPDATE`,
      [projectId, user.id],
    );
    const currentAccess = await getProjectAccess(tx, user, projectId);
    requireProjectCapability(currentAccess, 'manage');
    const result = await tx.query(`DELETE FROM projects WHERE id = $1`, [projectId]);
    if ((result.rowCount ?? 0) === 0) throw new HttpError(404, 'PROJECT_NOT_FOUND', 'Ressource introuvable.');
  });
}

export async function archiveProject(user: AuthUser, projectId: string): Promise<{ project: ProjectDto }> {
  const access = await getProjectAccess({ query }, user, projectId);
  requireProjectCapability(access, 'manage');
  requireMutableProject(access);
  return withTransaction(async (tx) => {
    await tx.query(`UPDATE projects SET archived_at = now() WHERE id = $1`, [projectId]);
    await recordActivity(tx, user.id, access.project.organization_id, {
      projectId,
      action: 'project.archived',
      targetId: projectId,
    });
    const result = await tx.query<ProjectListRow>(
      `${PROJECT_SELECT} FROM projects p
       LEFT JOIN project_members pm ON pm.project_id = p.id AND pm.user_id = $2 AND pm.status = 'ACTIVE'
       WHERE p.id = $1`,
      [projectId, user.id],
    );
    return { project: toProject(result.rows[0]) };
  });
}

export async function getProjectEnvironment(
  user: AuthUser,
  projectId: string,
  environmentId: string,
): Promise<{ environment: EnvironmentDto }> {
  const access = await getProjectAccess({ query }, user, projectId);
  requireProjectCapability(access, 'metadata');
  const environment = await getEnvironment({ query }, environmentId, projectId);
  return { environment: toEnvironment(environment) };
}

export async function updateProjectEnvironment(
  user: AuthUser,
  projectId: string,
  environmentId: string,
  input: { protectionLevel: 'STANDARD' | 'PROTECTED'; maxAccessDuration: number; requiresApproval: boolean },
): Promise<{ environment: EnvironmentDto }> {
  const access = await getProjectAccess({ query }, user, projectId);
  requireProjectCapability(access, 'manage');
  requireMutableProject(access);
  await getEnvironment({ query }, environmentId, projectId);
  return withTransaction(async (tx) => {
    const updated = await tx.query<EnvironmentRow>(
      `UPDATE environments
       SET protection_level = $3, max_access_duration = $4, requires_approval = $5
       WHERE id = $1 AND project_id = $2
       RETURNING id, project_id, name, protection_level, max_access_duration, requires_approval`,
      [environmentId, projectId, input.protectionLevel, input.maxAccessDuration, input.requiresApproval],
    );
    await recordActivity(tx, user.id, access.project.organization_id, {
      projectId,
      environmentId,
      action: 'environment.updated',
      targetId: environmentId,
      safeMetadata: {
        protectionLevel: input.protectionLevel,
        maxAccessDuration: input.maxAccessDuration,
        requiresApproval: input.requiresApproval,
      },
    });
    return { environment: toEnvironment(updated.rows[0]) };
  });
}

type ProjectMemberRow = {
  id: string;
  project_id: string;
  user_id: string;
  role: ProjectRole;
  status: 'ACTIVE' | 'REMOVED';
  created_at: Date;
  name: string;
  normalized_email: string;
};

function toProjectMember(row: ProjectMemberRow): ProjectMemberDto {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    email: row.normalized_email,
    role: row.role,
    status: row.status,
    joinedAt: iso(row.created_at),
  };
}

export async function listProjectMembers(
  user: AuthUser,
  projectId: string,
): Promise<{ members: ProjectMemberDto[] }> {
  const access = await getProjectAccess({ query }, user, projectId);
  requireProjectCapability(access, 'members');
  const result = await query<ProjectMemberRow>(
    `SELECT pm.id, pm.project_id, pm.user_id, pm.role, pm.status, pm.created_at AS created_at,
            u.name, u.normalized_email
     FROM project_members pm JOIN users u ON u.id = pm.user_id
     JOIN projects p ON p.id = pm.project_id
     WHERE pm.project_id = $1 ORDER BY pm.created_at ASC, pm.id ASC`,
    [projectId],
  );
  return { members: result.rows.map(toProjectMember) };
}

export async function addProjectMember(
  user: AuthUser,
  projectId: string,
  input: { userId: string; role: ProjectRole },
): Promise<{ member: ProjectMemberDto }> {
  const access = await getProjectAccess({ query }, user, projectId);
  requireProjectCapability(access, 'members');
  requireMutableProject(access);
  preventProjectSelfElevation(user.id, input.userId, null, input.role);
  try {
    await requireActiveOrganizationMembership({ query }, access.project.organization_id, input.userId);
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) {
      throw new HttpError(404, 'MEMBER_NOT_FOUND', 'L’utilisateur doit être membre actif de l’organisation.');
    }
    throw error;
  }
  return withTransaction(async (tx) => {
    await tx.query(
      `INSERT INTO project_members (project_id, user_id, role, status)
       VALUES ($1, $2, $3, 'ACTIVE')
       ON CONFLICT (project_id, user_id)
       DO UPDATE SET role = EXCLUDED.role, status = 'ACTIVE'`,
      [projectId, input.userId, input.role],
    );
    await recordActivity(tx, user.id, access.project.organization_id, {
      projectId,
      action: 'project.member_added',
      targetId: input.userId,
      safeMetadata: { role: input.role },
    });
    const result = await tx.query<ProjectMemberRow>(
      `SELECT pm.id, pm.project_id, pm.user_id, pm.role, pm.status, pm.created_at AS created_at,
              u.name, u.normalized_email
       FROM project_members pm JOIN users u ON u.id = pm.user_id
       JOIN projects p ON p.id = pm.project_id
       WHERE pm.project_id = $1 AND pm.user_id = $2`,
      [projectId, input.userId],
    );
    return { member: toProjectMember(result.rows[0]) };
  });
}

export async function updateProjectMember(
  user: AuthUser,
  projectId: string,
  memberId: string,
  role: ProjectRole,
): Promise<{ member: ProjectMemberDto }> {
  const access = await getProjectAccess({ query }, user, projectId);
  requireProjectCapability(access, 'members');
  requireMutableProject(access);
  return withTransaction(async (tx) => {
    const target = await tx.query<ProjectMemberRow>(
      `SELECT pm.id, pm.project_id, pm.user_id, pm.role, pm.status, pm.created_at AS created_at,
              u.name, u.normalized_email
       FROM project_members pm JOIN users u ON u.id = pm.user_id
       JOIN projects p ON p.id = pm.project_id
       WHERE pm.id = $1 AND pm.project_id = $2 FOR UPDATE OF pm`,
      [memberId, projectId],
    );
    const member = target.rows[0];
    if (!member || member.status !== 'ACTIVE') {
      throw new HttpError(404, 'MEMBER_NOT_FOUND', 'Membre introuvable.');
    }
    preventProjectSelfElevation(user.id, member.user_id, member.role, role);
    await tx.query(`UPDATE project_members SET role = $2 WHERE id = $1`, [memberId, role]);
    await recordActivity(tx, user.id, access.project.organization_id, {
      projectId,
      action: 'project.member_role_updated',
      targetId: memberId,
      safeMetadata: { role },
    });
    const result = await tx.query<ProjectMemberRow>(
      `SELECT pm.id, pm.project_id, pm.user_id, pm.role, pm.status, pm.created_at AS created_at,
              u.name, u.normalized_email
       FROM project_members pm JOIN users u ON u.id = pm.user_id
       JOIN projects p ON p.id = pm.project_id WHERE pm.id = $1`,
      [memberId],
    );
    return { member: toProjectMember(result.rows[0]) };
  });
}

export async function removeProjectMember(
  user: AuthUser,
  projectId: string,
  memberId: string,
): Promise<{ success: true }> {
  const access = await getProjectAccess({ query }, user, projectId);
  requireProjectCapability(access, 'members');
  requireMutableProject(access);
  return withTransaction(async (tx) => {
    const target = await tx.query<ProjectMemberRow>(
      `SELECT pm.id, pm.project_id, pm.user_id, pm.role, pm.status, pm.created_at AS created_at,
              u.name, u.normalized_email
       FROM project_members pm JOIN users u ON u.id = pm.user_id
       JOIN projects p ON p.id = pm.project_id
       WHERE pm.id = $1 AND pm.project_id = $2 FOR UPDATE OF pm`,
      [memberId, projectId],
    );
    const member = target.rows[0];
    if (!member || member.status !== 'ACTIVE') {
      throw new HttpError(404, 'MEMBER_NOT_FOUND', 'Membre introuvable.');
    }
    await tx.query(`UPDATE project_members SET status = 'REMOVED' WHERE id = $1`, [memberId]);
    await revokeGrantsForProjectUser(tx, projectId, member.user_id, new Date());
    await createNotification(tx, member.user_id, access.project.organization_id, 'ACCESS_REVOKED', memberId);
    await recordActivity(tx, user.id, access.project.organization_id, {
      projectId,
      action: 'project.member_removed',
      targetId: memberId,
    });
    return { success: true as const };
  });
}
