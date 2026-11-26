# Utilisateurs et modèle de permissions

## Rôles d'organisation (gouvernance globale)

| Rôle | Responsabilités |
|---|---|
| **Propriétaire** | Renommer ou supprimer l'organisation, transférer la propriété, gérer les administrateurs, définir les politiques globales. |
| **Administrateur** | Inviter et retirer les membres non propriétaires, créer des projets et gérer leurs affectations dans son périmètre. |
| **Membre** | Consulter les projets auxquels il est affecté ; aucune administration globale. |

## Rôles de projet (capacités opérationnelles)

| Rôle | Responsabilités |
|---|---|
| **Gestionnaire** | Gérer le projet, le coffre, les affectations et approuver les demandes d'accès dans son périmètre. |
| **Développeur** | Voir les métadonnées autorisées et demander la lecture, la copie ou l'export de valeurs. |
| **Lecteur** | Voir les noms autorisés ; toute lecture de valeur exige une demande et une attribution explicites. |
| **Observateur** | Consulter l'activité autorisée du projet sans jamais lire les valeurs des secrets. |
| **Invité temporaire** | Membre authentifié soumis aux mêmes contrôles, avec une attribution limitée dans le temps ; aucun accès anonyme. |

## Permissions atomiques

`project.manage` · `members.manage` · `secret.metadata.read` · `secret.read` · `secret.write` · `secret.export` · `access.request` · `access.grant` · `activity.read`

### Matrice (périmètre projet)

| Permission | Gestionnaire | Développeur | Lecteur | Observateur |
|---|---|---|---|---|
| `project.manage` | Oui | — | — | — |
| `members.manage` | Oui | — | — | — |
| `secret.metadata.read` | Oui | Oui | Oui | — |
| `secret.read` | Oui (pour gestion) | via attribution | via attribution | — |
| `secret.write` | Oui | — | — | — |
| `secret.export` | Oui | via attribution | via attribution | — |
| `access.request` | — | Oui | Oui | — |
| `access.grant` | Oui | — | — | — |
| `activity.read` | Oui | Oui | Oui | Oui |

> Une adhésion à une organisation ne donne **pas** automatiquement accès aux valeurs de tous ses projets. Les rôles statiques seuls ne suffisent pas à exposer les valeurs : le backend combine **adhésion active + capacité + périmètre de secrets + validité temporelle** (AccessGrant).

## Règles d'application

- **Refus par défaut** ; contrôle serveur sur chaque endpoint Node.js.
- Interdiction de déléguer des droits non possédés ou au-delà de leur durée.
- Aucun partage par simple possession d'un lien.
- Aucune auto-approbation sur l'environnement de production.
- Les administrateurs globaux ne reçoivent pas implicitement l'accès aux valeurs des secrets.
- Copier une valeur exige `secret.read` ; exporter un fichier `.env` exige `secret.export` ainsi que le droit de lecture sur chaque variable incluse.
- Le retrait d'un membre bloque immédiatement les nouvelles lectures et révoque les attributions existantes.
- Interdiction de retirer le dernier propriétaire et d'élever ses propres privilèges.
