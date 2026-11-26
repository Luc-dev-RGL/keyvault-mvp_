# Roadmap de développement (8 lots)

| Lot | Périmètre | État |
|---|---|---|
| 1 — Fondations | Backend Node.js, frontend React, PostgreSQL local, migrations SQL et Git | Livré |
| 2 — Identité | Argon2id, sessions opaques, CORS/CSRF, profil et sessions | Livré |
| 3 — Collaboration | Organisations, invitations, membres et rôles | Implémenté |
| 4 — Projets | Projets, membres et environnements isolés | Implémenté |
| 5 — Coffre | AES-256-GCM, CRUD masqué, import `.env` transactionnel | Implémenté |
| 6 — Restitution | Révélation 15 s, copie et export contrôlés | Implémenté |
| 7 — Gouvernance | Partage, demandes, approbations, expiration, révocation | Implémenté |
| 8 — Finalisation | Activité, notifications, seed local et documentation | Implémenté |

## Vérification

- Backend : `npm run typecheck`, tests automatisés lorsqu’ils sont configurés.
- Frontend : `npm run typecheck` et `npm run build`.
- PostgreSQL : `npm run db:migrate` puis `npm run db:seed` pour un environnement de démonstration.
- Les parcours navigateur doivent être vérifiés avec l’API et PostgreSQL démarrés.

## Hors MVP

CLI, injection directe, GitHub Sentinel, KMS/HSM, MFA, rotation automatique, versions de secrets, audit avancé et politiques conditionnelles ne sont pas présentés comme opérationnels.
