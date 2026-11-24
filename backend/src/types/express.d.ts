import type { AuthUser } from './user.js';

declare global {
  namespace Express {
    interface Request {
      /** Utilisateur authentifié (résolu depuis la session opaque). */
      user?: AuthUser;
      /** Session active en cours (id en base) pour les révolocations ciblées. */
      authSession?: { id: string };
    }
  }
}

export {};
