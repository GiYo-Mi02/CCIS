-- Stop the email-worker alert feedback loop.
--
-- Problem (observed in production, 2026-12-05): enqueue_email_worker_alerts()
-- queued one alert email per failed worker invocation, keyed by the invocation id,
-- so no two alerts ever collapsed. Alert emails are delivered by the same worker
-- that is failing, so they were never sent and piled up (~144,000 rows). The large
-- queue made the per-minute cron statements time out, which produced more failed
-- invocations and therefore more alerts. The "queue_stale" alert also counted the
-- alert emails themselves, so the alerts alerted on themselves.
--
-- This migration is forward-only and does not touch existing rows. Rollback:
-- see the comment block at the end of the file.

-- 1. Index so the windowed alert view does not scan the whole invocation history.
CREATE INDEX IF NOT EXISTS email_worker_invocations_requested_at_idx
  ON internal.email_worker_invocations (requested_at DESC);

-- 2. Alerts only describe recent problems, and alert emails never alert on themselves.
CREATE OR REPLACE VIEW internal.email_worker_alerts
WITH (security_invoker = true)
AS
  SELECT
    'worker_invocation'::TEXT AS alert_type,
    id::TEXT AS source_id,
    error_code,
    http_status,
    requested_at AS detected_at
  FROM internal.email_worker_invocations
  WHERE status IN ('configuration_error', 'invocation_error', 'failed', 'timed_out')
    AND requested_at > now() - interval '2 hours'
  UNION ALL
  SELECT
    'queue_stale',
    NULL,
    'OLDEST_PENDING_EMAIL_OVER_15_MINUTES',
    NULL,
    min(created_at)
  FROM public.email_queue
  WHERE status IN ('pending', 'failed')
    AND scheduled_for <= now()
    AND email_type <> 'system_alert'
  HAVING min(created_at) < now() - interval '15 minutes'
  UNION ALL
  SELECT
    'outbox_dead_letter',
    id::TEXT,
    error_code,
    NULL,
    dead_lettered_at
  FROM internal.email_outbox
  WHERE status = 'dead_letter';

-- 3. At most one alert email per alert type per hour, never while one is already
--    waiting, and the recipient comes from a Vault secret instead of source code.
--    Without the 'email_worker_alert_recipient' secret no alert email is queued;
--    the direct webhook path (notify_email_worker_alerts) is unaffected.
CREATE OR REPLACE FUNCTION internal.enqueue_email_worker_alerts()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_recipient TEXT;
  v_queued INTEGER;
BEGIN
  v_recipient := NULLIF(btrim(internal.get_vault_secret('email_worker_alert_recipient')), '');
  IF v_recipient IS NULL THEN
    RETURN 0;
  END IF;

  -- Never pile up: if a recent alert email is still waiting, queue nothing new.
  IF EXISTS (
    SELECT 1
    FROM public.email_queue
    WHERE email_type = 'system_alert'
      AND status IN ('pending', 'processing', 'failed')
      AND created_at > now() - interval '6 hours'
  ) THEN
    RETURN 0;
  END IF;

  INSERT INTO public.email_queue (
    recipient_email,
    email_type,
    subject,
    html_body,
    logical_key,
    provider_idempotency_key
  )
  SELECT
    v_recipient,
    'system_alert',
    '[CCIS SC] Email worker alert: ' || public.html_escape(alert.alert_type),
    '<!doctype html><html><body><h1>Email worker alert</h1><p><strong>Type:</strong> ' ||
      public.html_escape(alert.alert_type) || '</p><p><strong>Code:</strong> ' ||
      public.html_escape(COALESCE(alert.error_code, 'unknown')) ||
      '</p><p><strong>Occurrences (recent window):</strong> ' || alert.occurrences::TEXT ||
      '</p><p><strong>Latest:</strong> ' ||
      public.html_escape(alert.detected_at::TEXT) || '</p></body></html>',
    'email-worker-alert:' || alert.alert_type || ':' || date_trunc('hour', alert.detected_at)::TEXT,
    'email-worker-alert-' || alert.alert_type || '-' || date_trunc('hour', alert.detected_at)::TEXT
  FROM (
    SELECT
      alert_type,
      max(error_code) AS error_code,
      count(*) AS occurrences,
      max(detected_at) AS detected_at
    FROM internal.email_worker_alerts
    GROUP BY alert_type
  ) AS alert
  ON CONFLICT (logical_key) WHERE logical_key IS NOT NULL DO NOTHING;

  GET DIAGNOSTICS v_queued = ROW_COUNT;
  RETURN v_queued;
END;
$$;

REVOKE ALL ON FUNCTION internal.enqueue_email_worker_alerts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION internal.enqueue_email_worker_alerts() TO service_role;

-- 4. Bounded retention for operational history (batched so it cannot hit the statement timeout).
CREATE OR REPLACE FUNCTION internal.prune_email_worker_history()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_invocations INTEGER;
  v_notifications INTEGER;
  v_alert_emails INTEGER;
BEGIN
  DELETE FROM internal.email_worker_invocations
  WHERE ctid = ANY (ARRAY(
    SELECT ctid FROM internal.email_worker_invocations
    WHERE requested_at < now() - interval '14 days'
    LIMIT 10000
  ));
  GET DIAGNOSTICS v_invocations = ROW_COUNT;

  DELETE FROM internal.email_worker_alert_notifications
  WHERE ctid = ANY (ARRAY(
    SELECT ctid FROM internal.email_worker_alert_notifications
    WHERE notified_at < now() - interval '14 days'
    LIMIT 10000
  ));
  GET DIAGNOSTICS v_notifications = ROW_COUNT;

  DELETE FROM public.email_queue
  WHERE ctid = ANY (ARRAY(
    SELECT ctid FROM public.email_queue
    WHERE email_type = 'system_alert'
      AND created_at < now() - interval '2 days'
    LIMIT 10000
  ));
  GET DIAGNOSTICS v_alert_emails = ROW_COUNT;

  RETURN jsonb_build_object(
    'invocations_deleted', v_invocations,
    'notifications_deleted', v_notifications,
    'alert_emails_deleted', v_alert_emails
  );
END;
$$;

REVOKE ALL ON FUNCTION internal.prune_email_worker_history() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION internal.prune_email_worker_history() TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'ccis-email-worker-prune') THEN
    PERFORM cron.unschedule('ccis-email-worker-prune');
  END IF;
  PERFORM cron.schedule(
    'ccis-email-worker-prune',
    '15 3 * * *',
    'SELECT internal.prune_email_worker_history();'
  );
END;
$$;

-- Rollback (manual, if ever needed):
--   SELECT cron.unschedule('ccis-email-worker-prune');
--   DROP FUNCTION internal.prune_email_worker_history();
--   Re-create internal.enqueue_email_worker_alerts() and internal.email_worker_alerts
--   from 20260826102000_email_worker_alert_notifications.sql and
--   20260826110000_medium_beta_hardening.sql (this will restore the loop).
--   DROP INDEX internal.email_worker_invocations_requested_at_idx;
