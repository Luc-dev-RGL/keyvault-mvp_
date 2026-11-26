# Spécification des endpoints API

Préfixe : `/api/v1`. Format JSON. Erreurs normalisées :

```json
{ "error": { "code": "CODE", "message": "Message générique.", "fields": { "champ": "détail" } } }
```

Conventions : cookie `httpOnly` avec `credentials: 'include'`, en-tête `X-Requested-With: XMLHttpRequest` sur les mutations, `Cache-Control: no-store` sur les réponses sensibles, validation Zod et autorisation serveur systématiques.

## Identité

| Méthode | Chemin | Description |
|---|---|---|
| POST | `/auth/register` | Inscription |
| POST | `/auth/login` | Connexion et nouvelle session |
| POST | `/auth/password/forgot` | Demande de réinitialisation |
| POST | `/auth/password/reset` | Réinitialisation à usage unique |
| GET | `/auth/me` | Utilisateur courant |
| PATCH | `/auth/profile` | Modification du nom |
| POST | `/auth/password/change` | Changement de mot de passe |
| POST | `/auth/logout` | Révocation de session |
| GET / DELETE | `/auth/sessions`, `/auth/sessions/:id` | Sessions actives |

## Organisations et membres

| Méthode | Chemin | Description |
|---|---|---|
| GET / POST | `/organizations` | Liste / création |
| GET / PATCH / DELETE | `/organizations/:orgId` | Vue d’ensemble / renommage et suppression (propriétaire) |
| POST | `/organizations/:orgId/transfer-ownership` | Transfert de propriété |
| GET / POST | `/organizations/:orgId/invitations` | Invitations avec `proposedRole` limité à `MEMBER` ou `ADMIN` |
| DELETE | `/organizations/:orgId/invitations/:id` | Révocation |
| POST | `/organizations/:orgId/invitations/:id/renew` | Renouvellement |
| POST | `/invitations/accept` | Acceptation par le destinataire connecté |
| GET / PATCH / DELETE | `/organizations/:orgId/members/:memberId` | Membre, rôle, retrait |

## Projets et environnements

| Méthode | Chemin | Description |
|---|---|---|
| GET | `/projects`, `/organizations/:orgId/projects` | Projets autorisés |
| POST | `/organizations/:orgId/projects` | Création + 3 environnements |
| GET / PATCH / DELETE | `/projects/:projectId` | Projet |
| POST | `/projects/:projectId/archive` | Archivage |
| GET / POST | `/projects/:projectId/members` | Affectations |
| PATCH / DELETE | `/projects/:projectId/members/:memberId` | Rôle / retrait |
| GET / PATCH | `/projects/:projectId/environments/:envId` | Politiques d’environnement |

## Coffre et restitution

| Méthode | Chemin | Description |
|---|---|---|
| GET / POST | `/projects/:projectId/environments/:envId/secrets` | Métadonnées / création chiffrée |
| PATCH / DELETE | `/secrets/:secretId` | Modification / suppression |
| POST | `/environments/:envId/secrets/import:preview` | Aperçu des noms et conflits |
| POST | `/environments/:envId/secrets/import` | Import transactionnel |
| GET | `/secrets/:secretId/value` | Révélation explicite, `no-store` |
| POST | `/environments/:envId/export` | Export `.env` limité au périmètre, 100 secrets maximum, `no-store` |

## Accès temporaires

| Méthode | Chemin | Description |
|---|---|---|
| GET | `/me/grants` | Mes accès |
| GET | `/projects/:projectId/grants` | Accès du projet |
| POST | `/environments/:envId/grants` | Partage direct |
| POST | `/grants/:id/revoke` | Révocation immédiate |
| POST | `/grants/:id/extend` | Prolongation bornée |
| GET | `/environments/:envId/access-requests`, `/projects/:projectId/access-requests` | Demandes |
| POST | `/environments/:envId/access-requests` | Nouvelle demande |
| POST | `/access-requests/:id/cancel` | Annulation par le demandeur |
| POST | `/access-requests/:id/decide` | Approbation/refus atomique |

## Activité et notifications

| Méthode | Chemin | Description |
|---|---|---|
| GET | `/projects/:projectId/activity` | Journal filtrable |
| GET | `/me/notifications` | Notifications et compteur non lu |
| POST | `/me/notifications/:id/read` | Marquage comme lu |
| POST | `/me/notifications/read-all` | Tout marquer comme lu |

Les valeurs déchiffrées ne sont jamais renvoyées par les endpoints de liste, d’activité ou de notification.
