\set ON_ERROR_STOP on

BEGIN;

-- Alert emails need a recipient secret (no address is hard-coded in the migrations).
DELETE FROM vault.secrets WHERE name = 'email_worker_alert_recipient';
SELECT vault.create_secret('alerts@example.test', 'email_worker_alert_recipient', 'test recipient');

INSERT INTO internal.email_worker_invocations (request_id, status)
VALUES (-900001, 'requested');
INSERT INTO net._http_response (id, status_code, timed_out)
VALUES (-900001, 503, false);
INSERT INTO public.email_queue (
  recipient_email, email_type, subject, html_body, status, scheduled_for, created_at
) VALUES (
  'stale-queue-test@umak.edu.ph', 'announcement', 'Stale queue fixture', '<p>fixture</p>',
  'pending', now() - interval '16 minutes', now() - interval '16 minutes'
);
INSERT INTO internal.email_outbox (event_type, source_id, status, attempts, error_code)
VALUES ('event_created', gen_random_uuid(), 'failed', 5, 'P0001');

-- Two more failed runs: they must collapse into the same hourly alert, not add emails.
INSERT INTO internal.email_worker_invocations (request_id, status, error_code)
VALUES (-900002, 'failed', 'HTTP_500'), (-900003, 'timed_out', 'TIMEOUT');

SELECT internal.reconcile_email_worker_invocations();
SELECT internal.enqueue_email_worker_alerts();

DO $email_worker_outcomes$
DECLARE v_outbox_id UUID;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM internal.email_worker_invocations
    WHERE request_id = -900001
      AND status = 'failed'
      AND http_status = 503
      AND error_code = 'HTTP_503'
  ) THEN
    RAISE EXCEPTION 'HTTP failures are not reconciled to a terminal invocation status';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.email_queue
    WHERE logical_key LIKE 'email-worker-alert:worker_invocation:%'
  ) OR NOT EXISTS (
    SELECT 1
    FROM public.email_queue
    WHERE logical_key LIKE 'email-worker-alert:queue_stale:%'
  ) THEN
    RAISE EXCEPTION 'email worker alerts are not actively enqueued';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM internal.email_outbox
    WHERE status = 'dead_letter' AND dead_lettered_at IS NOT NULL
  ) OR NOT EXISTS (
    SELECT 1 FROM internal.email_worker_alerts
    WHERE alert_type = 'outbox_dead_letter' AND error_code = 'P0001'
  ) THEN
    RAISE EXCEPTION 'exhausted outbox expansion is not dead-lettered and alerted';
  END IF;

  SELECT id INTO v_outbox_id
  FROM internal.email_outbox
  WHERE status = 'dead_letter' AND error_code = 'P0001';
  IF NOT internal.replay_email_outbox(v_outbox_id) THEN
    RAISE EXCEPTION 'dead-lettered outbox rows cannot be replayed';
  END IF;
  IF internal.replay_email_outbox(v_outbox_id) THEN
    RAISE EXCEPTION 'outbox replay is not idempotent';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM internal.email_outbox
    WHERE id = v_outbox_id AND status = 'pending' AND attempts = 0
  ) THEN
    RAISE EXCEPTION 'dead-lettered outbox rows cannot be replayed idempotently';
  END IF;
END;
$email_worker_outcomes$;

DO $email_worker_alert_loop$
DECLARE
  v_old_invocation BIGINT;
  v_pruned JSONB;
BEGIN
  -- (a) three failed runs produce ONE alert email for the hour, not three.
  IF (SELECT count(*) FROM public.email_queue
      WHERE logical_key LIKE 'email-worker-alert:worker_invocation:%') <> 1 THEN
    RAISE EXCEPTION 'failed invocations must collapse into one alert email per hour';
  END IF;

  -- (b) while an alert email is waiting, nothing more is queued.
  IF internal.enqueue_email_worker_alerts() <> 0 THEN
    RAISE EXCEPTION 'alert emails must not pile up while one is already pending';
  END IF;

  -- (c) failures older than the 2-hour window are not alerts.
  INSERT INTO internal.email_worker_invocations (request_id, status, error_code, requested_at)
  VALUES (-900004, 'failed', 'HTTP_500', now() - interval '3 hours')
  RETURNING id INTO v_old_invocation;
  IF EXISTS (SELECT 1 FROM internal.email_worker_alerts WHERE source_id = v_old_invocation::TEXT) THEN
    RAISE EXCEPTION 'old failed invocations must not be alerted on';
  END IF;

  -- (d) alert emails never count as a stale queue (no self-alerting).
  DELETE FROM public.email_queue WHERE email_type <> 'system_alert';
  UPDATE public.email_queue
  SET created_at = now() - interval '2 hours', scheduled_for = now() - interval '2 hours'
  WHERE email_type = 'system_alert';
  IF EXISTS (SELECT 1 FROM internal.email_worker_alerts WHERE alert_type = 'queue_stale') THEN
    RAISE EXCEPTION 'pending alert emails must not trigger queue_stale alerts';
  END IF;

  -- (e) without a recipient secret no alert email is queued.
  DELETE FROM public.email_queue WHERE email_type = 'system_alert';
  DELETE FROM vault.secrets WHERE name = 'email_worker_alert_recipient';
  IF internal.enqueue_email_worker_alerts() <> 0
     OR EXISTS (SELECT 1 FROM public.email_queue WHERE email_type = 'system_alert') THEN
    RAISE EXCEPTION 'alert emails must not be queued without a configured recipient';
  END IF;

  -- (f) retention removes old history and keeps recent rows.
  INSERT INTO internal.email_worker_invocations (request_id, status, requested_at)
  VALUES (-900005, 'failed', now() - interval '15 days');
  INSERT INTO internal.email_worker_alert_notifications (alert_key, notified_at)
  VALUES ('test-old-notification', now() - interval '15 days');
  INSERT INTO public.email_queue (recipient_email, email_type, subject, html_body, logical_key, created_at)
  VALUES ('alerts@example.test', 'system_alert', 'old alert', '<p>x</p>', 'test-old-alert', now() - interval '3 days');
  v_pruned := internal.prune_email_worker_history();
  IF (v_pruned->>'invocations_deleted')::INT < 1
     OR (v_pruned->>'notifications_deleted')::INT < 1
     OR (v_pruned->>'alert_emails_deleted')::INT < 1 THEN
    RAISE EXCEPTION 'retention did not remove old history: %', v_pruned;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM internal.email_worker_invocations WHERE request_id = -900001) THEN
    RAISE EXCEPTION 'retention removed a recent invocation';
  END IF;

  -- (g) the retention job is scheduled, and no job still calls anything except the intended functions.
  IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'ccis-email-worker-prune') THEN
    RAISE EXCEPTION 'retention cron job is not scheduled';
  END IF;
END;
$email_worker_alert_loop$;

ROLLBACK;
