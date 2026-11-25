import { Router } from 'express';

/**
 * Lot 4 — Projets (F07, F08)
 * TODO : création transactionnelle (projet + 3 environnements + événement
 * d'activité), listage filtré par autorisations, recherche, modification,
 * archivage, paramétrage des environnements (protection, durée max,
 * exigence d'approbation).
 * Cf. docs/ROADMAP.md et docs/API-SPEC.md.
 */
export const projectsRouter = Router();

projectsRouter.all('*', (_req, res) => {
  res.status(501).json({
    error: {
      code: 'NOT_IMPLEMENTED',
      message: 'Module « projets » : à implémenter (Lot 4 — Projets et environnements).',
    },
  });
});
