import { Request, Response, Router } from 'express';
import { requireAuth } from '../middlewares/auth.js';
import { authRouter } from '../modules/auth/auth.routes.js';
import { accessRouter } from '../modules/access/access.routes.js';
import { activityRouter } from '../modules/activity/activity.routes.js';
import { organizationsRouter } from '../modules/organizations/organizations.routes.js';
import { projectsRouter } from '../modules/projects/projects.routes.js';
import { vaultRouter } from '../modules/vault/vault.routes.js';

export const apiRouter = Router();

apiRouter.get('/health', (_req: Request, res: Response) => {
  res.status(200).json({
    status: 'ok',
    service: 'keyvault-api',
    time: new Date().toISOString(),
  });
});

apiRouter.use('/auth', authRouter);

// Modules à venir — Lot 3 à Lot 8 (cf. docs/ROADMAP.md).
// Chaque module est déjà protégé par l'authentification (refus par défaut).
const upcomingModules: Array<[string, Router]> = [
  ['/organizations', organizationsRouter],
  ['/projects', projectsRouter],
  ['/vault', vaultRouter],
  ['/access', accessRouter],
  ['/activity', activityRouter],
];

for (const [path, router] of upcomingModules) {
  apiRouter.use(path, requireAuth, router);
}
