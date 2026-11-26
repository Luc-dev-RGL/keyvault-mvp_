import { randomBytes } from 'node:crypto';
import { env } from '../../config/env.js';
import { query, withTransaction, type DbClient } from '../../lib/db.js';
import { generateOpaqueToken, hashToken } from '../../lib/tokens.js';
import { HttpError } from '../../middlewares/errors.js';
import type { AuthUser } from '../../types/user.js';
import { iso, isUniqueViolation } from '../../lib/validation.js';
import {
  getOrganizationMembership,
  requireOrganizationRole,
  revokeGrantsForProjectUser,
  type OrganizationMemberRow,
  type OrganizationRole,
} from '../../services/authorization.js';
import { invitationRoleSchema } from '../../lib/domain.schemas.js';
import { createNotification, recordActivity } from '../../services/traceability.js';

type OrganizationRow = {
  id: string;
  name: string;
  slug: string;
  owner_id: string;
  created_at: Date;
  updated_at: Date;
};

type OrganizationListRow = OrganizationRow & {
  role: OrganizationRole;
  member_count: string;
  project_count: string;
};

type MemberRow = OrganizationMemberRow & { name: string; normalized_email: string };

type InvitationRow = {
  id: string;
  organization_id: string;
  normalized_email: string;
  proposed_role: OrganizationRole;
  status: 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED';
  expires_at: Date;
  created_at: Date;
  invited_by_id: string;
};

export interface OrganizationDto {
  id: string;
  name: string;
  slug: string;
  role: OrganizationRole;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
  memberCount: number;
  projectCount: number;
}

export interface OrganizationMemberDto {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: OrganizationRole;
  status: 'ACTIVE' | 'REMOVED';
  joinedAt: string;
}

export interface InvitationDto {
  id: string;
  email: string;
  proposedRole: OrganizationRole;
  status: InvitationRow['status'];
  expiresAt: string;
  createdAt: string;
  devInvitationUrl?: string;
}

function invitationStatus(row: InvitationRow): InvitationRow['status'] {
  return row.status === 'PENDING' && row.expires_at <= new Date() ? 'EXPIRED' : row.status;
}

function toOrganization(row: OrganizationListRow): OrganizationDto {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    role: row.role,
    ownerId: row.owner_id,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    memberCount: Number(row.member_count),
    projectCount: Number(row.project_count),
  };
}

function toMember(row: MemberRow): OrganizationMemberDto {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    email: row.normalized_email,
    role: row.role,
    status: row.status,
    joinedAt: iso(row.joined_at),
  };
}

function toInvitation(row: InvitationRow, token?: string): InvitationDto {
  const invitation: InvitationDto = {
    id: row.id,
    email: row.normalized_email,
    proposedRole: row.proposed_role,
    status: invitationStatus(row),
    expiresAt: iso(row.expires_at),
    createdAt: iso(row.created_at),
  };
  if (token && env.isDev) {
    const origin = env.corsOrigins[0] ?? 'http://localhost:5173';
    invitation.devInvitationUrl = `${origin}/invitation?token=${encodeURIComponent(token)}`;
  }
  return invitation;
}

function slugify(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug || 'organization';
}

export async function listOrganizations(user: AuthUser): Promise<{ organizations: OrganizationDto[] }> {
  const result = await query<OrganizationListRow>(
    `SELECT o.id, o.name, o.slug, o.owner_id, o.created_at, o.updated_at, om.role,
            (SELECT count(*) FROM organization_members m
              WHERE m.organization_id = o.id AND m.status = 'ACTIVE') AS member_count,
            (SELECT count(*) FROM projects p WHERE p.organization_id = o.id) AS project_count
     FROM organizations o
     JOIN organization_members om ON om.organization_id = o.id AND om.user_id = $1 AND om.status = 'ACTIVE'
     ORDER BY o.created_at DESC`,
    [user.id],
  );
  return { organizations: result.rows.map(toOrganization) };
}

export async function createOrganization(
  user: AuthUser,
  input: { name: string },
): Promise<{ organization: OrganizationDto }> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const suffix = attempt === 0 ? '' : `-${randomBytes(4).toString('hex')}`;
    try {
      return await withTransaction(async (tx) => {
        const created = await tx.query<OrganizationRow>(
          `INSERT INTO organizations (name, slug, owner_id) VALUES ($1, $2, $3)
           RETURNING id, name, slug, owner_id, created_at, updated_at`,
          [input.name, `${slugify(input.name)}${suffix}`, user.id],
        );
        const organization = created.rows[0];
        await tx.query(
          `INSERT INTO organization_members (organization_id, user_id, role, status)
           VALUES ($1, $2, 'OWNER', 'ACTIVE')`,
          [organization.id, user.id],
        );
        await recordActivity(tx, user.id, organization.id, {
          action: 'organization.created',
          targetId: organization.id,
          safeMetadata: { memberCount: 1 },
        });
        return {
          organization: toOrganization({
            ...organization,
            role: 'OWNER',
            member_count: '1',
            project_count: '0',
          }),
        };
      });
    } catch (error) {
      if (!isUniqueViolation(error) || attempt === 4) throw error;
    }
  }
  throw new HttpError(409, 'SLUG_CONFLICT', 'Impossible de générer un identifiant d’organisation unique.');
}

export async function getOrganization(
  user: AuthUser,
  organizationId: string,
): Promise<{
  organization: OrganizationDto;
  members: OrganizationMemberDto[];
  invitations: InvitationDto[];
}> {
  const membership = await getOrganizationMembership(
    { query },
    user.id,
    organizationId,
  );
  const organizationResult = await query<OrganizationRow>(
    `SELECT id, name, slug, owner_id, created_at, updated_at FROM organizations WHERE id = $1`,
    [organizationId],
  );
  const organization = organizationResult.rows[0];
  if (!organization) throw new HttpError(404, 'ORGANIZATION_NOT_FOUND', 'Ressource introuvable.');

  const [members, invitations] = await Promise.all([
    query<MemberRow>(
      `SELECT om.id, om.organization_id, om.user_id, om.role, om.status, om.joined_at,
              u.name, u.normalized_email
       FROM organization_members om JOIN users u ON u.id = om.user_id
       WHERE om.organization_id = $1 ORDER BY om.joined_at ASC`,
      [organizationId],
    ),
    membership.role === 'OWNER' || membership.role === 'ADMIN'
      ? query<InvitationRow>(
          `SELECT id, organization_id, normalized_email, proposed_role, status, expires_at,
                  created_at, invited_by_id
           FROM invitations WHERE organization_id = $1 ORDER BY created_at DESC`,
          [organizationId],
        )
      : Promise.resolve({ rows: [] as InvitationRow[] }),
  ]);
  const counts = await query<{ member_count: string; project_count: string }>(
    `SELECT
       (SELECT count(*) FROM organization_members m WHERE m.organization_id = $1 AND m.status = 'ACTIVE') AS member_count,
       (SELECT count(*) FROM projects p WHERE p.organization_id = $1) AS project_count`,
    [organizationId],
  );

  return {
    organization: toOrganization({
      ...organization,
      role: membership.role,
      ...counts.rows[0],
    }),
    members: members.rows.map(toMember),
    invitations: invitations.rows.map((row) => toInvitation(row)),
  };
}

export async function updateOrganization(
  user: AuthUser,
  organizationId: string,
  input: { name: string },
): Promise<{ organization: OrganizationDto }> {
  const membership = await getOrganizationMembership({ query }, user.id, organizationId);
  requireOrganizationRole(membership, ['OWNER']);
  return withTransaction(async (tx) => {
    const updated = await tx.query<OrganizationRow>(
      `UPDATE organizations SET name = $2 WHERE id = $1
       RETURNING id, name, slug, owner_id, created_at, updated_at`,
      [organizationId, input.name],
    );
    const organization = updated.rows[0];
    if (!organization) throw new HttpError(404, 'ORGANIZATION_NOT_FOUND', 'Ressource introuvable.');
    await recordActivity(tx, user.id, organizationId, {
      action: 'organization.updated',
      targetId: organizationId,
    });
    const counts = await tx.query<{ member_count: string; project_count: string }>(
      `SELECT
         (SELECT count(*) FROM organization_members WHERE organization_id = $1 AND status = 'ACTIVE') AS member_count,
         (SELECT count(*) FROM projects WHERE organization_id = $1) AS project_count`,
      [organizationId],
    );
    return { organization: toOrganization({ ...organization, role: membership.role, ...counts.rows[0] }) };
  });
}

export async function deleteOrganization(user: AuthUser, organizationId: string): Promise<void> {
  const membership = await getOrganizationMembership({ query }, user.id, organizationId);
  requireOrganizationRole(membership, ['OWNER']);
  await withTransaction(async (tx) => {
    await tx.query(`SELECT id FROM organizations WHERE id = $1 FOR UPDATE`, [organizationId]);
    const lockedMembership = await tx.query<{ role: OrganizationRole }>(
      `SELECT role FROM organization_members
       WHERE organization_id = $1 AND user_id = $2 AND status = 'ACTIVE'
       FOR UPDATE`,
      [organizationId, user.id],
    );
    if (!lockedMembership.rows[0]) {
      throw new HttpError(404, 'ORGANIZATION_NOT_FOUND', 'Ressource introuvable.');
    }
    if (lockedMembership.rows[0].role !== 'OWNER') {
      throw new HttpError(403, 'FORBIDDEN', 'Action non autorisée dans cette organisation.');
    }
    const deleted = await tx.query(`DELETE FROM organizations WHERE id = $1`, [organizationId]);
    if ((deleted.rowCount ?? 0) === 0) {
      throw new HttpError(404, 'ORGANIZATION_NOT_FOUND', 'Ressource introuvable.');
    }
  });
}

export async function transferOwnership(
  user: AuthUser,
  organizationId: string,
  targetUserId: string,
): Promise<{ organization: OrganizationDto }> {
  const membership = await getOrganizationMembership({ query }, user.id, organizationId);
  requireOrganizationRole(membership, ['OWNER']);
  return withTransaction(async (tx) => {
    const organizationResult = await tx.query<OrganizationRow>(
      `SELECT id, name, slug, owner_id, created_at, updated_at FROM organizations
       WHERE id = $1 FOR UPDATE`,
      [organizationId],
    );
    const organization = organizationResult.rows[0];
    if (!organization || organization.owner_id !== user.id) {
      throw new HttpError(409, 'OWNERSHIP_CHANGED', 'Le propriétaire a changé. Rechargez l’organisation.');
    }
    const target = await tx.query<{ id: string }>(
      `SELECT id FROM organization_members
       WHERE organization_id = $1 AND user_id = $2 AND status = 'ACTIVE'`,
      [organizationId, targetUserId],
    );
    if (!target.rows[0]) throw new HttpError(404, 'MEMBER_NOT_FOUND', 'Membre introuvable.');

    const updated = await tx.query<OrganizationRow>(
      `UPDATE organizations SET owner_id = $2 WHERE id = $1
       RETURNING id, name, slug, owner_id, created_at, updated_at`,
      [organizationId, targetUserId],
    );
    await tx.query(
      `UPDATE organization_members SET role = CASE WHEN user_id = $2 THEN 'OWNER' ELSE 'ADMIN' END
       WHERE organization_id = $1 AND user_id IN ($2, $3) AND status = 'ACTIVE'`,
      [organizationId, targetUserId, user.id],
    );
    await recordActivity(tx, user.id, organizationId, {
      action: 'organization.ownership_transferred',
      targetId: organizationId,
      safeMetadata: { targetUserId },
    });
    const counts = await tx.query<{ member_count: string; project_count: string }>(
      `SELECT
         (SELECT count(*) FROM organization_members WHERE organization_id = $1 AND status = 'ACTIVE') AS member_count,
         (SELECT count(*) FROM projects WHERE organization_id = $1) AS project_count`,
      [organizationId],
    );
    return {
      organization: toOrganization({
        ...updated.rows[0],
        role: 'ADMIN',
        ...counts.rows[0],
      }),
    };
  });
}

export async function listInvitations(
  user: AuthUser,
  organizationId: string,
): Promise<{ invitations: InvitationDto[] }> {
  const membership = await getOrganizationMembership({ query }, user.id, organizationId);
  requireOrganizationRole(membership, ['OWNER', 'ADMIN']);
  const result = await query<InvitationRow>(
    `SELECT id, organization_id, normalized_email, proposed_role, status, expires_at, created_at, invited_by_id
     FROM invitations WHERE organization_id = $1 ORDER BY created_at DESC`,
    [organizationId],
  );
  return { invitations: result.rows.map((row) => toInvitation(row)) };
}

export async function createInvitation(
  user: AuthUser,
  organizationId: string,
  input: { email: string; proposedRole: OrganizationRole },
): Promise<{ invitation: InvitationDto; devInvitationUrl?: string }> {
  invitationRoleSchema.parse(input.proposedRole);
  const membership = await getOrganizationMembership({ query }, user.id, organizationId);
  requireOrganizationRole(membership, ['OWNER', 'ADMIN']);
  const existingMember = await query(
    `SELECT om.id FROM organization_members om
     JOIN users u ON u.id = om.user_id
     WHERE om.organization_id = $1 AND u.normalized_email = $2 AND om.status = 'ACTIVE'`,
    [organizationId, input.email],
  );
  if (existingMember.rows[0]) {
    throw new HttpError(409, 'ALREADY_MEMBER', 'Cet utilisateur est déjà membre actif.');
  }

  const token = generateOpaqueToken();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  return withTransaction(async (tx) => {
    const created = await tx.query<InvitationRow>(
      `INSERT INTO invitations
         (organization_id, normalized_email, proposed_role, token_hash, invited_by_id, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, organization_id, normalized_email, proposed_role, status, expires_at, created_at, invited_by_id`,
      [organizationId, input.email, input.proposedRole, hashToken(token), user.id, expiresAt],
    );
    const invitation = created.rows[0];
    await recordActivity(tx, user.id, organizationId, {
      action: 'invitation.sent',
      targetId: invitation.id,
      safeMetadata: { proposedRole: input.proposedRole },
    });
    const invitedUser = await tx.query<{ id: string }>(
      `SELECT id FROM users WHERE normalized_email = $1 AND status = 'ACTIVE'`,
      [input.email],
    );
    if (invitedUser.rows[0]) {
      await createNotification(tx, invitedUser.rows[0].id, organizationId, 'INVITATION_SENT', invitation.id);
    }
    const dto = toInvitation(invitation, token);
    return dto.devInvitationUrl
      ? { invitation: dto, devInvitationUrl: dto.devInvitationUrl }
      : { invitation: dto };
  });
}

async function ownedInvitationForUpdate(
  tx: DbClient,
  user: AuthUser,
  organizationId: string,
  invitationId: string,
): Promise<InvitationRow> {
  const membership = await getOrganizationMembership(tx, user.id, organizationId);
  requireOrganizationRole(membership, ['OWNER', 'ADMIN']);
  const result = await tx.query<InvitationRow>(
    `SELECT id, organization_id, normalized_email, proposed_role, status, expires_at, created_at, invited_by_id
     FROM invitations WHERE id = $1 AND organization_id = $2 FOR UPDATE`,
    [invitationId, organizationId],
  );
  const invitation = result.rows[0];
  if (!invitation) throw new HttpError(404, 'INVITATION_NOT_FOUND', 'Invitation introuvable.');
  return invitation;
}

export async function revokeInvitation(
  user: AuthUser,
  organizationId: string,
  invitationId: string,
): Promise<{ invitation: InvitationDto }> {
  return withTransaction(async (tx) => {
    const invitation = await ownedInvitationForUpdate(tx, user, organizationId, invitationId);
    if (invitation.status !== 'PENDING') {
      throw new HttpError(409, 'INVITATION_NOT_PENDING', 'Cette invitation n’est plus en attente.');
    }
    const updated = await tx.query<InvitationRow>(
      `UPDATE invitations SET status = 'REVOKED', revoked_at = now()
       WHERE id = $1 RETURNING id, organization_id, normalized_email, proposed_role, status, expires_at, created_at, invited_by_id`,
      [invitationId],
    );
    await recordActivity(tx, user.id, organizationId, {
      action: 'invitation.revoked',
      targetId: invitationId,
    });
    return { invitation: toInvitation(updated.rows[0]) };
  });
}

export async function renewInvitation(
  user: AuthUser,
  organizationId: string,
  invitationId: string,
): Promise<{ invitation: InvitationDto }> {
  return withTransaction(async (tx) => {
    const invitation = await ownedInvitationForUpdate(tx, user, organizationId, invitationId);
    if (invitation.status !== 'PENDING') {
      throw new HttpError(409, 'INVITATION_NOT_PENDING', 'Cette invitation n’est plus en attente.');
    }
    const updated = await tx.query<InvitationRow>(
      `UPDATE invitations SET expires_at = $2 WHERE id = $1
       RETURNING id, organization_id, normalized_email, proposed_role, status, expires_at, created_at, invited_by_id`,
      [invitationId, new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)],
    );
    await recordActivity(tx, user.id, organizationId, {
      action: 'invitation.renewed',
      targetId: invitationId,
    });
    return { invitation: toInvitation(updated.rows[0]) };
  });
}

export async function acceptInvitation(
  user: AuthUser,
  token: string,
): Promise<{ organizationId: string }> {
  return withTransaction(async (tx) => {
    const result = await tx.query<InvitationRow & { owner_id: string }>(
      `SELECT i.id, i.organization_id, i.normalized_email, i.proposed_role, i.status,
              i.expires_at, i.created_at, i.invited_by_id, o.owner_id
       FROM invitations i JOIN organizations o ON o.id = i.organization_id
       WHERE i.token_hash = $1 FOR UPDATE OF i`,
      [hashToken(token)],
    );
    const invitation = result.rows[0];
    if (
      !invitation ||
      invitation.normalized_email !== user.normalizedEmail ||
      invitation.status !== 'PENDING' ||
      invitation.expires_at <= new Date()
    ) {
      throw new HttpError(400, 'INVALID_INVITATION', 'Invitation invalide, expirée ou déjà utilisée.');
    }
    const role = invitationRoleSchema.parse(invitation.proposed_role);
    await tx.query(`SELECT id FROM organizations WHERE id = $1 FOR UPDATE`, [invitation.organization_id]);
    const existingMember = await tx.query<{ id: string; role: OrganizationRole; status: 'ACTIVE' | 'REMOVED' }>(
      `SELECT id, role, status FROM organization_members
       WHERE organization_id = $1 AND user_id = $2
       FOR UPDATE`,
      [invitation.organization_id, user.id],
    );
    const member = existingMember.rows[0];
    if (member?.status === 'ACTIVE') {
      throw new HttpError(409, 'ALREADY_MEMBER', 'Vous êtes déjà membre actif de cette organisation.');
    }
    if (member && member.role === 'OWNER') {
      throw new HttpError(403, 'OWNER_PROTECTED', 'Le propriétaire ne peut pas redevenir membre par invitation.');
    }
    await tx.query(
      `UPDATE invitations SET status = 'ACCEPTED', accepted_at = now() WHERE id = $1`,
      [invitation.id],
    );
    await tx.query(
      `INSERT INTO organization_members (organization_id, user_id, role, status)
       VALUES ($1, $2, $3, 'ACTIVE')
       ON CONFLICT (organization_id, user_id)
       DO UPDATE SET role = EXCLUDED.role, status = 'ACTIVE'`,
      [invitation.organization_id, user.id, role],
    );
    await recordActivity(tx, user.id, invitation.organization_id, {
      action: 'invitation.accepted',
      targetId: invitation.id,
      safeMetadata: { role },
    });
    await createNotification(
      tx,
      invitation.invited_by_id,
      invitation.organization_id,
      'INVITATION_ACCEPTED',
      invitation.id,
    );
    return { organizationId: invitation.organization_id };
  });
}

export async function getOrganizationMember(
  user: AuthUser,
  organizationId: string,
  memberId: string,
): Promise<{ member: OrganizationMemberDto }> {
  await getOrganizationMembership({ query }, user.id, organizationId);
  const result = await query<MemberRow>(
    `SELECT om.id, om.organization_id, om.user_id, om.role, om.status, om.joined_at,
            u.name, u.normalized_email
     FROM organization_members om JOIN users u ON u.id = om.user_id
     WHERE om.id = $1 AND om.organization_id = $2`,
    [memberId, organizationId],
  );
  const member = result.rows[0];
  if (!member) throw new HttpError(404, 'MEMBER_NOT_FOUND', 'Membre introuvable.');
  return { member: toMember(member) };
}

const ORG_ROLE_RANK: Record<OrganizationRole, number> = { MEMBER: 0, ADMIN: 1, OWNER: 2 };

export async function updateOrganizationMember(
  user: AuthUser,
  organizationId: string,
  memberId: string,
  role: OrganizationRole,
): Promise<{ member: OrganizationMemberDto }> {
  const membership = await getOrganizationMembership({ query }, user.id, organizationId);
  requireOrganizationRole(membership, ['OWNER', 'ADMIN']);
  return withTransaction(async (tx) => {
    const result = await tx.query<MemberRow & { owner_id: string }>(
      `SELECT om.id, om.organization_id, om.user_id, om.role, om.status, om.joined_at,
              u.name, u.normalized_email, o.owner_id
       FROM organization_members om
       JOIN users u ON u.id = om.user_id
       JOIN organizations o ON o.id = om.organization_id
       WHERE om.id = $1 AND om.organization_id = $2 FOR UPDATE OF om`,
      [memberId, organizationId],
    );
    const member = result.rows[0];
    if (!member || member.status !== 'ACTIVE') {
      throw new HttpError(404, 'MEMBER_NOT_FOUND', 'Membre introuvable.');
    }
    if (member.user_id === member.owner_id || role === 'OWNER') {
      throw new HttpError(403, 'OWNER_PROTECTED', 'Utilisez le transfert de propriété pour modifier le propriétaire.');
    }
    if (member.user_id === user.id && ORG_ROLE_RANK[role] > ORG_ROLE_RANK[member.role]) {
      throw new HttpError(403, 'SELF_ELEVATION_FORBIDDEN', 'Vous ne pouvez pas élever votre propre rôle.');
    }
      // s'il perdrait le dernier droit d’administration avant un transfert explicite.
    await tx.query(`UPDATE organization_members SET role = $2 WHERE id = $1`, [memberId, role]);
    const full = await tx.query<MemberRow>(
      `SELECT om.id, om.organization_id, om.user_id, om.role, om.status, om.joined_at,
              u.name, u.normalized_email
       FROM organization_members om JOIN users u ON u.id = om.user_id WHERE om.id = $1`,
      [memberId],
    );
    await recordActivity(tx, user.id, organizationId, {
      action: 'organization.member_role_updated',
      targetId: memberId,
      safeMetadata: { role },
    });
    return { member: toMember(full.rows[0]) };
  });
}

export async function removeOrganizationMember(
  user: AuthUser,
  organizationId: string,
  memberId: string,
): Promise<{ success: true }> {
  const membership = await getOrganizationMembership({ query }, user.id, organizationId);
  requireOrganizationRole(membership, ['OWNER', 'ADMIN']);
  return withTransaction(async (tx) => {
    const result = await tx.query<MemberRow & { owner_id: string }>(
      `SELECT om.id, om.organization_id, om.user_id, om.role, om.status, om.joined_at,
              u.name, u.normalized_email, o.owner_id
       FROM organization_members om JOIN users u ON u.id = om.user_id
       JOIN organizations o ON o.id = om.organization_id
       WHERE om.id = $1 AND om.organization_id = $2 FOR UPDATE OF om`,
      [memberId, organizationId],
    );
    const member = result.rows[0];
    if (!member || member.status !== 'ACTIVE') {
      throw new HttpError(404, 'MEMBER_NOT_FOUND', 'Membre introuvable.');
    }
    if (member.user_id === member.owner_id) {
      throw new HttpError(403, 'OWNER_PROTECTED', 'Le propriétaire doit transférer l’organisation avant de partir.');
    }
    await tx.query(`UPDATE organization_members SET status = 'REMOVED' WHERE id = $1`, [memberId]);
    await tx.query(
      `UPDATE project_members SET status = 'REMOVED'
       WHERE user_id = $1 AND project_id IN (SELECT id FROM projects WHERE organization_id = $2)`,
      [member.user_id, organizationId],
    );
    const projects = await tx.query<{ id: string }>(
      `SELECT id FROM projects WHERE organization_id = $1`,
      [organizationId],
    );
    for (const project of projects.rows) {
      await revokeGrantsForProjectUser(tx, project.id, member.user_id, new Date());
    }
    await createNotification(tx, member.user_id, organizationId, 'ACCESS_REVOKED', memberId);
    await recordActivity(tx, user.id, organizationId, {
      action: 'organization.member_removed',
      targetId: memberId,
      safeMetadata: { projectMembershipsRemoved: projects.rowCount ?? 0 },
    });
    return { success: true as const };
  });
}
