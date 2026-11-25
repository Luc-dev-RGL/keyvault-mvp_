# Roadmap de développement (8 lots)

Conformément au cahier des charges, chaque lot suit le cycle : implémentation API + UI,
vérification des permissions serveur, tests automatisés, revue des fichiers préparés,
commit et push. **Les contrôles d'autorisation sont mis en place avant l'ouverture des
actions de copie et d'export.**

## État d'avancement

| Lot | Périmètre | Convention de commit | État |
|---|---|---|---|
| **1 — Fondations** | Backend Node.js + frontend React.js, PostgreSQL local, configuration, scripts SQL et Git | `chore: initialize node and react local development` | Livré |
| **2 — Identité** | Utilisateurs, hachage Argon2id, sessions opaques `httpOnly`, CORS/CSRF, écrans d'authentification React | `feat: implement manual authentication and sessions` | Livré (base) |
| **3 — Collaboration** | Organisations, invitations, membres et gestion des rôles (F04, F05, F06) | `feat: add organizations and memberships` | À venir |
| **4 — Projets** | Projets et environnements isolés avec création transactionnelle (F07, F08) | `feat: implement project environments` | À venir |
| **5 — Coffre** | Service AES-256-GCM, CRUD des variables masquées, import `.env` transactionnel (F09, F10) | `feat: add encrypted environment vault` | À venir |
| **6 — Restitution** | Révélation temporisée (15 s), copie et export `.env` contrôlés (F11, F12) | `feat: add authorized secret copy and export` | À venir |
| **7 — Gouvernance** | Partage direct, demandes d'accès, approbations atomiques, expiration dynamique et révocation (F13 → F16) | `feat: implement temporary access workflows` | À venir |
| **8 — Finalisation** | Journal d'activité, notifications internes, tests complets, documentation Windows/PowerShell (F17, F18) | `test: validate collaborative MVP` | À venir |

## Ce qui est déjà en place pour la suite

- **Schéma SQL complet** (17 tables, `backend/sql/001_init.sql`) : les Lots 3 à 8 peuvent implémenter leurs services sans toucher au modèle.
- **Squelettes de modules** (`backend/src/modules/*`) : chaque module est monté et protégé par `requireAuth` ; il renvoie `501 NOT_IMPLEMENTED` en attendant son lot.
- **Fondations sécurité prêtes à l'emploi** : `lib/crypto.ts` (AES-256-GCM versionné), `lib/password.ts` (Argon2id), `lib/tokens.ts` (jetons opaques), middlewares CSRF/rate-limit/erreurs.
- **Frontend** : routeur, layout, thème clair/sombre, client API normalisé, garde d'authentification, écrans placeholder par lot.
- **Documentation** : `docs/API-SPEC.md` (endpoints restants détaillés), `docs/PERMISSIONS.md` (matrice à implémenter), `docs/SECURITY.md` (règles de chaque restitution).

## Ordre de travail recommandé

1. **Lot 3** : service organisations (transactions pour la création), invitations (jeton + empreinte), membres/rôles avec contrôles « dernier propriétaire » et « pas d'auto-élévation ».
2. **Lot 4** : création transactionnelle projet + 3 environnements + événement d'activité ; affichage limité aux projets autorisés.
3. **Lot 5** : CRUD du coffre branché sur `lib/crypto.ts` ; parseur `.env` serveur (commentaires, guillemets, multilignes, 100 Ko / 500 variables) ; listage métadonnées uniquement.
4. **Lot 6** : révélation temporisée avec `Cache-Control: no-store`, remasquage 15 s côté React, export `.env` avec test lecture-écriture.
5. **Lot 7** : demandes/approbations en transactions SQL explicites (`withTransaction` : BEGIN/COMMIT/ROLLBACK ; prévention double approbation), créneaux 1 h / 4 h / 24 h plafonnés par l'environnement, évaluation dynamique des dates à chaque opération.
6. **Lot 8** : journal d'activité, notifications, suite de tests (services, API, parcours React), documentation finale.

## Données fictives

`backend/sql/seed.sql` est **volontairement vide** : l'insertion du jeu de données sera
réalisée **après validation de l'architecture** (comptes de démonstration, organisation,
projets, variables chiffrées, attributions temporaires cohérentes avec la matrice de
`docs/PERMISSIONS.md`).
