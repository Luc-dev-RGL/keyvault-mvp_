import { Router } from 'express';

/**
 * Lot 8 — Finalisation (F17, F18)
 * TODO : journal d'activité simple (filtres par projet et type d'événement,
 * jamais de valeur de secret ni de jeton) et centre de notifications internes
 * (invitations, demandes, décisions, marquage comme lu).
 * Cf. docs/ROADMAP.md et docs/API-SPEC.md.
 */
export const activityRouter = Router();

activityRouter.all('*', (_req, res) => {
  res.status(501).json({
    error: {
      code: 'NOT_IMPLEMENTED',
      message: 'Module « activité » : à implémenter (Lot 8 — Finalisation).',
    },
  });
});
