\set ON_ERROR_STOP on

-- Committee member photos (which file is whose) and the on/off switch for showing them.
BEGIN;

CREATE FUNCTION pg_temp.actor(p_id uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
$$;

-- 1 DevCom Head, 2 Officer, 3 student.
INSERT INTO auth.users (instance_id, id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
SELECT '00000000-0000-0000-0000-000000000000', ('c0550000-0000-4000-8000-00000000000' || n)::uuid,
       'authenticated', 'authenticated', 'photo-fixture-' || n || '@umak.edu.ph', '{}', '{}'
FROM generate_series(1, 3) AS n;
UPDATE public.profiles SET
  role = CASE right(id::text, 1) WHEN '1' THEN 'devcom_head' WHEN '2' THEN 'officer' ELSE 'student' END,
  status = 'approved'
WHERE id::text LIKE 'c0550000-0000-4000-8000-00000000000_';

INSERT INTO public.committees (id, name, slug, display_order)
VALUES ('c0550000-0000-4000-8000-000000000021', 'Photo fixture committee', 'photo-fixture', 201);
INSERT INTO public.committee_members (id, committee_id, full_name)
VALUES ('c0550000-0000-4000-8000-000000000031', 'c0550000-0000-4000-8000-000000000021', 'Fixture Person'),
       ('c0550000-0000-4000-8000-000000000032', 'c0550000-0000-4000-8000-000000000021', 'Other Person');

-- The switch starts on and anyone may read it.
SET LOCAL ROLE anon;
DO $$
BEGIN
  IF (SELECT enabled FROM public.site_feature_flags WHERE key = 'committee_photos') IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'The photo switch should start on and be readable by visitors';
  END IF;
END;
$$;

-- A visitor, a student and an officer cannot change it (no row is updated).
DO $$
DECLARE v_changed integer;
BEGIN
  BEGIN
    UPDATE public.site_feature_flags SET enabled = false WHERE key = 'committee_photos';
    GET DIAGNOSTICS v_changed = ROW_COUNT;
  EXCEPTION WHEN insufficient_privilege THEN v_changed := 0;
  END;
  IF v_changed <> 0 THEN RAISE EXCEPTION 'A visitor changed the photo switch'; END IF;
END;
$$;

RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT pg_temp.actor('c0550000-0000-4000-8000-000000000003');
UPDATE public.site_feature_flags SET enabled = false WHERE key = 'committee_photos';
SELECT pg_temp.actor('c0550000-0000-4000-8000-000000000002');
UPDATE public.site_feature_flags SET enabled = false WHERE key = 'committee_photos';
DO $$
BEGIN
  IF (SELECT enabled FROM public.site_feature_flags WHERE key = 'committee_photos') IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'A student or officer changed the photo switch';
  END IF;
END;
$$;

-- Only the DevCom Head can set a photo or switch it off; others' updates change nothing.
UPDATE public.committee_members SET photo_key = 'committee-photos/c0550000-0000-4000-8000-000000000031/0123456789abcdef.webp'
WHERE id = 'c0550000-0000-4000-8000-000000000031';
DO $$
BEGIN
  IF (SELECT photo_key FROM public.committee_members WHERE id = 'c0550000-0000-4000-8000-000000000031') IS NOT NULL THEN
    RAISE EXCEPTION 'An officer set a member photo';
  END IF;
END;
$$;

SELECT pg_temp.actor('c0550000-0000-4000-8000-000000000001');
UPDATE public.committee_members SET photo_key = 'committee-photos/c0550000-0000-4000-8000-000000000031/0123456789abcdef.webp'
WHERE id = 'c0550000-0000-4000-8000-000000000031';

-- A key must sit in the member's own folder and have the expected shape.
DO $$
DECLARE
  v_bad text;
BEGIN
  FOREACH v_bad IN ARRAY ARRAY[
    'committee-photos/c0550000-0000-4000-8000-000000000032/0123456789abcdef.webp',
    'committee-photos/c0550000-0000-4000-8000-000000000031/../x.webp',
    'committee-photos/c0550000-0000-4000-8000-000000000031/0123456789abcdef.png',
    'posts/c0550000-0000-4000-8000-000000000031/0123456789abcdef.webp',
    'https://example.com/a.webp'
  ] LOOP
    BEGIN
      UPDATE public.committee_members SET photo_key = v_bad WHERE id = 'c0550000-0000-4000-8000-000000000031';
      RAISE EXCEPTION 'Accepted a bad photo key: %', v_bad;
    EXCEPTION WHEN check_violation THEN NULL;
    END;
  END LOOP;
END;
$$;

UPDATE public.site_feature_flags SET enabled = false WHERE key = 'committee_photos';
SELECT pg_temp.actor('c0550000-0000-4000-8000-000000000003');
DO $$
BEGIN
  IF (SELECT enabled FROM public.site_feature_flags WHERE key = 'committee_photos') IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'The DevCom Head could not switch photos off';
  END IF;
  IF (SELECT photo_key FROM public.committee_members WHERE id = 'c0550000-0000-4000-8000-000000000031') IS NULL THEN
    RAISE EXCEPTION 'The photo key was not saved or is not readable';
  END IF;
END;
$$;

-- The change is in the audit log, written by the database and not by the caller.
RESET ROLE;
DO $$
BEGIN
  IF (SELECT count(*) FROM internal.admin_audit_entries
      WHERE action = 'settings.feature_changed' AND actor_id = 'c0550000-0000-4000-8000-000000000001') <> 1 THEN
    RAISE EXCEPTION 'Switching photos off was not audited exactly once';
  END IF;
END;
$$;

ROLLBACK;
