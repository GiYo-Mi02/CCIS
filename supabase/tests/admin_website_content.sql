\set ON_ERROR_STOP on

-- Scheduled and expiring announcements, who can read them, what is emailed, and the FAQ order.
BEGIN;

CREATE FUNCTION pg_temp.actor(p_id uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
$$;
CREATE FUNCTION pg_temp.visible() RETURNS text LANGUAGE sql AS $$
  SELECT string_agg(title, ',' ORDER BY title) FROM public.announcements WHERE title LIKE 'Fixture post%';
$$;

-- 1 Content, 2 student.
INSERT INTO auth.users (instance_id, id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
SELECT '00000000-0000-0000-0000-000000000000', ('c0440000-0000-4000-8000-00000000000' || n)::uuid,
       'authenticated', 'authenticated', 'content-fixture-' || n || '@umak.edu.ph', '{}', '{}'
FROM generate_series(1, 2) AS n;
UPDATE public.profiles SET role = CASE right(id::text, 1) WHEN '1' THEN 'comm_content' ELSE 'student' END, status = 'approved'
WHERE id::text LIKE 'c0440000-0000-4000-8000-00000000000_';

SET LOCAL ROLE authenticated;
SELECT pg_temp.actor('c0440000-0000-4000-8000-000000000001');
INSERT INTO public.announcements (id, title, content, status, published_at, expires_at, email_subscribers) VALUES
  ('c0440000-0000-4000-8000-000000000011', 'Fixture post 1 now', 'Body', 'published', NULL, NULL, true),
  ('c0440000-0000-4000-8000-000000000012', 'Fixture post 2 no email', 'Body', 'published', NULL, now() + interval '1 day', false),
  ('c0440000-0000-4000-8000-000000000013', 'Fixture post 3 scheduled', 'Body', 'published', now() + interval '1 hour', NULL, true),
  ('c0440000-0000-4000-8000-000000000014', 'Fixture post 4 ended', 'Body', 'published', now() - interval '2 hours', now() - interval '1 hour', false),
  ('c0440000-0000-4000-8000-000000000015', 'Fixture post 5 draft', 'Body', 'draft', NULL, NULL, true);

DO $$
DECLARE
  v_taken smallint;
BEGIN
  IF (SELECT count(*) FROM public.announcements WHERE title LIKE 'Fixture post%') <> 5 THEN
    RAISE EXCEPTION 'Content staff must see every post';
  END IF;
  IF (SELECT published_at FROM public.announcements WHERE id = 'c0440000-0000-4000-8000-000000000011') IS DISTINCT FROM now()
     OR (SELECT published_at FROM public.announcements WHERE id = 'c0440000-0000-4000-8000-000000000015') IS NOT NULL THEN
    RAISE EXCEPTION 'A post published now was not dated, or a draft was';
  END IF;
  BEGIN
    UPDATE public.announcements SET expires_at = now() WHERE id = 'c0440000-0000-4000-8000-000000000013';
    RAISE EXCEPTION 'A post may not end before it starts';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  -- FAQ: a new question goes last, even when the old page sends a place that is taken.
  INSERT INTO public.faqs (question, answer) VALUES ('Fixture question 1', 'A');
  SELECT display_order INTO v_taken FROM public.faqs WHERE question = 'Fixture question 1';
  IF v_taken <> (SELECT max(display_order) FROM public.faqs) OR v_taken < 1 THEN RAISE EXCEPTION 'A new question did not go last'; END IF;
  INSERT INTO public.faqs (question, answer, display_order) VALUES ('Fixture question 2', 'B', v_taken);
  IF (SELECT display_order FROM public.faqs WHERE question = 'Fixture question 2') <> v_taken + 1 THEN
    RAISE EXCEPTION 'A taken place was not moved to the end';
  END IF;
END;
$$;

SELECT pg_temp.actor('c0440000-0000-4000-8000-000000000002');
DO $$
BEGIN
  IF pg_temp.visible() IS DISTINCT FROM 'Fixture post 1 now,Fixture post 2 no email' THEN
    RAISE EXCEPTION 'A student sees: %', pg_temp.visible();
  END IF;
  UPDATE public.announcements SET published_at = now() - interval '1 hour' WHERE id = 'c0440000-0000-4000-8000-000000000013';
  IF FOUND THEN RAISE EXCEPTION 'A student rescheduled a post'; END IF;
END;
$$;

SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
DO $$
BEGIN
  IF pg_temp.visible() IS DISTINCT FROM 'Fixture post 1 now,Fixture post 2 no email' THEN
    RAISE EXCEPTION 'A visitor sees: %', pg_temp.visible();
  END IF;
END;
$$;

-- Emails: at once for the first post, at its hour for the scheduled one, never for the others.
RESET ROLE;
DO $$
DECLARE
  v_queued text;
BEGIN
  SELECT string_agg(right(source_id::text, 2), ',' ORDER BY source_id) INTO v_queued
  FROM internal.email_outbox WHERE source_id::text LIKE 'c0440000%';
  IF v_queued IS DISTINCT FROM '11' THEN RAISE EXCEPTION 'Emailed at once: %', v_queued; END IF;

  PERFORM internal.queue_due_announcement_emails();
  IF (SELECT count(*) FROM internal.email_outbox WHERE source_id::text LIKE 'c0440000%') <> 1 THEN RAISE EXCEPTION 'A scheduled post was emailed early'; END IF;

  UPDATE public.announcements SET published_at = now() - interval '1 minute' WHERE id = 'c0440000-0000-4000-8000-000000000013';
  PERFORM internal.queue_due_announcement_emails();
  PERFORM internal.queue_due_announcement_emails();
  SELECT string_agg(right(source_id::text, 2), ',' ORDER BY source_id) INTO v_queued
  FROM internal.email_outbox WHERE source_id::text LIKE 'c0440000%';
  IF v_queued IS DISTINCT FROM '11,13' THEN RAISE EXCEPTION 'Emailed once due: %', v_queued; END IF;
END;
$$;

ROLLBACK;
