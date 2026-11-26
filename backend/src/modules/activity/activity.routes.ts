import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middlewares/errors.js';
import { currentUser, parseInput, parseUuid } from '../../lib/validation.js';
import * as activity from './activity.service.js';

export const activityRouter = Router();

const activityQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  action: z.string().trim().min(1).max(100).optional(),
  result: z.enum(['SUCCESS', 'DENIED', 'FAILURE']).optional(),
});

activityRouter.get(
  '/projects/:projectId/activity',
  asyncHandler(async (req, res) => {
    const projectId = parseUuid(req.params.projectId);
    const filters = parseInput(activityQuerySchema, req.query);
    res.json(await activity.listProjectActivity(currentUser(req), projectId, filters));
  }),
);

activityRouter.get(
  '/me/notifications',
  asyncHandler(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await activity.listMyNotifications(currentUser(req)));
  }),
);

activityRouter.post(
  '/me/notifications/:id/read',
  asyncHandler(async (req, res) => {
    res.json(await activity.markNotificationRead(currentUser(req), parseUuid(req.params.id)));
  }),
);

activityRouter.post(
  '/me/notifications/read-all',
  asyncHandler(async (req, res) => {
    res.json(await activity.markAllNotificationsRead(currentUser(req)));
  }),
);
