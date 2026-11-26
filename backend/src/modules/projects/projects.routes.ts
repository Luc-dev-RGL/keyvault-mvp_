import { Router } from 'express';
import { asyncHandler } from '../../middlewares/errors.js';
import { currentUser, parseInput, parseUuid } from '../../lib/validation.js';
import {
  addProjectMemberSchema,
  createProjectSchema,
  updateEnvironmentSchema,
  updateProjectMemberSchema,
  updateProjectSchema,
} from '../../lib/domain.schemas.js';
import * as projects from './projects.service.js';

export const projectsRouter = Router();

projectsRouter.get(
  '/projects',
  asyncHandler(async (req, res) => {
    res.json(await projects.listProjects(currentUser(req)));
  }),
);

projectsRouter.get(
  '/organizations/:orgId/projects',
  asyncHandler(async (req, res) => {
    const organizationId = parseUuid(req.params.orgId);
    res.json(await projects.listProjects(currentUser(req), organizationId));
  }),
);

projectsRouter.post(
  '/organizations/:orgId/projects',
  asyncHandler(async (req, res) => {
    const organizationId = parseUuid(req.params.orgId);
    const input = parseInput(createProjectSchema, req.body);
    res.status(201).json(await projects.createProject(currentUser(req), organizationId, input));
  }),
);

projectsRouter.get(
  '/projects/:projectId',
  asyncHandler(async (req, res) => {
    res.json(await projects.getProject(currentUser(req), parseUuid(req.params.projectId)));
  }),
);

projectsRouter.patch(
  '/projects/:projectId',
  asyncHandler(async (req, res) => {
    const projectId = parseUuid(req.params.projectId);
    const input = parseInput(updateProjectSchema, req.body);
    res.json(await projects.updateProject(currentUser(req), projectId, input));
  }),
);

projectsRouter.delete(
  '/projects/:projectId',
  asyncHandler(async (req, res) => {
    await projects.deleteProject(currentUser(req), parseUuid(req.params.projectId));
    res.status(204).end();
  }),
);

projectsRouter.post(
  '/projects/:projectId/archive',
  asyncHandler(async (req, res) => {
    res.json(await projects.archiveProject(currentUser(req), parseUuid(req.params.projectId)));
  }),
);

projectsRouter.get(
  '/projects/:projectId/members',
  asyncHandler(async (req, res) => {
    res.json(await projects.listProjectMembers(currentUser(req), parseUuid(req.params.projectId)));
  }),
);

projectsRouter.post(
  '/projects/:projectId/members',
  asyncHandler(async (req, res) => {
    const projectId = parseUuid(req.params.projectId);
    const input = parseInput(addProjectMemberSchema, req.body);
    res.status(201).json(await projects.addProjectMember(currentUser(req), projectId, input));
  }),
);

projectsRouter.patch(
  '/projects/:projectId/members/:memberId',
  asyncHandler(async (req, res) => {
    const projectId = parseUuid(req.params.projectId);
    const memberId = parseUuid(req.params.memberId);
    const input = parseInput(updateProjectMemberSchema, req.body);
    res.json(await projects.updateProjectMember(currentUser(req), projectId, memberId, input.role));
  }),
);

projectsRouter.delete(
  '/projects/:projectId/members/:memberId',
  asyncHandler(async (req, res) => {
    const projectId = parseUuid(req.params.projectId);
    const memberId = parseUuid(req.params.memberId);
    res.json(await projects.removeProjectMember(currentUser(req), projectId, memberId));
  }),
);

projectsRouter.get(
  '/projects/:projectId/environments/:envId',
  asyncHandler(async (req, res) => {
    const projectId = parseUuid(req.params.projectId);
    const environmentId = parseUuid(req.params.envId);
    res.json(await projects.getProjectEnvironment(currentUser(req), projectId, environmentId));
  }),
);

projectsRouter.patch(
  '/projects/:projectId/environments/:envId',
  asyncHandler(async (req, res) => {
    const projectId = parseUuid(req.params.projectId);
    const environmentId = parseUuid(req.params.envId);
    const input = parseInput(updateEnvironmentSchema, req.body);
    res.json(await projects.updateProjectEnvironment(currentUser(req), projectId, environmentId, input));
  }),
);
