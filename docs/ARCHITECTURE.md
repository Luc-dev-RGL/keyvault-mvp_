# Architecture technique

## Stack

| Composant | Choix |
|---|---|
| Frontend | React.js (SPA via Vite), TypeScript strict, React Router, Tailwind CSS, thème clair/sombre |
| Backend | Node.js (Express), TypeScript strict, architecture en couches |
| Base de données | PostgreSQL installé nativement, administré via `psql` ou pgAdmin |
| Accès aux données | SQL pur : driver officiel `pg` (node-postgres), requêtes paramétrées écrites à la main, scripts SQL de schéma (aucun ORM) |
| Identité | Authentification manuelle (Argon2id) |
| Sessions | Jetons opaques aléatoires en cookie `httpOnly`, empreinte SHA-256 en base |
| Chiffrement | AES-256-GCM via `node:crypto`, isolé côté serveur |
| Validation | Zod côté serveur et côté client |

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
   → validation Zod (contrats d'API) → autorisation
   → services métier → driver pg
   ▼
PostgreSQL local (:5432) — base « keyvault », compte applicatif à privilèges limités
```

Le frontend React ne se connecte **jamais** directement à PostgreSQL et ne manipule **jamais** la clé de chiffrement.

## Couches du backend

```text
src/
├── server.ts            Démarrage, arrêt gracieux (SIGINT/SIGTERM)
├── app.ts               Assemblage Express (sécurité, CORS, CSRF, routes)
├── config/env.ts        Variables d'environnement validées par Zod (fail-fast)
├── lib/                 Modules transverses : db (driver pg), crypto (AES-256-GCM),
│                        password (Argon2id), tokens (ophaque/SHA-256), logger
├── middlewares/         auth (sessions), csrf, rateLimit, errors (HttpError/Zod)
├── modules/             Un dossier par domaine métier : routes → controller →
│                        service → driver pg (auth livré ; orgs/projets/vault/
│                        access/activity à venir — cf. ROADMAP)
└── routes/index.ts      Montage /api/v1 (health, auth, modules à venir protégés)
```

## Communication inter-origines

- **CORS restrictif** : liste blanche d'origines (`CORS_ORIGINS`), `credentials: true`, méthodes limitées.
- **Cookies** : `httpOnly`, `SameSite=Lax`, `Secure` en HTTPS (exception documentée pour `localhost` HTTP).
- **Anti-CSRF** : contrôle de l'en-tête `Origin` + en-tête personnalisé `X-Requested-With: XMLHttpRequest` exigé sur toutes les mutations.
- **Développement** : le proxy Vite (`/api → :4000`) offre le même-origine ; en accès direct, renseigner `VITE_API_URL` et l'origine dans `CORS_ORIGINS`.

## Configuration locale

- `DATABASE_URL` pointe vers `localhost` et la base `keyvault` — compte applicatif à privilèges limités (`scripts/init-postgres.ps1`), migrations réservées au contexte prévu.
- La **clé de chiffrement maître** est fournie séparément via les variables d'environnement du serveur Node.js ; elle n'est jamais stockée en base ni exposée dans le build React (`VITE_*`).
- Tous les horodatages sont stockés en **UTC**.
