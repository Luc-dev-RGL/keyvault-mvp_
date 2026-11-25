# Modèle de données (Prisma / PostgreSQL)

Source : `backend/prisma/schema.prisma` — dictionnaire des 17 entités du MVP.

## Entités et contraintes métier

| Entité | Attributs clés et contraintes |
|---|---|
| **User** | `id`, `name`, `normalizedEmail` (unique), `passwordHash`, `status`, `createdAt`, `updatedAt`. Porte l'identité ; aucun mot de passe en clair. |
| **Session** | `id`, `userId`, `tokenHash` (unique), `createdAt`, `expiresAt`, `revokedAt`. Session liée à un utilisateur, révocable côté serveur. |
| **PasswordResetToken** | `id`, `userId`, `tokenHash`, `expiresAt`, `usedAt`. Jeton à usage unique ; aucun mot de passe dans le lien. |
| **Organization** | `id`, `name`, `slug` (unique), `ownerId`, `createdAt`, `updatedAt`. Le propriétaire doit être membre actif ; transfert obligatoire avant départ. |
| **OrganizationMember** | `id`, `organizationId`, `userId`, `role`, `status`, `joinedAt`. Couple organisation/utilisateur unique. |
| **Invitation** | `id`, `organizationId`, `normalizedEmail`, `proposedRole`, `tokenHash`, `invitedById`, `expiresAt`, `acceptedAt`, `revokedAt`, `status`. Ne confère aucun accès aux secrets à elle seule ; usage unique, validité 7 jours. |
| **Project** | `id`, `organizationId`, `name`, `slug`, `description`, `createdById`, `archivedAt`, `createdAt`, `updatedAt`. Slug unique dans l'organisation. |
| **ProjectMember** | `id`, `projectId`, `userId`, `role`, `status`. Couple projet/utilisateur unique ; adhésion active à l'organisation requise. |
| **Environment** | `id`, `projectId`, `name`, `protectionLevel`, `maxAccessDuration`, `requiresApproval`. Nom unique par projet ; `development`, `staging` et `production` créés automatiquement. |
| **Secret** | `id`, `environmentId`, `key`, `ciphertext`, `nonce`, `authTag`, `encryptionKeyVersion`, `classification`, `createdById`, `updatedById`, `createdAt`, `updatedAt`. Nom unique par environnement ; aucune valeur en clair. |
| **AccessRequest** | `id`, `requesterId`, `environmentId`, `permissions`, `reason`, `requestedDuration`, `status`, `createdAt`, `expiresAt`. Statuts : `pending`, `approved`, `rejected`, `cancelled`, `expired`. |
| **AccessRequestSecret** | `requestId`, `secretId`. Sélection explicite de secrets ; couple unique. Le périmètre complet doit être indiqué explicitement, jamais déduit d'une liste vide. |
| **ApprovalDecision** | `id`, `requestId` (unique — décision finale atomique), `approverId`, `decision`, `comment`, `grantedDuration`, `decidedAt`. Le décideur doit être habilité au moment du traitement. |
| **AccessGrant** | `id`, `userId`, `environmentId`, `permissions`, `scopeType`, `grantedById`, `sourceRequestId` (facultatif), `startsAt`, `expiresAt`, `revokedAt`, `status`. Le droit effectif dépend toujours des dates et adhésions actuelles. |
| **AccessGrantSecret** | `grantId`, `secretId`. Périmètre sélectionné à la création ; aucune ouverture implicite à de nouveaux secrets. |
| **ActivityLog** | `id`, `actorId`, `organizationId`, `projectId` (facultatif), `environmentId` (facultatif), `action`, `targetId`, `result`, `safeMetadata`, `createdAt`. Jamais de valeur de secret ni de jeton. |
| **Notification** | `id`, `userId`, `organizationId`, `type`, `relatedEntityId`, `readAt`, `createdAt`. Invitations, demandes et décisions ; aucune valeur sensible. |

## Énumérations

- `UserStatus` : ACTIVE, SUSPENDED
- `OrgRole` : OWNER, ADMIN, MEMBER
- `InvitationStatus` : PENDING, ACCEPTED, REVOKED, EXPIRED
- `ProjectRole` : MANAGER, DEVELOPER, READER, OBSERVER
- `ProtectionLevel` : STANDARD, PROTECTED
- `SecretClassification` : CONFIDENTIAL (défaut), INTERNAL
- `SecretPermission` : READ, EXPORT
- `AccessRequestStatus` : PENDING, APPROVED, REJECTED, CANCELLED, EXPIRED
- `GrantScopeType` : ENVIRONMENT, SELECTED_SECRETS
- `GrantStatus` : ACTIVE, EXPIRED, REVOKED
- `ActivityResult` : SUCCESS, DENIED, FAILURE
- `NotificationType` : INVITATION_SENT, INVITATION_ACCEPTED, ACCESS_REQUEST_SUBMITTED, ACCESS_REQUEST_DECIDED, ACCESS_GRANTED, ACCESS_REVOKED, ACCESS_EXPIRED

## Contraintes transversales

- Clés étrangères strictes ; index sur organisation, projet, email normalisé et dates d'expiration.
- Périmètres cohérents ; transactions Prisma obligatoires pour la création d'organisation, la création de projet et l'approbation d'accès.
- Stockage de tous les horodatages en **UTC**.
- Aucune suppression en cascade non étudiée sur les traces d'activité (`ActivityLog` en `SetNull` pour les références facultatives uniquement).

## Migration initiale (PowerShell)

```powershell
cd backend
npm run prisma:generate
npm run prisma:migrate -- --name init
```
