export type OrganizationRole = 'OWNER' | 'ADMIN' | 'MEMBER';
export type ProjectRole = 'MANAGER' | 'DEVELOPER' | 'READER' | 'OBSERVER';
export type ProtectionLevel = 'STANDARD' | 'PROTECTED';
export type SecretClassification = 'CONFIDENTIAL' | 'INTERNAL';
export type SecretPermission = 'READ' | 'EXPORT';
export type GrantScope = 'ENVIRONMENT' | 'SELECTED_SECRETS';

export interface User {
  id: string;
  name: string;
  normalizedEmail: string;
  status: 'ACTIVE' | 'SUSPENDED';
  createdAt: string;
}

export interface SessionInfo {
  id: string;
  createdAt: string;
  expiresAt: string;
}

export interface Organization {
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

export interface OrganizationMember {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: OrganizationRole;
  status: 'ACTIVE' | 'REMOVED';
  joinedAt: string;
}

export interface Invitation {
  id: string;
  email: string;
  proposedRole: OrganizationRole;
  status: 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED';
  expiresAt: string;
  createdAt: string;
  /** Fourni uniquement par l'API en développement local, lorsqu'il est disponible. */
  devInvitationUrl?: string;
}

export interface OrganizationDetail {
  organization: Organization;
  members: OrganizationMember[];
  invitations: Invitation[];
}

export interface Environment {
  id: string;
  name: string;
  protectionLevel: ProtectionLevel;
  maxAccessDuration: number;
  requiresApproval: boolean;
}

export interface Project {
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
  environments: Environment[];
  secretCount: number;
  memberCount: number;
}

export interface ProjectDetail {
  project: Project;
  permissions: string[];
}

export interface ProjectMember {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: ProjectRole;
  status: 'ACTIVE' | 'REMOVED';
  joinedAt: string;
}

export interface Secret {
  id: string;
  environmentId: string;
  key: string;
  classification: SecretClassification;
  createdAt: string;
  updatedAt: string;
  updatedBy: { id: string; name: string } | null;
  permissions: { read: boolean; write: boolean; export: boolean };
}

export interface Grant {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  environmentId: string;
  environmentName: string;
  projectId: string;
  projectName: string;
  permissions: SecretPermission[];
  scopeType: GrantScope;
  secretIds: string[];
  startsAt: string;
  expiresAt: string;
  revokedAt: string | null;
  status: 'ACTIVE' | 'EXPIRED' | 'REVOKED';
  remainingSeconds: number;
  grantedByName: string;
}

export interface AccessRequest {
  id: string;
  requesterId: string;
  requesterName: string;
  requesterEmail: string;
  environmentId: string;
  environmentName: string;
  projectId: string;
  projectName: string;
  scopeType: GrantScope;
  secretIds: string[];
  permissions: SecretPermission[];
  reason: string;
  requestedDuration: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'EXPIRED';
  expiresAt: string;
  createdAt: string;
}

export interface Activity {
  id: string;
  actorId: string;
  actorName: string;
  organizationId: string;
  projectId: string;
  environmentId: string | null;
  action: string;
  targetId: string | null;
  result: 'SUCCESS' | 'DENIED' | 'FAILURE';
  safeMetadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface Notification {
  id: string;
  organizationId: string;
  organizationName: string;
  type:
    | 'INVITATION_SENT'
    | 'INVITATION_ACCEPTED'
    | 'ACCESS_REQUEST_SUBMITTED'
    | 'ACCESS_REQUEST_DECIDED'
    | 'ACCESS_GRANTED'
    | 'ACCESS_REVOKED'
    | 'ACCESS_EXPIRED'
    | string;
  relatedEntityId: string | null;
  readAt: string | null;
  createdAt: string;
}
