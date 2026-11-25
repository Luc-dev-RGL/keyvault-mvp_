import { Router } from 'express';

/**
 * Lots 5 & 6 — Coffre et restitution (F09, F10, F11, F12)
 * TODO : CRUD des variables chiffrées AES-256-GCM (lib/crypto), listage des
 * seules métadonnées, import .env transactionnel (parseur serveur, limites
 * 100 Ko / 500 variables), révélation temporisée, copie et export .env
 * contrôlés par périmètre autorisé.
 * Cf. docs/ROADMAP.md et docs/API-SPEC.md.
 */
export const vaultRouter = Router();

vaultRouter.all('*', (_req, res) => {
  res.status(501).json({
    error: {
      code: 'NOT_IMPLEMENTED',
      message: 'Module « coffre » : à implémenter (Lots 5 et 6 — Coffre et restitution).',
    },
  });
});
