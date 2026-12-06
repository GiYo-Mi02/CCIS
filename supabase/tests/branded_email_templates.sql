\set ON_ERROR_STOP on

-- Branded email templates: the renderer is service-role only, escapes every argument,
-- carries all five logos, and expand_email_outbox queues the branded layout for
-- announcements and events.

BEGIN;

-- Only the service role (and the owner) may call the renderer.
DO $grants$
BEGIN
  IF has_function_privilege('anon', 'public.render_branded_email(text, text, text, text, jsonb, text, text, text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'anon must not execute render_branded_email';
  END IF;
  IF has_function_privilege('authenticated', 'public.render_branded_email(text, text, text, text, jsonb, text, text, text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated must not execute render_branded_email';
  END IF;
  IF NOT has_function_privilege('service_role', 'public.render_branded_email(text, text, text, text, jsonb, text, text, text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'service_role must execute render_branded_email';
  END IF;
  IF has_function_privilege('authenticated', 'public.expand_email_outbox(integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated must not execute expand_email_outbox';
  END IF;
END;
$grants$;

-- Escaping, structure and logos.
SET LOCAL ROLE service_role;
DO $render$
DECLARE
  v_html TEXT;
BEGIN
  v_html := public.render_branded_email(
    '<b>Kind</b>',
    'Tag"x',
    'Title <script>alert(1)</script>',
    E'First line\nsecond line\n\n<img src=x onerror=alert(1)>',
    jsonb_build_array(
      jsonb_build_object('label', 'Venue', 'value', 'Room <1>'),
      jsonb_build_object('label', 'Skipped', 'value', '   ')
    ),
    'Go & see',
    NULL,
    NULL
  );

  IF v_html IS NULL OR left(v_html, 15) <> '<!doctype html>' THEN
    RAISE EXCEPTION 'renderer must return a full HTML document';
  END IF;
  IF position('<script>' IN v_html) > 0 OR position('<img src=x' IN v_html) > 0 OR position('<b>Kind' IN v_html) > 0 THEN
    RAISE EXCEPTION 'renderer must escape caller text';
  END IF;
  IF position('Title &lt;script&gt;alert(1)&lt;/script&gt;' IN v_html) = 0 THEN
    RAISE EXCEPTION 'escaped title missing';
  END IF;
  IF position('Tag&quot;x' IN v_html) = 0 OR position('Go &amp; see' IN v_html) = 0 THEN
    RAISE EXCEPTION 'tag or call to action not escaped';
  END IF;
  IF position('First line<br>second line</p>' IN v_html) = 0 THEN
    RAISE EXCEPTION 'single line breaks must become <br> inside one paragraph';
  END IF;
  IF position('&lt;img src=x onerror=alert(1)&gt;</p>' IN v_html) = 0 THEN
    RAISE EXCEPTION 'second paragraph missing';
  END IF;
  IF position('Room &lt;1&gt;' IN v_html) = 0 THEN
    RAISE EXCEPTION 'detail value missing or unescaped';
  END IF;
  IF position('Skipped' IN v_html) > 0 THEN
    RAISE EXCEPTION 'blank detail rows must be dropped';
  END IF;
  IF position('/images/email/umak-seal.7323224a.png' IN v_html) = 0
     OR position('/images/email/ccis-seal.0dcca278.png' IN v_html) = 0
     OR position('/images/email/ccis-sc.f2910ca4.png' IN v_html) = 0
     OR position('/images/email/computer-society.89274833.png' IN v_html) = 0
     OR position('/images/email/sic.59441fb9.png' IN v_html) = 0 THEN
    RAISE EXCEPTION 'all five logos must be present';
  END IF;
  IF position('<main' IN v_html) > 0 THEN
    RAISE EXCEPTION 'layout must not rely on <main>, which Gmail does not style';
  END IF;

  -- Missing optional parts still render.
  v_html := public.render_branded_email(NULL, NULL, NULL, NULL);
  IF position('CCIS Update' IN v_html) = 0 OR position('Open the CCIS Portal' IN v_html) = 0 THEN
    RAISE EXCEPTION 'defaults missing for empty arguments';
  END IF;
END;
$render$;
RESET ROLE;

-- Outbox expansion queues the branded layout.
INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) VALUES
  ('00000000-0000-0000-0000-000000000000', '42000000-0000-0000-0000-000000000001',
   'authenticated', 'authenticated', 'branded-email-test@umak.edu.ph', '', now(), '{}', '{}', now(), now());

UPDATE public.profiles
SET status = 'approved', subscribe_announcements_events = true, email = 'branded-email-test@umak.edu.ph'
WHERE id = '42000000-0000-0000-0000-000000000001';

INSERT INTO public.announcements (id, title, content, category, status)
VALUES ('42000000-0000-0000-0000-0000000000a1', 'Branded <launch>', E'Line one\n\nLine two', 'general', 'published');

INSERT INTO public.events (id, title, description, event_date, event_time, location)
VALUES ('42000000-0000-0000-0000-0000000000e1', 'Branded Hackathon', 'Bring a laptop.', DATE '2027-01-15', TIME '13:30', 'CCIS Lab 1');

SET LOCAL ROLE service_role;
SELECT public.expand_email_outbox(25);
RESET ROLE;

DO $expanded$
DECLARE
  v_html TEXT;
BEGIN
  SELECT html_body INTO v_html
  FROM public.email_queue
  WHERE logical_key = 'announcement:42000000-0000-0000-0000-0000000000a1:42000000-0000-0000-0000-000000000001';
  IF v_html IS NULL THEN
    RAISE EXCEPTION 'announcement email was not queued';
  END IF;
  IF position('Branded &lt;launch&gt;' IN v_html) = 0
     OR position('>Announcement</td>' IN v_html) = 0
     OR position('>general</td>' IN v_html) = 0
     OR position('/images/email/ccis-sc.f2910ca4.png' IN v_html) = 0 THEN
    RAISE EXCEPTION 'announcement email is not using the branded layout';
  END IF;

  SELECT html_body INTO v_html
  FROM public.email_queue
  WHERE logical_key = 'event:42000000-0000-0000-0000-0000000000e1:42000000-0000-0000-0000-000000000001';
  IF v_html IS NULL THEN
    RAISE EXCEPTION 'event email was not queued';
  END IF;
  IF position('Friday, January 15, 2027' IN v_html) = 0
     OR position('1:30 PM' IN v_html) = 0
     OR position('CCIS Lab 1' IN v_html) = 0
     OR position('>New event</td>' IN v_html) = 0 THEN
    RAISE EXCEPTION 'event email is missing its formatted details';
  END IF;
END;
$expanded$;

ROLLBACK;
