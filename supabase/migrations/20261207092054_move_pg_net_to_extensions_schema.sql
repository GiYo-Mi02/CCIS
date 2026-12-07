-- ============================================================================================
-- pg_net: move the extension out of the public schema (into extensions).
--
-- Fixes the Supabase lint "Extension in Public" (pg_net). The repo always asked for
-- `CREATE EXTENSION pg_net WITH SCHEMA extensions` (20260824124000), but the production project
-- had it installed in public. pg_net cannot be relocated (ALTER EXTENSION ... SET SCHEMA is not
-- supported), so Supabase's documented fix is to drop it and create it again in extensions.
--
-- What does NOT change: pg_net's functions and tables always live in the `net` schema
-- (net.http_post, net._http_response, ...), so internal.invoke_email_worker(),
-- internal.notify_email_worker_alerts() and internal.reconcile_email_worker_invocations() keep
-- working as they are. The version stays 0.20.4 (the migration aborts if it would not).
--
-- What is reset: pg_net's own short-lived tables (the request queue and the response log,
-- which it prunes after 6 hours anyway). To keep the email-worker bookkeeping safe:
--   * it refuses to run while a request is still queued (retry a minute later), and
--   * it carries the request-id counter over, so a new request can never reuse the id of an
--     older email_worker_invocations row.
--
-- Does nothing where pg_net is missing (local test databases) or already in extensions (dev).
--
-- Rollback (as a new forward migration): not needed for the app. To undo exactly, drop pg_net
-- and `CREATE EXTENSION pg_net WITH SCHEMA public` the same way.
-- ============================================================================================

DO $move_pg_net$
DECLARE
  v_schema text;
  v_version text;
  v_last bigint;
  v_called boolean;
BEGIN
  SELECT n.nspname, e.extversion INTO v_schema, v_version
  FROM pg_extension AS e
  JOIN pg_namespace AS n ON n.oid = e.extnamespace
  WHERE e.extname = 'pg_net';

  IF v_schema IS NULL OR v_schema = 'extensions' THEN
    RAISE NOTICE 'pg_net: nothing to move (schema: %)', COALESCE(v_schema, 'not installed');
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM net.http_request_queue) THEN
    RAISE EXCEPTION 'pg_net still has queued requests; run this migration again in a minute';
  END IF;

  EXECUTE 'SELECT last_value, is_called FROM net.http_request_queue_id_seq' INTO v_last, v_called;

  DROP EXTENSION pg_net;
  -- Supabase installs its default version (only superusers may name one); it must be the same.
  CREATE EXTENSION pg_net WITH SCHEMA extensions;
  IF (SELECT extversion FROM pg_extension WHERE extname = 'pg_net') IS DISTINCT FROM v_version THEN
    RAISE EXCEPTION 'pg_net would change version (% -> %); nothing was changed',
      v_version, (SELECT extversion FROM pg_extension WHERE extname = 'pg_net');
  END IF;
  PERFORM setval('net.http_request_queue_id_seq'::regclass, v_last, v_called);

  RAISE NOTICE 'pg_net % moved from % to extensions; request ids continue after %', v_version, v_schema, v_last;
END;
$move_pg_net$;
