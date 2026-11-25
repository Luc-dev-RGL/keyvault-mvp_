-- ═══════════════════════════════════════════════════════════════════════
-- KeyVault — Schéma PostgreSQL complet (SQL brut, aucun ORM)
--
-- Source de vérité unique : ce fichier (remplace l'ancien schema Prisma).
-- Dictionnaire des entités : docs/DATA-MODEL.md
--
-- Application (depuis la racine du dépôt) :
--   psql -U keyvault_app -d keyvault -v ON_ERROR_STOP=1 -f backend/sql/001_init.sql
--   (appliqué automatiquement par scripts/init-postgres.ps1)
--
-- Conventions :
--   - tables et colonnes en snake_case (ex. normalizedEmail → normalized_email) ;
--   - identifiants : UUID natifs générés par PostgreSQL (gen_random_uuid()) ;
--   - horodatages : timestamptz, toujours en UTC ;
--   - énumérations : types PostgreSQL natifs ;
--   - updated_at : maintenu par le trigger set_updated_at (voir fin de fichier).
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

-- ─────────────────────────── Énumérations ──────────────────────────────

CREATE TYPE user_status             AS ENUM ('ACTIVE', 'SUSPENDED');
CREATE TYPE org_role                AS ENUM ('OWNER', 'ADMIN', 'MEMBER');
CREATE TYPE org_member_status       AS ENUM ('ACTIVE', 'REMOVED');
CREATE TYPE invitation_status       AS ENUM ('PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED');
CREATE TYPE project_role            AS ENUM ('MANAGER', 'DEVELOPER', 'READER', 'OBSERVER');
CREATE TYPE project_member_status   AS ENUM ('ACTIVE', 'REMOVED');
CREATE TYPE protection_level        AS ENUM ('STANDARD', 'PROTECTED');
CREATE TYPE secret_classification   AS ENUM ('CONFIDENTIAL', 'INTERNAL');
CREATE TYPE secret_permission       AS ENUM ('READ', 'EXPORT');
CREATE TYPE access_request_status   AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'EXPIRED');
CREATE TYPE approval_decision_value AS ENUM ('APPROVED', 'REJECTED');
CREATE TYPE grant_scope_type        AS ENUM ('ENVIRONMENT', 'SELECTED_SECRETS');
CREATE TYPE grant_status            AS ENUM ('ACTIVE', 'EXPIRED', 'REVOKED');
CREATE TYPE activity_result         AS ENUM ('SUCCESS', 'DENIED', 'FAILURE');
CREATE TYPE notification_type       AS ENUM (
  'INVITATION_SENT',
  'INVITATION_ACCEPTED',
  'ACCESS_REQUEST_SUBMITTED',
  'ACCESS_REQUEST_DECIDED',
  'ACCESS_GRANTED',
  'ACCESS_REVOKED',
  'ACCESS_EXPIRED'
);

-- ─────────────────────────── Identité ──────────────────────────────────

-- Porte l'identité — aucun mot de passe en clair.
CREATE TABLE users (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name             TEXT        NOT NULL,
  -- Email normalisé (trim + minuscules) côté application — unique.
  normalized_email TEXT        NOT NULL UNIQUE,
  password_hash    TEXT        NOT NULL, -- Argon2id
  status           user_status NOT NULL DEFAULT 'ACTIVE',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Session liée à un utilisateur, révocable côté serveur.
-- Seule l'empreinte SHA-256 du jeton est stockée — jamais le jeton brut.
CREATE TABLE sessions (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT        NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ
);

CREATE INDEX sessions_user_id_idx    ON sessions (user_id);
CREATE INDEX sessions_expires_at_idx ON sessions (expires_at);

-- Jeton de réinitialisation à usage unique — aucun mot de passe dans le lien.
CREATE TABLE password_reset_tokens (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT        NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at    TIMESTAMPTZ
);

CREATE INDEX password_reset_tokens_user_id_idx    ON password_reset_tokens (user_id);
CREATE INDEX password_reset_tokens_expires_at_idx ON password_reset_tokens (expires_at);

-- ─────────────────────────── Collaboration ─────────────────────────────

-- Le propriétaire doit être membre actif ; transfert obligatoire avant départ.
CREATE TABLE organizations (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name       TEXT        NOT NULL,
  slug       TEXT        NOT NULL UNIQUE,
  owner_id   UUID        NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX organizations_owner_id_idx ON organizations (owner_id);

-- Couple organisation/utilisateur unique.
CREATE TABLE organization_members (
  id              UUID              PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID              NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id         UUID              NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role            org_role          NOT NULL,
  status          org_member_status NOT NULL DEFAULT 'ACTIVE',
  joined_at       TIMESTAMPTZ       NOT NULL DEFAULT now(),
  UNIQUE (organization_id, user_id)
);

CREATE INDEX organization_members_user_id_idx ON organization_members (user_id);

-- Ne confère aucun accès aux secrets à elle seule ; usage unique, validité 7 jours.
CREATE TABLE invitations (
  id               UUID              PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  UUID              NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  normalized_email TEXT              NOT NULL,
  proposed_role    org_role          NOT NULL,
  token_hash       TEXT              NOT NULL UNIQUE,
  invited_by_id    UUID              NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  expires_at       TIMESTAMPTZ       NOT NULL,
  accepted_at      TIMESTAMPTZ,
  revoked_at       TIMESTAMPTZ,
  status           invitation_status NOT NULL DEFAULT 'PENDING',
  created_at       TIMESTAMPTZ       NOT NULL DEFAULT now()
);

CREATE INDEX invitations_organization_id_idx  ON invitations (organization_id);
CREATE INDEX invitations_normalized_email_idx ON invitations (normalized_email);
CREATE INDEX invitations_expires_at_idx       ON invitations (expires_at);

-- ─────────────────────────── Projets ───────────────────────────────────

-- Slug unique au sein de l'organisation ; création transactionnelle avec les 3 environnements.
CREATE TABLE projects (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID        NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name            TEXT        NOT NULL,
  slug            TEXT        NOT NULL,
  description     TEXT,
  created_by_id   UUID        NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  archived_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, slug)
);

CREATE INDEX projects_organization_id_idx ON projects (organization_id);

-- Couple projet/utilisateur unique ; adhésion active à l'organisation requise.
CREATE TABLE project_members (
  id         UUID                  PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID                  NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id    UUID                  NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role       project_role          NOT NULL,
  status     project_member_status NOT NULL DEFAULT 'ACTIVE',
  UNIQUE (project_id, user_id)
);

CREATE INDEX project_members_user_id_idx ON project_members (user_id);

-- Nom unique par projet ; development, staging et production créés automatiquement.
CREATE TABLE environments (
  id                  UUID             PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id          UUID             NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name                TEXT             NOT NULL,
  protection_level    protection_level NOT NULL DEFAULT 'STANDARD',
  -- Plafond de durée d'accès en heures.
  max_access_duration INTEGER          NOT NULL DEFAULT 24,
  requires_approval   BOOLEAN          NOT NULL DEFAULT false,
  UNIQUE (project_id, name)
);

-- Valeur chiffrée AES-256-GCM — aucune valeur en clair en base.
-- Une variable portant le même nom dans deux environnements = deux entrées distinctes.
CREATE TABLE secrets (
  id                     UUID                  PRIMARY KEY DEFAULT gen_random_uuid(),
  environment_id         UUID                  NOT NULL REFERENCES environments(id) ON DELETE CASCADE,
  key                    TEXT                  NOT NULL,
  ciphertext             TEXT                  NOT NULL,
  nonce                  TEXT                  NOT NULL,
  auth_tag               TEXT                  NOT NULL,
  encryption_key_version INTEGER               NOT NULL,
  classification         secret_classification NOT NULL DEFAULT 'CONFIDENTIAL',
  created_by_id          UUID                  NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  updated_by_id          UUID                  REFERENCES users(id) ON DELETE SET NULL,
  created_at             TIMESTAMPTZ           NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ           NOT NULL DEFAULT now(),
  UNIQUE (environment_id, key)
);

CREATE INDEX secrets_environment_id_idx ON secrets (environment_id);

-- ─────────────────────────── Accès temporaires ─────────────────────────

-- Statuts : PENDING, APPROVED, REJECTED, CANCELLED, EXPIRED — évalués dynamiquement côté serveur.
CREATE TABLE access_requests (
  id                 UUID                  PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id       UUID                  NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  environment_id     UUID                  NOT NULL REFERENCES environments(id) ON DELETE CASCADE,
  -- Périmètre demandé : permissions atomiques READ / EXPORT.
  permissions        secret_permission[]   NOT NULL,
  reason             TEXT                  NOT NULL,
  -- Durée demandée en heures.
  requested_duration INTEGER               NOT NULL,
  status             access_request_status NOT NULL DEFAULT 'PENDING',
  created_at         TIMESTAMPTZ           NOT NULL DEFAULT now(),
  expires_at         TIMESTAMPTZ           NOT NULL
);

CREATE INDEX access_requests_requester_id_idx   ON access_requests (requester_id);
CREATE INDEX access_requests_environment_id_idx ON access_requests (environment_id);
CREATE INDEX access_requests_status_idx         ON access_requests (status);
CREATE INDEX access_requests_expires_at_idx     ON access_requests (expires_at);

-- Sélection explicite de secrets — couple unique.
-- Le périmètre complet doit être indiqué explicitement, jamais déduit d'une liste vide.
CREATE TABLE access_request_secrets (
  request_id UUID NOT NULL REFERENCES access_requests(id) ON DELETE CASCADE,
  secret_id  UUID NOT NULL REFERENCES secrets(id)         ON DELETE CASCADE,
  PRIMARY KEY (request_id, secret_id)
);

CREATE INDEX access_request_secrets_secret_id_idx ON access_request_secrets (secret_id);

-- Décision finale atomique (une seule par demande) ; le décideur doit être habilité au moment du traitement.
CREATE TABLE approval_decisions (
  id               UUID                    PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id       UUID                    NOT NULL UNIQUE REFERENCES access_requests(id) ON DELETE CASCADE,
  approver_id      UUID                    NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  decision         approval_decision_value NOT NULL,
  comment          TEXT,
  -- Durée finalement accordée en heures — peut réduire la demande, jamais l'étendre.
  granted_duration INTEGER,
  decided_at       TIMESTAMPTZ             NOT NULL DEFAULT now()
);

CREATE INDEX approval_decisions_approver_id_idx ON approval_decisions (approver_id);

-- Le droit effectif dépend toujours des dates (starts_at / expires_at / revoked_at) et adhésions actuelles.
CREATE TABLE access_grants (
  id                UUID                PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID                NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  environment_id    UUID                NOT NULL REFERENCES environments(id) ON DELETE CASCADE,
  permissions       secret_permission[] NOT NULL,
  scope_type        grant_scope_type    NOT NULL,
  granted_by_id     UUID                NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  source_request_id UUID                REFERENCES access_requests(id) ON DELETE SET NULL,
  starts_at         TIMESTAMPTZ         NOT NULL DEFAULT now(),
  expires_at        TIMESTAMPTZ         NOT NULL,
  revoked_at        TIMESTAMPTZ,
  status            grant_status        NOT NULL DEFAULT 'ACTIVE',
  created_at        TIMESTAMPTZ         NOT NULL DEFAULT now()
);

CREATE INDEX access_grants_user_id_idx        ON access_grants (user_id);
CREATE INDEX access_grants_environment_id_idx ON access_grants (environment_id);
CREATE INDEX access_grants_expires_at_idx     ON access_grants (expires_at);
CREATE INDEX access_grants_status_idx         ON access_grants (status);

-- Périmètre sélectionné à la création — aucune ouverture implicite à de nouveaux secrets.
CREATE TABLE access_grant_secrets (
  grant_id  UUID NOT NULL REFERENCES access_grants(id) ON DELETE CASCADE,
  secret_id UUID NOT NULL REFERENCES secrets(id)       ON DELETE CASCADE,
  PRIMARY KEY (grant_id, secret_id)
);

CREATE INDEX access_grant_secrets_secret_id_idx ON access_grant_secrets (secret_id);

-- ─────────────────────────── Traçabilité ───────────────────────────────

-- Journal d'activité simple — jamais de valeur de secret ni de jeton.
CREATE TABLE activity_logs (
  id              UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id        UUID            NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  organization_id UUID            NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  project_id      UUID            REFERENCES projects(id) ON DELETE SET NULL,
  environment_id  UUID            REFERENCES environments(id) ON DELETE SET NULL,
  -- Code d'action (ex. organization.created, secret.revealed, access.revoked).
  action          TEXT            NOT NULL,
  target_id       TEXT,
  result          activity_result NOT NULL,
  -- Métadonnées sûres uniquement.
  safe_metadata   JSONB,
  created_at      TIMESTAMPTZ     NOT NULL DEFAULT now()
);

CREATE INDEX activity_logs_organization_id_idx ON activity_logs (organization_id);
CREATE INDEX activity_logs_project_id_idx      ON activity_logs (project_id);
CREATE INDEX activity_logs_action_idx          ON activity_logs (action);
CREATE INDEX activity_logs_created_at_idx      ON activity_logs (created_at);

-- Boîte interne — invitations, demandes et décisions ; aucune valeur sensible.
CREATE TABLE notifications (
  id                UUID              PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID              NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  organization_id   UUID              NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  type              notification_type NOT NULL,
  related_entity_id TEXT,
  read_at           TIMESTAMPTZ,
  created_at        TIMESTAMPTZ       NOT NULL DEFAULT now()
);

CREATE INDEX notifications_user_id_idx ON notifications (user_id);
CREATE INDEX notifications_read_at_idx ON notifications (read_at);

-- ───────────────────── updated_at automatique (trigger) ────────────────
-- Remplace le @updatedAt historique : c'est désormais PostgreSQL qui
-- maintient la colonne à chaque UPDATE.

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER users_set_updated_at         BEFORE UPDATE ON users         FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER organizations_set_updated_at BEFORE UPDATE ON organizations FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER projects_set_updated_at      BEFORE UPDATE ON projects      FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER secrets_set_updated_at       BEFORE UPDATE ON secrets       FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMIT;
