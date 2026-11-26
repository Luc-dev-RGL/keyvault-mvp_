# Sécurité technique

## Chiffrement authentifié

- **AES-256-GCM** via `node:crypto` (`backend/src/lib/crypto.ts`) : clé de 32 octets, nonce unique de 96 bits par chiffrement, tag d'authentification de 128 bits, format de stockage **versionné** (`encryptionKeyVersion`).
- Validation des paramètres et rejet immédiat de toute donnée altérée (ciphertext, nonce ou authTag modifiés ⇒ erreur).
- La clé maître (`ENCRYPTION_MASTER_KEY`) est fournie séparément via les variables d'environnement du serveur Node.js ; jamais stockée en base avec les données, jamais exposée au frontend (`VITE_*`).
- Module cryptographique et accès aux données (driver `pg`) strictement confinés au backend Node.js.

## Sessions et contrôle d'accès

- Jetons **opaques** aléatoires (256 bits) ; seule l'empreinte **SHA-256** est stockée en base — jamais le jeton brut.
- Cookie `httpOnly`, `SameSite=Lax`, `Secure` en HTTPS (exception documentée pour `localhost` HTTP).
- Renouvellement du jeton à chaque connexion ; déconnexion = révocation en base + effacement du cookie.
- Évaluation dynamique de `expiresAt` / `revokedAt` à chaque requête : une session révoquée ou expirée est rejetée même si l'onglet reste ouvert.
- Mots de passe hachés **Argon2id** (m=19456, t=2, p=1) ; changement de mot de passe = révocation des autres sessions ; réinitialisation = révocation de toutes les sessions.

## Protection réseau et anti-abus

- **CORS** restrictif : liste blanche d'origines, `credentials: true`, méthodes limitées.
- Contrôle de l'en-tête **`Origin`** + en-tête anti-CSRF **`X-Requested-With`** exigé sur toutes les mutations (le cookie est en plus `SameSite=Lax`).
- **Rate limiting** (in-memory) : connexion 10/15 min, inscription 20/h, récupération de compte 5/h ; limitation dédiée sur la restitution des valeurs — messages génériques.
- Validation stricte des identifiants ; messages d'erreur génériques à la connexion (égalisation du temps de réponse pour empêcher l'énumération d'emails).

## Hygiène des données

- Aucun secret dans les URL applicatives, journaux, notifications, rapports d'erreur ou jeux de données d'exemple.
- `Cache-Control: no-store` sur les réponses sensibles (authentification, révélation de valeurs et export `.env`).
- Révélation limitée à 30 appels/minute/utilisateur ; export plafonné à 100 secrets par appel et 100 valeurs/minute/utilisateur.
- Invitations limitées aux rôles `MEMBER` et `ADMIN`, rôle revérifié à l’acceptation ; une adhésion active n’est jamais modifiée et une réintégration applique le rôle proposé, sans récupérer un ancien privilège.
- Interdiction de stocker des valeurs de secrets dans `localStorage` / `sessionStorage` (seule la préférence de thème y est conservée).
- L'API de listage renvoie uniquement les métadonnées, jamais les valeurs déchiffrées ni le `ciphertext`.

## Gestion de configuration

- `.env` et ses variantes ignorés dans Git ; fichiers `.env.example` sans données réelles (API et React).
- `package-lock.json` commité — dépendances verrouillées (driver `pg` explicitement verrouillé).

## Limites explicites (à communiquer aux utilisateurs)

- L'expiration ou la révocation bloque toute nouvelle récupération via l'API, mais **ne supprime pas** un fichier `.env` déjà téléchargé, une valeur copiée dans le presse-papiers ou une capture d'écran.
- La modification ou suppression d'un secret dans KeyVault **ne révoque pas** la clé chez son fournisseur tiers : en cas de fuite, régénérer et révoquer à la source.
- Les valeurs sont déchiffrables par le serveur Node.js autorisé : le MVP **n'est pas** zéro-knowledge.
- Une restitution est tracée par le serveur, mais l'usage ultérieur de la valeur collée reste hors de portée.

## Sauvegarde et reprise (PowerShell)

```powershell
# Sauvegarde
.\scripts\backup-db.ps1 -Database keyvault -BackupFile .\backups\keyvault-YYYYMMDD-HHmm.dump
# Restauration
.\scripts\restore-db.ps1 -Database keyvault -BackupFile .\backups\keyvault-YYYYMMDD-HHmm.dump
```

- Sauvegarder la **clé de chiffrement maître séparément** de la base (gestionnaire de mots de passe ou coffre physique) : sa perte rend les données **irrécupérables**.
- Tester la restauration régulièrement (base + clé sur un poste de test).

## Checklist pré-production

1. `NODE_ENV=production` et `COOKIE_SECURE=true` (HTTPS obligatoire).
2. `CORS_ORIGINS` limitée aux origines réelles du frontend.
3. Clé maître générée hors du poste de développement et sauvegardée séparément.
4. Compte PostgreSQL applicatif à privilèges limités ; migrations exécutées avec le contexte prévu.
5. Vérifier l'absence de `.env` dans l'historique Git avant publication du dépôt.
6. Exécuter `npm run typecheck`, `npm test` et le build frontend ; vérifier les parcours navigateur avec PostgreSQL local.
