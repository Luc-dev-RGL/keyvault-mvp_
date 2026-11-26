# Modèle de données (SQL / PostgreSQL)

Source pour une nouvelle base : `backend/sql/001_init.sql`, `002_collaboration.sql` et `003_scope_backfill.sql`. Le dictionnaire couvre les 17 tables métier, auxquelles s’ajoute la table technique `schema_migrations`.

Conventions SQL : tables et colonnes en `snake_case` ; identifiants UUID natifs PostgreSQL (`gen_random_uuid()`) ; horodatages `timestamptz` en UTC ; `updated_at` maintenu par des déclencheurs PostgreSQL.

## Entités et contraintes métier

| Entité | Attributs clés et contraintes |
|---|---|
| **User** | `id`, `name`, `normalized_email` (unique), `password_hash`, `status`, `created_at`, `updated_at`. Aucun mot de passe en clair. |
| **Session** | `id`, `user_id`, `token_hash` (unique), `created_at`, `expires_at`, `revoked_at`. |
| **PasswordResetToken** | `id`, `user_id`, `token_hash`, `expires_at`, `used_at`. Jeton à usage unique. |
| **Organization** | `id`, `name`, `slug` (unique), `owner_id`, `created_at`, `updated_at`. |
| **OrganizationMember** | `id`, `organization_id`, `user_id`, `role`, `status`, `joined_at`. Couple organisation/utilisateur unique. |
| **Invitation** | `id`, `organization_id`, `normalized_email`, `proposed_role`, `token_hash`, `invited_by_id`, `expires_at`, `accepted_at`, `revoked_at`, `status`. Usage unique, validité 7 jours. |
| **Project** | `id`, `organization_id`, `name`, `slug`, `description`, `created_by_id`, `archived_at`, `created_at`, `updated_at`. Slug unique par organisation. |
| **ProjectMember** | `id`, `project_id`, `user_id`, `role`, `status`. Couple projet/utilisateur unique ; adhésion organisation active requise. |
| **Environment** | `id`, `project_id`, `name`, `protection_level`, `max_access_duration`, `requires_approval`. `development`, `staging`, `production` créés automatiquement. |
| **Secret** | `id`, `environment_id`, `key`, `ciphertext`, `nonce`, `auth_tag`, `encryption_key_version`, `classification`, `created_by_id`, `updated_by_id`, `created_at`, `updated_at`. Nom unique par environnement ; aucune valeur en clair. |
| **AccessRequest** | `id`, `requester_id`, `environment_id`, `scope_type`, `permissions`, `reason`, `requested_duration`, `status`, `created_at`, `expires_at`. |
| **AccessRequestSecret** | `request_id`, `secret_id`. Sélection explicite des secrets. |
| **ApprovalDecision** | `id`, `request_id` (unique), `approver_id`, `decision`, `comment`, `granted_duration`, `decided_at`. Décision finale atomique. |
| **AccessGrant** | `id`, `user_id`, `environment_id`, `permissions`, `scope_type`, `reason`, `granted_by_id`, `source_request_id`, `starts_at`, `expires_at`, `revoked_at`, `status`, `created_at`. |
| **AccessGrantSecret** | `grant_id`, `secret_id`. Périmètre sélectionné figé à la création. |
| **ActivityLog** | `id`, `actor_id`, `organization_id`, `project_id`, `environment_id`, `action`, `target_id`, `result`, `safe_metadata`, `created_at`. Jamais de secret ou jeton. |
| **Notification** | `id`, `user_id`, `organization_id`, `type`, `related_entity_id`, `read_at`, `created_at`. Aucune donnée sensible. |

## Énumérations PostgreSQL

`user_status`, `org_role`, `org_member_status`, `invitation_status`, `project_role`, `project_member_status`, `protection_level`, `secret_classification`, `secret_permission`, `access_request_status`, `approval_decision_value`, `grant_scope_type`, `grant_status`, `activity_result`, `notification_type`.

## Contraintes transversales

- Clés étrangrences strictes et index sur organisation, projet, email normalisé et dates d’expiration.
- Transactions SQL explicites pour organisation, projet, import, partage et approbation.
- `scope_type = ENVIRONMENT` implique une liste de secrets vide ; `SELECTED_SECRETS` implique au moins un secret du même environnement.
- Permissions `READ` / `EXPORT` non vides ; l’export exige `EXPORT` et `READ` pour chaque variable.
- Expiration et révocation sont évaluées dynamiquement à chaque restitution, même si le statut en base n’a pas été actualisé.

## Application du schéma

```powershell
cd backend
npm run db:migrate
npm run db:seed   # facultatif : données fictives locales
```

Le seed exige `NODE_ENV=development`, hache un mot de passe aléatoire avec Argon2id et chiffre toutes les valeurs d’exemple avec AES-256-GCM. Il ne remet pas en attente une demande traitée et ne réactive pas un accès révoqué ou expiré. Lors d’une mise à niveau pré-002, `scope_type` reste nullable jusqu’à la migration 003 ; les demandes sans secrets explicites doivent être confirmées manuellement avant que la contrainte `NOT NULL` soit appliquée.
