import { Router } from 'express';

/**
 * Lot 7 — Gouvernance (F13, F14, F15, F16)
 * TODO : partage direct par un gestionnaire habilité, demandes d'accès
 * (environnent, périmètre explicite, justification, durée), approbations
 * atomiques en transaction SQL — withTransaction() BEGIN/COMMIT (pas
 * d'auto-approbation), expiration dynamique évaluée côté serveur à chaque lecture/copie/export, révocation.
 * Cf. docs/ROADMAP.md et docs/API-SPEC.md.
 */
export const accessRouter = Router();

accessRouter.all('*', (_req, res) => {
  res.status(501).json({
    error: {
      code: 'NOT_IMPLEMENTED',
      message: 'Module « accès temporaires » : à implémenter (Lot 7 — Gouvernance).',
    },
  });
});
