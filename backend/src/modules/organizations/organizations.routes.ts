import { Router } from 'express';

/**
 * Lot 3 — Collaboration (F04, F05, F06)
 * TODO : organisations (création, sélection, renommage, transfert de propriété,
 * suppression), invitations (jeton aléatoire, validité 7 jours, usage unique),
 * membres et rôles (listage, affectation aux projets, modification, retrait).
 * Cf. docs/ROADMAP.md et docs/API-SPEC.md.
 */
export const organizationsRouter = Router();

organizationsRouter.all('*', (_req, res) => {
  res.status(501).json({
    error: {
      code: 'NOT_IMPLEMENTED',
      message: 'Module « organisations » : à implémenter (Lot 3 — Collaboration).',
    },
  });
});
