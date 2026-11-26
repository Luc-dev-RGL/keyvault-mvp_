import { Router } from 'express';
import { asyncHandler } from '../../middlewares/errors.js';
import { currentUser, parseInput, parseUuid } from '../../lib/validation.js';
import {
  createAccessRequestSchema,
  createGrantSchema,
  decideAccessRequestSchema,
  extendGrantSchema,
} from '../../lib/domain.schemas.js';
import * as access from './access.service.js';

export const accessRouter = Router();

accessRouter.get(
  '/me/grants',
  asyncHandler(async (req, res) => {
    res.json(await access.listMyGrants(currentUser(req)));
  }),
);

accessRouter.get(
  '/projects/:projectId/grants',
  asyncHandler(async (req, res) => {
    res.json(await access.listProjectGrants(currentUser(req), parseUuid(req.params.projectId)));
  }),
);

accessRouter.post(
  '/environments/:envId/grants',
  asyncHandler(async (req, res) => {
    const environmentId = parseUuid(req.params.envId);
    const input = parseInput(createGrantSchema, req.body);
    res.status(201).json(await access.createGrant(currentUser(req), environmentId, input));
  }),
);

accessRouter.get(
  '/environments/:envId/access-requests',
  asyncHandler(async (req, res) => {
    res.json(await access.listEnvironmentRequests(currentUser(req), parseUuid(req.params.envId)));
  }),
);

accessRouter.get(
  '/projects/:projectId/access-requests',
  asyncHandler(async (req, res) => {
    res.json(await access.listProjectRequests(currentUser(req), parseUuid(req.params.projectId)));
  }),
);

accessRouter.post(
  '/environments/:envId/access-requests',
  asyncHandler(async (req, res) => {
    const environmentId = parseUuid(req.params.envId);
    const input = parseInput(createAccessRequestSchema, req.body);
    res.status(201).json(await access.createAccessRequest(currentUser(req), environmentId, input));
  }),
);

accessRouter.post(
  '/access-requests/:id/cancel',
  asyncHandler(async (req, res) => {
    res.json(await access.cancelAccessRequest(currentUser(req), parseUuid(req.params.id)));
  }),
);

accessRouter.post(
  '/access-requests/:id/decide',
  asyncHandler(async (req, res) => {
    const requestId = parseUuid(req.params.id);
    const input = parseInput(decideAccessRequestSchema, req.body);
    res.json(await access.decideAccessRequest(currentUser(req), requestId, input));
  }),
);

accessRouter.post(
  '/grants/:id/revoke',
  asyncHandler(async (req, res) => {
    res.json(await access.revokeGrant(currentUser(req), parseUuid(req.params.id)));
  }),
);

accessRouter.post(
  '/grants/:id/extend',
  asyncHandler(async (req, res) => {
    const grantId = parseUuid(req.params.id);
    const input = parseInput(extendGrantSchema, req.body);
    res.json(await access.extendGrant(currentUser(req), grantId, input.durationHours));
  }),
);
