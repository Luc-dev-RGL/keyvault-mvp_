import { Router } from 'express';
import { asyncHandler } from '../../middlewares/errors.js';
import { currentUser, parseInput, parseUuid } from '../../lib/validation.js';
import {
  acceptInvitationSchema,
  createInvitationSchema,
  createOrganizationSchema,
  transferOwnershipSchema,
  updateOrganizationMemberSchema,
  updateOrganizationSchema,
} from '../../lib/domain.schemas.js';
import * as organizations from './organizations.service.js';

export const organizationsRouter = Router();

organizationsRouter.get(
  '/organizations',
  asyncHandler(async (req, res) => {
    res.json(await organizations.listOrganizations(currentUser(req)));
  }),
);

organizationsRouter.post(
  '/organizations',
  asyncHandler(async (req, res) => {
    const input = parseInput(createOrganizationSchema, req.body);
    res.status(201).json(await organizations.createOrganization(currentUser(req), input));
  }),
);

organizationsRouter.get(
  '/organizations/:orgId',
  asyncHandler(async (req, res) => {
    res.json(await organizations.getOrganization(currentUser(req), parseUuid(req.params.orgId)));
  }),
);

organizationsRouter.patch(
  '/organizations/:orgId',
  asyncHandler(async (req, res) => {
    const organizationId = parseUuid(req.params.orgId);
    const input = parseInput(updateOrganizationSchema, req.body);
    res.json(await organizations.updateOrganization(currentUser(req), organizationId, input));
  }),
);

organizationsRouter.delete(
  '/organizations/:orgId',
  asyncHandler(async (req, res) => {
    await organizations.deleteOrganization(currentUser(req), parseUuid(req.params.orgId));
    res.status(204).end();
  }),
);

organizationsRouter.post(
  '/organizations/:orgId/transfer-ownership',
  asyncHandler(async (req, res) => {
    const organizationId = parseUuid(req.params.orgId);
    const input = parseInput(transferOwnershipSchema, req.body);
    res.json(await organizations.transferOwnership(currentUser(req), organizationId, input.userId));
  }),
);

organizationsRouter.get(
  '/organizations/:orgId/invitations',
  asyncHandler(async (req, res) => {
    res.json(await organizations.listInvitations(currentUser(req), parseUuid(req.params.orgId)));
  }),
);

organizationsRouter.post(
  '/organizations/:orgId/invitations',
  asyncHandler(async (req, res) => {
    const organizationId = parseUuid(req.params.orgId);
    const input = parseInput(createInvitationSchema, req.body);
    res.status(201).json(await organizations.createInvitation(currentUser(req), organizationId, input));
  }),
);

organizationsRouter.delete(
  '/organizations/:orgId/invitations/:id',
  asyncHandler(async (req, res) => {
    const organizationId = parseUuid(req.params.orgId);
    const invitationId = parseUuid(req.params.id);
    res.json(await organizations.revokeInvitation(currentUser(req), organizationId, invitationId));
  }),
);

organizationsRouter.post(
  '/organizations/:orgId/invitations/:id/renew',
  asyncHandler(async (req, res) => {
    const organizationId = parseUuid(req.params.orgId);
    const invitationId = parseUuid(req.params.id);
    res.json(await organizations.renewInvitation(currentUser(req), organizationId, invitationId));
  }),
);

organizationsRouter.post(
  '/invitations/accept',
  asyncHandler(async (req, res) => {
    const input = parseInput(acceptInvitationSchema, req.body);
    res.json(await organizations.acceptInvitation(currentUser(req), input.token));
  }),
);

organizationsRouter.get(
  '/organizations/:orgId/members/:memberId',
  asyncHandler(async (req, res) => {
    const organizationId = parseUuid(req.params.orgId);
    const memberId = parseUuid(req.params.memberId);
    res.json(await organizations.getOrganizationMember(currentUser(req), organizationId, memberId));
  }),
);

organizationsRouter.patch(
  '/organizations/:orgId/members/:memberId',
  asyncHandler(async (req, res) => {
    const organizationId = parseUuid(req.params.orgId);
    const memberId = parseUuid(req.params.memberId);
    const input = parseInput(updateOrganizationMemberSchema, req.body);
    res.json(await organizations.updateOrganizationMember(currentUser(req), organizationId, memberId, input.role));
  }),
);

organizationsRouter.delete(
  '/organizations/:orgId/members/:memberId',
  asyncHandler(async (req, res) => {
    const organizationId = parseUuid(req.params.orgId);
    const memberId = parseUuid(req.params.memberId);
    res.json(await organizations.removeOrganizationMember(currentUser(req), organizationId, memberId));
  }),
);
