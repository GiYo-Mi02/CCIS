CREATE OR REPLACE FUNCTION public.expand_email_outbox(p_limit INTEGER DEFAULT 25)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_item internal.email_outbox%ROWTYPE;
  v_announcement public.announcements%ROWTYPE;
  v_event public.events%ROWTYPE;
  v_html TEXT;
  v_expanded INTEGER := 0;
BEGIN
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 100 THEN
    RAISE EXCEPTION 'Invalid outbox expansion limit';
  END IF;

  FOR v_item IN
    SELECT *
    FROM internal.email_outbox
    WHERE status IN ('pending', 'failed') AND attempts < 5
    ORDER BY created_at
    FOR UPDATE SKIP LOCKED
    LIMIT p_limit
  LOOP
    UPDATE internal.email_outbox
    SET status = 'processing', attempts = attempts + 1, error_code = NULL
    WHERE id = v_item.id;

    BEGIN
      IF v_item.event_type = 'announcement_published' THEN
        SELECT * INTO STRICT v_announcement
        FROM public.announcements
        WHERE id = v_item.source_id AND status = 'published';

        v_html := public.render_branded_email(
          'Announcement',
          v_announcement.category,
          v_announcement.title,
          v_announcement.content,
          '[]'::JSONB,
          'Read it on the CCIS Portal',
          NULL,
          NULL
        );

        INSERT INTO public.email_queue (
          profile_id, recipient_email, email_type, subject, html_body, logical_key, provider_idempotency_key
        )
        SELECT
          profiles.id,
          profiles.email,
          'announcement',
          '[Announcement] ' || v_announcement.title,
          v_html,
          'announcement:' || v_announcement.id::TEXT || ':' || profiles.id::TEXT,
          'announcement-' || v_announcement.id::TEXT || '-' || profiles.id::TEXT
        FROM public.profiles AS profiles
        WHERE profiles.subscribe_announcements_events
          AND profiles.status = 'approved'
          AND NOT profiles.banned
          AND profiles.email IS NOT NULL
        ON CONFLICT (logical_key) WHERE logical_key IS NOT NULL DO NOTHING;
      ELSE
        SELECT * INTO STRICT v_event
        FROM public.events
        WHERE id = v_item.source_id;

        v_html := public.render_branded_email(
          'New event',
          NULL,
          v_event.title,
          v_event.description,
          jsonb_build_array(
            jsonb_build_object('label', 'Date', 'value', to_char(v_event.event_date, 'FMDay, FMMonth FMDD, YYYY')),
            jsonb_build_object('label', 'Time', 'value', COALESCE(to_char(v_event.event_time, 'FMHH12:MI AM'), 'To be announced')),
            jsonb_build_object('label', 'Venue', 'value', COALESCE(NULLIF(btrim(v_event.location), ''), 'To be announced'))
          ),
          'View the event and register',
          NULL,
          NULL
        );

        INSERT INTO public.email_queue (
          profile_id, recipient_email, email_type, subject, html_body, logical_key, provider_idempotency_key
        )
        SELECT
          profiles.id,
          profiles.email,
          'event',
          '[New Event] ' || v_event.title,
          v_html,
          'event:' || v_event.id::TEXT || ':' || profiles.id::TEXT,
          'event-' || v_event.id::TEXT || '-' || profiles.id::TEXT
        FROM public.profiles AS profiles
        WHERE profiles.subscribe_announcements_events
          AND profiles.status = 'approved'
          AND NOT profiles.banned
          AND profiles.email IS NOT NULL
        ON CONFLICT (logical_key) WHERE logical_key IS NOT NULL DO NOTHING;
      END IF;

      UPDATE internal.email_outbox
      SET status = 'expanded', processed_at = now(), error_code = NULL
      WHERE id = v_item.id;
      v_expanded := v_expanded + 1;
    EXCEPTION WHEN OTHERS THEN
      UPDATE internal.email_outbox
      SET status = 'failed', error_code = SQLSTATE
      WHERE id = v_item.id;
    END;
  END LOOP;

  RETURN v_expanded;
END;
$function$;

grant execute on function "public"."expand_email_outbox"(integer) to "postgres", "service_role";

revoke all on function "public"."expand_email_outbox"(integer) from public;
