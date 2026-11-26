DO $$
DECLARE
  unclassified_count BIGINT;
BEGIN
  UPDATE access_requests ar
  SET scope_type = 'SELECTED_SECRETS'
  WHERE ar.scope_type = 'ENVIRONMENT'
    AND EXISTS (
      SELECT 1 FROM access_request_secrets ars WHERE ars.request_id = ar.id
    );

  UPDATE access_requests ar
  SET scope_type = 'SELECTED_SECRETS'
  WHERE ar.scope_type IS NULL
    AND EXISTS (
      SELECT 1 FROM access_request_secrets ars WHERE ars.request_id = ar.id
    );

  SELECT count(*) INTO unclassified_count
  FROM access_requests ar
  WHERE ar.scope_type IS NULL;

  IF unclassified_count > 0 THEN
    RAISE EXCEPTION 'Classification historique ambigüe : % demande(s) sans secrets explicites. Confirmez manuellement leur périmètre avec UPDATE access_requests SET scope_type = ''ENVIRONMENT'' WHERE scope_type IS NULL, puis relancez 003_scope_backfill.sql.', unclassified_count
      USING HINT = 'Une liste vide ne suffit pas à déduire un périmètre ENVIRONMENT : vérifiez chaque demande avant de la classifier.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM access_requests ar
    WHERE ar.scope_type = 'SELECTED_SECRETS'
      AND NOT EXISTS (
        SELECT 1 FROM access_request_secrets ars WHERE ars.request_id = ar.id
      )
  ) THEN
    RAISE EXCEPTION 'Périmètre SELECTED_SECRETS invalide : une demande sélectionnée doit posséder au moins un secret explicite.';
  END IF;

  ALTER TABLE access_requests
    ALTER COLUMN scope_type SET NOT NULL;
END $$;
