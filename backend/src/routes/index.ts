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

// Les routeurs métier déclarent leurs chemins complets. Ils partagent tous la
// même authentification et le CSRF global est appliqué en amont par app.ts.
apiRouter.use(requireAuth);
apiRouter.use(organizationsRouter);
apiRouter.use(projectsRouter);
apiRouter.use(vaultRouter);
apiRouter.use(accessRouter);
apiRouter.use(activityRouter);
