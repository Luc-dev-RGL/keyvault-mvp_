import { Router } from 'express';
import { asyncHandler } from '../../middlewares/errors.js';
import { secretReadRateLimiter } from '../../middlewares/rateLimit.js';
import { currentUser, parseInput, parseUuid } from '../../lib/validation.js';
import {
  createSecretSchema,
  envContentSchema,
  exportSecretsSchema,
  importEnvSchema,
  updateSecretSchema,
} from '../../lib/domain.schemas.js';
import * as vault from './vault.service.js';

export const vaultRouter = Router();

vaultRouter.get(
  '/projects/:projectId/environments/:envId/secrets',
  asyncHandler(async (req, res) => {
    const projectId = parseUuid(req.params.projectId);
    const environmentId = parseUuid(req.params.envId);
    res.json(await vault.listSecrets(currentUser(req), projectId, environmentId));
  }),
);

vaultRouter.post(
  '/projects/:projectId/environments/:envId/secrets',
  asyncHandler(async (req, res) => {
    const projectId = parseUuid(req.params.projectId);
    const environmentId = parseUuid(req.params.envId);
    const input = parseInput(createSecretSchema, req.body);
    res.status(201).json(await vault.createSecret(currentUser(req), projectId, environmentId, input));
  }),
);

vaultRouter.patch(
  '/secrets/:secretId',
  asyncHandler(async (req, res) => {
    const secretId = parseUuid(req.params.secretId);
    const input = parseInput(updateSecretSchema, req.body);
    res.json(await vault.updateSecret(currentUser(req), secretId, input));
  }),
);

vaultRouter.delete(
  '/secrets/:secretId',
  asyncHandler(async (req, res) => {
    await vault.deleteSecret(currentUser(req), parseUuid(req.params.secretId));
    res.status(204).end();
  }),
);

vaultRouter.post(
  '/environments/:envId/secrets/import:preview',
  asyncHandler(async (req, res) => {
    const environmentId = parseUuid(req.params.envId);
    const input = parseInput(envContentSchema, req.body);
    res.json(await vault.previewImport(currentUser(req), environmentId, input.content));
  }),
);

vaultRouter.post(
  '/environments/:envId/secrets/import',
  asyncHandler(async (req, res) => {
    const environmentId = parseUuid(req.params.envId);
    const input = parseInput(importEnvSchema, req.body);
    res.json(await vault.importSecrets(currentUser(req), environmentId, input.content, input.overwrite));
  }),
);

vaultRouter.get(
  '/secrets/:secretId/value',
  secretReadRateLimiter,
  asyncHandler(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await vault.revealSecret(currentUser(req), parseUuid(req.params.secretId)));
  }),
);

vaultRouter.post(
  '/environments/:envId/export',
  asyncHandler(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const environmentId = parseUuid(req.params.envId);
    const input = parseInput(exportSecretsSchema, req.body ?? {});
    res.json(await vault.exportSecrets(currentUser(req), environmentId, input.secretIds));
  }),
);
