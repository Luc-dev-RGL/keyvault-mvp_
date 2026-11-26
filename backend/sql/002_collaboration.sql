BEGIN;

ALTER TABLE access_requests
  ADD COLUMN IF NOT EXISTS scope_type grant_scope_type;

-- Les valeurs historiques NULL sont classées par 003 avant la contrainte NOT NULL.

ALTER TABLE access_grants
  ADD COLUMN IF NOT EXISTS reason TEXT;

UPDATE access_grants
SET reason = 'Accès temporaire créé avant la migration 002'
WHERE reason IS NULL;

ALTER TABLE access_grants
  ALTER COLUMN reason SET NOT NULL;

ALTER TABLE access_requests
  ADD CONSTRAINT access_requests_permissions_not_empty CHECK (cardinality(permissions) > 0);

ALTER TABLE access_grants
  ADD CONSTRAINT access_grants_permissions_not_empty CHECK (cardinality(permissions) > 0);

ALTER TABLE access_requests
  ADD CONSTRAINT access_requests_duration_positive CHECK (requested_duration > 0);

ALTER TABLE access_grants
  ADD CONSTRAINT access_grants_dates_ordered CHECK (expires_at > starts_at);

CREATE INDEX IF NOT EXISTS access_requests_scope_type_idx ON access_requests (scope_type);

COMMIT;
