# KeyVault — MVP collaboratif

Centraliser les variables de projet et contrôler précisément **qui** peut les récupérer, dans **quel environnement** et **pendant combien de temps**, via une API Node.js sécurisée et une interface React.js réactive.

> Documentation technique : voir `docs/` (architecture, modèle de données, spécification API, permissions, sécurité, roadmap en 8 lots).

## Architecture

| Composant | Choix technique |
|---|---|
| Backend | Node.js (Express), TypeScript strict, architecture en couches |
| Frontend | React.js (SPA via Vite), TypeScript strict, React Router, Tailwind CSS |
| Base de données | PostgreSQL installé nativement (local), accès via SQL pur : driver officiel `pg` (node-postgres), backend uniquement (aucun ORM) |
| Identité | Authentification manuelle (Argon2id), sessions opaques en cookie `httpOnly` |
| Chiffrement | AES-256-GCM via `node:crypto`, strictement isolé côté serveur |
| Validation | Zod côté serveur (contrats d'API) et côté client React |

**Flux de données** : navigateur (React) → API REST Node.js → validation Zod + autorisation → services métier → driver `pg` → PostgreSQL local. Le frontend ne se connecte jamais directement à PostgreSQL et ne manipule jamais la clé de chiffrement.

## Structure du dépôt

```text
keyvault/
├── backend/            API REST (Express + TypeScript)
│   ├── sql/            Scripts SQL (001_init.sql : schéma ; seed.sql : volontairement vide pour l'instant)
│   └── src/            config, lib, middlewares, modules, routes
├── frontend/           SPA React (Vite + TypeScript + Tailwind CSS)
├── docs/               Documentation technique et roadmap (8 lots)
└── scripts/            Scripts PowerShell (PostgreSQL : init, sauvegarde, restauration)
```

## Prérequis (Windows / PowerShell)

1. **Node.js LTS ≥ 20.11** — https://nodejs.org (vérifier : `node -v`)
2. **PostgreSQL ≥ 14** installé nativement (vérifier : `psql --version`) — aucun Docker requis
3. **Git** (`git --version`)

## Installation pas à pas (PowerShell)

```powershell
# 1. Dépendances (npm, avec package-lock.json commité)
cd backend  ; npm install ; cd ..
cd frontend ; npm install ; cd ..

# 2. Base de données + utilisateur applicatif à privilèges limités
.\scripts\init-postgres.ps1 -DbName keyvault -AppUser keyvault_app -AppPassword "MotDePasseFort123!"

# 3. Configuration backend
Copy-Item backend\.env.example backend\.env
#   DATABASE_URL          = postgresql://keyvault_app:MotDePasseFort123!@localhost:5432/keyvault
#   ENCRYPTION_MASTER_KEY = node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
#   CORS_ORIGINS          = http://localhost:5173

# 4. Configuration frontend (facultative en dev : le proxy Vite /api -> :4000 est actif)
Copy-Item frontend\.env.example frontend\.env

# 5. Schéma PostgreSQL (scripts SQL — appliqué automatiquement par .\scripts\init-postgres.ps1 à l'étape 2)
#    Application manuelle si nécessaire :
psql -U keyvault_app -d keyvault -v ON_ERROR_STOP=1 -f backend/sql/001_init.sql

# 6. Démarrage (deux terminaux)
cd backend  ; npm run dev    # API  -> http://localhost:4000/api/v1
cd frontend ; npm run dev    # SPA  -> http://localhost:5173
```

### Vérifier l'installation

- API : `GET http://localhost:4000/api/v1/health` → `{"status":"ok",...}`
- SPA : ouvrir http://localhost:5173, créer un compte (mot de passe : 12 caractères minimum, avec majuscule, minuscule et chiffre), se connecter, modifier le profil, changer le mot de passe, consulter les sessions actives.

## État du MVP (8 lots)

| Lot | Périmètre | État |
|---|---|---|
| 1 — Fondations | Monorepo, backend Node.js, frontend React, PostgreSQL local, scripts SQL, Git | Livré |
| 2 — Identité | Inscription/connexion, Argon2id, sessions `httpOnly`, CORS/CSRF, écrans d'authentification | Livré (base) |
| 3 — Collaboration | Organisations, invitations, membres, rôles | À venir |
| 4 — Projets | Projets et environnements isolés, création transactionnelle | À venir |
| 5 — Coffre | AES-256-GCM, CRUD des variables masquées, import `.env` transactionnel | À venir |
| 6 — Restitution | Révélation temporisée (15 s), copie et export `.env` contrôlés | À venir |
| 7 — Gouvernance | Partage, demandes d'accès, approbations, expiration, révocation | À venir |
| 8 — Finalisation | Journal d'activité, notifications, tests, documentation complète | À venir |

> L'insertion d'un jeu de données fictives (`backend/sql/seed.sql`) est **volontairement vide** : elle sera réalisée après validation de l'architecture (cf. `docs/ROADMAP.md`).

## Exploitation PostgreSQL (PowerShell)

```powershell
.\scripts\backup-db.ps1  -Database keyvault -BackupFile .\backups\keyvault-20251101-1200.dump
.\scripts\restore-db.ps1 -Database keyvault -BackupFile .\backups\keyvault-20251101-1200.dump
```

La clé de chiffrement maître doit être sauvegardée **séparément** de la base : sa perte rend les données irrécupérables (cf. `docs/SECURITY.md`).

## Sécurité (résumé)

- Mots de passe hachés **Argon2id** ; sessions **opaques** (empreinte SHA-256 en base) en cookie `httpOnly`, `SameSite=Lax`, `Secure` en HTTPS.
- **CORS** restrictif (liste blanche d'origines, `credentials: true`) + contrôle de l'en-tête `Origin` + en-tête anti-CSRF (`X-Requested-With`) sur les mutations.
- **Rate limiting** sur la connexion, l'inscription et la récupération de compte.
- Valeurs chiffrées **AES-256-GCM** (nonce unique par chiffrement, tag d'authentification, version de clé) ; aucune valeur en clair dans PostgreSQL.
- `Cache-Control: no-store` sur les réponses sensibles ; aucun secret dans les journaux, les URL applicatives, les notifications ou le stockage navigateur.
- `.env` ignoré par Git, `.env.example` sans données réelles, `package-lock.json` commité (dépendances verrouillées).

## Limites connues (MVP)

- L'expiration ou la révocation bloque les nouvelles récupérations via l'API, mais ne supprime pas une valeur déjà copiée ni un fichier `.env` déjà téléchargé.
- Modifier ou supprimer un secret dans KeyVault ne révoque pas la clé chez son fournisseur tiers : en cas de fuite, régénérer et révoquer à la source.
- Le MVP n'est pas une architecture zéro-knowledge : le serveur Node.js autorisé peut déchiffrer les valeurs.
- En développement local, l'API et la SPA liées à `localhost` ne sont accessibles que depuis la machine hôte.
