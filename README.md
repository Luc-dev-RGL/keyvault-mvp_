# KeyVault — MVP collaboratif

Centraliser les variables de projet et contrôler précisément **qui** peut les récupérer, dans **quel environnement** et **pendant combien de temps**, via une API Node.js sécurisée et une interface React.js réactive.

## Stack

- **Backend** : Node.js, Express, TypeScript strict, Zod.
- **Frontend** : React.js, Vite, TypeScript strict, React Router, Tailwind CSS.
- **Base de données** : PostgreSQL installé localement, accès via le driver officiel `pg` et SQL brut.
- **Aucun Prisma, ORM, Docker ou PostgreSQL cloud.**
- **Identité** : Argon2id, sessions opaques en cookie `httpOnly`.
- **Chiffrement** : AES-256-GCM via `node:crypto`, strictement côté serveur.

## Prérequis (Windows / PowerShell)

1. Node.js LTS ≥ 20.19 ou ≥ 22.12 (`node -v`), compatible avec Vite 8.
2. PostgreSQL ≥ 14 installé nativement (`psql --version`).
3. Git.

## Installation locale

```powershell
# 1. Dépendances
cd backend
npm install
cd ../frontend
npm install
cd ..

# 2. Créer la base et le compte applicatif PostgreSQL
.\scripts\init-postgres.ps1 -DbName keyvault -AppUser keyvault_app -AppPassword "MotDePasseFort123!"

# 3. Configurer le backend
Copy-Item backend\.env.example backend\.env
notepad backend\.env
```

Dans `backend/.env`, renseigner :

```dotenv
NODE_ENV=development
DATABASE_URL=postgresql://keyvault_app:MotDePasseFort123!@localhost:5432/keyvault
ENCRYPTION_MASTER_KEY=UNE_CLE_BASE64_DE_32_OCTETS
CORS_ORIGINS=http://localhost:5173
COOKIE_SECURE=false
```

`NODE_ENV` est obligatoire (`development`, `test` ou `production`). Le jeton de réinitialisation n’est renvoyé par l’API qu’en développement explicite.

Générer la clé de chiffrement :

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Cette clé doit être sauvegardée séparément de la base. Sa perte rend les valeurs chiffrées irrécupérables.

Sur une base créée avant la migration 002, `002_collaboration.sql` ajoute d’abord `scope_type` sans le rendre obligatoire. `003_scope_backfill.sql` classe automatiquement en `SELECTED_SECRETS` les demandes liées à des secrets explicites. Pour les demandes historiques sans lien, elle interrompt la migration : après vérification, classifier explicitement leur périmètre avec `UPDATE access_requests SET scope_type = 'ENVIRONMENT' WHERE scope_type IS NULL`, puis relancer `npm run db:migrate`. Si l’ancienne migration 002 avait déjà rempli toutes les demandes avec `ENVIRONMENT`, le runner demande une confirmation supplémentaire via `CONFIRM_LEGACY_ACCESS_SCOPE=true` après revue des lignes concernées.

```powershell
# 4. Migrations SQL versionnées (driver pg, aucun ORM)
cd backend
npm run db:migrate

# 5. Facultatif : jeu de démonstration local (NODE_ENV=development requis)
npm run db:seed
# Le mot de passe temporaire commun aux quatre comptes est affiché dans le terminal.

# 6. Démarrer les deux serveurs dans deux terminaux
npm run dev
# Second terminal :
cd frontend
npm run dev
```

Ouvrir http://localhost:5173.

### Comptes de démonstration

Après `npm run db:seed` :

- `owner@keyvault.local`
- `admin@keyvault.local`
- `developer@keyvault.local`
- `reader@keyvault.local`

Le seed refuse tout environnement autre que `development` et génère à chaque exécution un mot de passe aléatoire, affiché uniquement dans le terminal. Les valeurs injectées sont fictives et chiffrées avec la clé backend. Une nouvelle exécution change le mot de passe des quatre comptes ; elle ne réactive ni une demande approuvée/refusée ni un accès révoqué ou expiré.

## Fonctionnalités

- Inscription, connexion, profil, sessions et réinitialisation du mot de passe.
- Organisations, invitations, membres, rôles et transfert de propriété.
- Projets, affectations et environnements `development`, `staging`, `production`.
- Coffre chiffré : ajout, modification, suppression, import `.env` avec aperçu des conflits.
- Révélation explicite, remasquage après 15 secondes, copie et export `.env` contrôlés.
- Partage direct, demandes, approbation/refus, expiration dynamique et révocation.
- Journal d’activité simple et notifications internes.

L’interface reprend le prototype blanc/bleu Fluent, sans afficher comme opérationnelles les fonctions hors MVP (CLI, GitHub Sentinel, KMS/HSM, MFA, rotation automatique ou audit avancé).

## Vérifications

```powershell
cd backend
npm run typecheck
npm test

cd ../frontend
npm run typecheck
npm run build
```

## Sauvegarde et restauration

```powershell
.\scripts\backup-db.ps1 -Database keyvault -AppUser keyvault_app -BackupFile .\backups\keyvault.dump
.\scripts\restore-db.ps1 -Database keyvault -AppUser keyvault_app -BackupFile .\backups\keyvault.dump
```

Sauvegarder la clé de chiffrement maître séparément de la base.

## Limites connues

- Révocation ou expiration bloque les nouvelles récupérations API, mais pas une valeur déjà copiée ou un fichier déjà téléchargé.
- Modifier un secret dans KeyVault ne révoque pas la clé chez son fournisseur tiers.
- Le serveur autorisé peut déchiffrer les valeurs : le MVP n’est pas zéro-knowledge.
- En local, l’API et la SPA sont accessibles depuis la machine hôte ; le multi-postes exige HTTPS et une configuration réseau dédiée.

Documentation détaillée : `docs/`.
