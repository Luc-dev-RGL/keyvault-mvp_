# Architecture technique

## Stack

| Composant | Choix |
|---|---|
| Frontend | React.js (SPA via Vite), TypeScript strict, React Router, Tailwind CSS, thème clair/sombre |
| Backend | Node.js (Express), TypeScript strict, architecture en couches |
| Base de données | PostgreSQL installé nativement, administré via `psql` ou pgAdmin |
| Accès aux données | SQL pur : driver officiel `pg` (node-postgres), requêtes paramétrées et migrations SQL versionnées ; aucun ORM |
| Identité | Authentification manuelle (Argon2id) |
| Sessions | Jetons opaques aléatoires en cookie `httpOnly`, empreinte SHA-256 en base |
| Chiffrement | AES-256-GCM via `node:crypto`, isolé côté serveur |
| Validation | Zod côté serveur ; validation ergonomique côté client React |

## Flux de données

```text
Navigateur (SPA React, :5173)
   │  fetch JSON — credentials: 'include', en-tête anti-CSRF X-Requested-With
   ▼
API REST Node.js (:4000/api/v1)
   helmet → CORS (liste blanche, credentials: true)
   → cookie-parser → express.json
   → anti-CSRF (Origin + X-Requested-With sur les mutations)
   → requireAuth (session opaque httpOnly → utilisateur)
   → validation Zod → autorisation (organisation, projet, rôle, périmètre, dates)
   → services métier → driver pg
   ▼
PostgreSQL local (:5432) — base « keyvault », compte applicatif dédié
```

Le frontend React ne se connecte jamais directement à PostgreSQL et ne manipule jamais la clé de chiffrement.

## Couches du backend

```text
src/
├── server.ts            Démarrage, arrêt gracieux (SIGINT/SIGTERM)
├── app.ts               Assemblage Express (sécurité, CORS, CSRF, routes)
├── config/env.ts        Variables d'environnement validées par Zod (fail-fast)
├── lib/                 db (pg), crypto (AES-256-GCM), password (Argon2id),
│                        tokens, envFile, validation et schémas partagés
├── middlewares/         auth (sessions), csrf, rateLimit, errors
├── services/            Autorisation et règles métier transversales
├── modules/             organisations, projects, vault, access, activity : routes → services → pg
└── routes/index.ts      Montage /api/v1
```

## Migrations PostgreSQL

Les fichiers `backend/sql/001_init.sql`, `002_collaboration.sql` et `003_scope_backfill.sql` sont appliqués dans l’ordre par `backend/scripts/migrate.mjs`. La table `schema_migrations` conserve le nom et l’empreinte SHA-256 de chaque migration. Une base créée avec l’ancien schéma initial est détectée et enregistrée comme baseline. La migration 002 laisse `scope_type` nullable pour permettre une mise à niveau pré-002 ; la migration 003 classe les sélections explicites, exige une confirmation manuelle pour les demandes sans lien et ajoute enfin la contrainte `NOT NULL`. Une base ayant déjà appliqué l’ancienne migration 002 exige `CONFIRM_LEGACY_ACCESS_SCOPE=true` après revue des périmètres historiques. Le runner retire les éventuelles commandes `BEGIN`/`COMMIT` des fichiers SQL et conserve une transaction unique jusqu’à l’enregistrement de l’empreinte dans `schema_migrations`.

```powershell
cd backend
npm run db:migrate
```

Aucun Prisma, ORM, service PostgreSQL cloud ou Docker n’est requis.

## Communication inter-origines

- CORS restrictif : liste blanche d’origines (`CORS_ORIGINS`), `credentials: true`, méthodes limitées.
- Cookies : `httpOnly`, `SameSite=Lax`, `Secure` en HTTPS ; `false` uniquement pour localhost en HTTP.
- Anti-CSRF : contrôle de `Origin` et exiger `X-Requested-With: XMLHttpRequest` sur toutes les mutations.
- Développement : le proxy Vite `/api → :4000` offre le même-origine ; en accès direct, renseigner `VITE_API_URL` et l’origine dans `CORS_ORIGINS`.

## Configuration locale

- `DATABASE_URL` pointe vers `localhost` et la base `keyvault`.
- La clé de chiffrement maître est fournie séparément au backend ; jamais stockée en base ni exposée dans le build React.
- Tous les horodatages sont stockés en UTC.
