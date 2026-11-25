# Spécification des endpoints API

Préfixe : `/api/v1`. Format JSON. Erreurs normalisées :

```json
{ "error": { "code": "CODE", "message": "Message générique.", "fields": { "champ": "détail" } } }
```

Conventions transverses :

- Cookie de session `httpOnly` envoyé avec `credentials: 'include'`.
- En-tête anti-CSRF `X-Requested-With: XMLHttpRequest` exigé sur toutes les mutations.
- `Cache-Control: no-store` sur les réponses d'authentification et de restitution de valeurs.
- Refus par défaut : chaque endpoint vérifie session, adhésion active, capacité, périmètre et validité temporelle.

## Endpoints livrés (Lot 1–2)

| Méthode | Chemin | Description | Auth |
|---|---|---|---|
| GET | `/health` | Sonde de disponibilité | — |
| POST | `/auth/register` | Inscription (nom, email, mot de passe + confirmation) | — |
| POST | `/auth/login` | Connexion (nouveau jeton de session) | — |
| POST | `/auth/password/forgot` | Demande de réinitialisation (réponse générique) | — |
| POST | `/auth/password/reset` | Réinitialisation via jeton à usage unique | — |
| GET | `/auth/me` | Utilisateur courant | session |
| PATCH | `/auth/profile` | Modification du nom | session |
| POST | `/auth/password/change` | Changement de mot de passe (révoque les autres sessions) | session |
| POST | `/auth/logout` | Déconnexion (révocation + effacement du cookie) | session |
| GET | `/auth/sessions` | Sessions actives | session |
| DELETE | `/auth/sessions/:id` | Révocation d'une session | session |

## Endpoints à venir (par lot)

### Lot 3 — Collaboration (F04, F05, F06)

| Méthode | Chemin | Description |
|---|---|---|
| GET / POST | `/organizations` | Liste des organisations autorisées / création |
| GET / PATCH / DELETE | `/organizations/:orgId` | Vue d'ensemble / renommage / suppression (propriétaire) |
| POST | `/organizations/:orgId/transfer-ownership` | Transfert explicite de propriété |
| GET / POST | `/organizations/:orgId/invitations` | Invitations (jeton, validité 7 jours) |
| DELETE / POST | `/invitations/:id/revoke` , `/invitations/:id/renew` | Révocation / renouvellement |
| POST | `/invitations/accept` | Acceptation par le destinataire authentifié et vérifié |
| GET / PATCH / DELETE | `/organizations/:orgId/members...` | Membres : listage, rôle, retrait (retrait = révocation des attributions) |

### Lot 4 — Projets (F07, F08)

| Méthode | Chemin | Description |
|---|---|---|
| GET / POST | `/organizations/:orgId/projects` | Liste autorisée / création transactionnelle (3 environnements) |
| GET / PATCH / DELETE | `/projects/:projectId` | Vue / modification / suppression explicite et documentée |
| POST | `/projects/:projectId/archive` | Archivage |
| GET / PATCH | `/projects/:projectId/environments/:envId` | Paramétrage (protection, durée max, approbation) |

### Lots 5 & 6 — Coffre et restitution (F09 → F12)

| Méthode | Chemin | Description |
|---|---|---|
| GET / POST | `/projects/:projectId/environments/:envId/secrets` | Métadonnées uniquement / création chiffrée |
| PATCH / DELETE | `/secrets/:secretId` | Modification / suppression (chiffrement systématique) |
| POST | `/environments/:envId/secrets/import:preview` | Prévisualisation (noms, conflits, compteurs) |
| POST | `/environments/:envId/secrets/import` | Import transactionnel (annulation intégrale en cas d'erreur) |
| GET | `/secrets/:secretId/value` | Révélation temporisée — `Cache-Control: no-store` |
| POST | `/environments/:envId/export` | Export `.env` limité au périmètre autorisé (`secret.export`) |

### Lot 7 — Gouvernance (F13 → F16)

| Méthode | Chemin | Description |
|---|---|---|
| POST | `/environments/:envId/grants` | Partage direct (gestionnaire habilité, durée bornée) |
| GET / POST | `/environments/:envId/access-requests` | Demandes (périmètre explicite, justification, durée) |
| POST | `/access-requests/:id/cancel` | Annulation tant que `pending` |
| POST | `/access-requests/:id/decide` | Approbation/refus atomique — pas d'auto-approbation |
| GET | `/me/grants` | Mes accès actifs (temps restant) |
| POST | `/grants/:id/revoke` | Révocation immédiate |

### Lot 8 — Finalisation (F17, F18)

| Méthode | Chemin | Description |
|---|---|---|
| GET | `/projects/:projectId/activity` | Journal filtrable (projet, type d'événement) |
| GET / PATCH | `/me/notifications` | Centre interne / marquage comme lu |
