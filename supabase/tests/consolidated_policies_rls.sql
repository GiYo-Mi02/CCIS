\set ON_ERROR_STOP on

-- Behaviour after 20261207093212_consolidate_permissive_policies: every role keeps exactly the
-- access it had (visitors, students, record owners, officers, committees, DevCom Head).
-- Everything is rolled back at the end.

BEGIN;

INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
SELECT '00000000-0000-0000-0000-000000000000', id::uuid, 'authenticated', 'authenticated', email, '', now(), '{}', '{}', now(), now()
FROM (VALUES
  ('43000000-0000-0000-0000-000000000001', 'policy-head-test@umak.edu.ph'),
  ('43000000-0000-0000-0000-000000000002', 'policy-officer-test@umak.edu.ph'),
  ('43000000-0000-0000-0000-000000000003', 'policy-content-test@umak.edu.ph'),
  ('43000000-0000-0000-0000-000000000004', 'policy-registration-test@umak.edu.ph'),
  ('43000000-0000-0000-0000-000000000005', 'policy-photobooth-test@umak.edu.ph'),
  ('43000000-0000-0000-0000-000000000006', 'policy-student-a-test@umak.edu.ph'),
  ('43000000-0000-0000-0000-000000000007', 'policy-student-b-test@umak.edu.ph')
) AS fixture(id, email);

UPDATE public.profiles SET status = 'approved', role = CASE id
  WHEN '43000000-0000-0000-0000-000000000001' THEN 'devcom_head'
  WHEN '43000000-0000-0000-0000-000000000002' THEN 'officer'
  WHEN '43000000-0000-0000-0000-000000000003' THEN 'comm_content'
  WHEN '43000000-0000-0000-0000-000000000004' THEN 'comm_registration'
  WHEN '43000000-0000-0000-0000-000000000005' THEN 'comm_photobooth'
  ELSE 'student' END
WHERE id::text LIKE '43000000-0000-0000-0000-00000000000%';

-- Fixtures written as the owner (RLS does not apply to it here).
INSERT INTO public.media_assets (id, bucket, storage_path, public_url, width, height, optimized_size_bytes, original_size_bytes, mime_type, category, is_public, created_by)
VALUES
  ('43100000-0000-0000-0000-000000000001', 'test', 'policy/private-a.webp', 'https://example.invalid/a', 10, 10, 1, 1, 'image/webp', 'gallery', false, '43000000-0000-0000-0000-000000000006'),
  ('43100000-0000-0000-0000-000000000002', 'test', 'policy/public-content.webp', 'https://example.invalid/b', 10, 10, 1, 1, 'image/webp', 'gallery', true, '43000000-0000-0000-0000-000000000003'),
  ('43100000-0000-0000-0000-000000000003', 'test', 'policy/public-a.webp', 'https://example.invalid/c', 10, 10, 1, 1, 'image/webp', 'gallery', true, '43000000-0000-0000-0000-000000000006');
INSERT INTO public.photobooth_gallery (id, profile_id, image_url, featured)
VALUES
  ('43200000-0000-0000-0000-000000000001', '43000000-0000-0000-0000-000000000006', 'https://example.invalid/p1', true),
  ('43200000-0000-0000-0000-000000000002', '43000000-0000-0000-0000-000000000006', 'https://example.invalid/p2', false);
INSERT INTO public.concerns (id, profile_id, message) VALUES ('43300000-0000-0000-0000-000000000001', '43000000-0000-0000-0000-000000000006', 'Policy test concern');
INSERT INTO public.conversations (id, profile_id) VALUES ('43400000-0000-0000-0000-000000000001', '43000000-0000-0000-0000-000000000006')
ON CONFLICT DO NOTHING;
INSERT INTO public.events (id, title, event_date) VALUES ('43500000-0000-0000-0000-000000000001', 'Policy test event', current_date);

-- -------------------------------------------------------------------------------------------
-- Signed-out visitors
-- -------------------------------------------------------------------------------------------
SET LOCAL ROLE anon;
DO $visitor$
DECLARE v_rows integer;
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  SELECT count(*) INTO v_rows FROM public.media_assets WHERE id::text LIKE '43100000-%';
  IF v_rows <> 2 THEN RAISE EXCEPTION 'a visitor saw % test media assets, expected the 2 public ones', v_rows; END IF;
  SELECT count(*) INTO v_rows FROM public.photobooth_gallery WHERE id::text LIKE '43200000-%';
  IF v_rows <> 1 THEN RAISE EXCEPTION 'a visitor saw % photobooth photos, expected the 1 featured', v_rows; END IF;
  BEGIN
    PERFORM public.get_user_role();
    RAISE EXCEPTION 'a visitor could call get_user_role()';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO public.events (title, event_date) VALUES ('Visitor event', current_date);
    RAISE EXCEPTION 'a visitor created an event';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$visitor$;
RESET ROLE;

-- -------------------------------------------------------------------------------------------
-- Signed-in accounts
-- -------------------------------------------------------------------------------------------
SET LOCAL ROLE authenticated;
DO $signed_in$
DECLARE
  v_rows integer;
  v_actor text;
  v_event uuid;
BEGIN
  -- Events: DevCom Head, content and registration staff manage events; officers and students do not.
  FOREACH v_actor IN ARRAY ARRAY['43000000-0000-0000-0000-000000000001', '43000000-0000-0000-0000-000000000003', '43000000-0000-0000-0000-000000000004'] LOOP
    PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', v_actor)::text, true);
    INSERT INTO public.events (title, event_date) VALUES ('Staff event ' || v_actor, current_date) RETURNING id INTO v_event;
    UPDATE public.events SET location = 'Room 1' WHERE id = v_event;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows <> 1 THEN RAISE EXCEPTION '% could not update an event', v_actor; END IF;
    DELETE FROM public.events WHERE id = v_event;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows <> 1 THEN RAISE EXCEPTION '% could not delete an event', v_actor; END IF;
  END LOOP;
  FOREACH v_actor IN ARRAY ARRAY['43000000-0000-0000-0000-000000000002', '43000000-0000-0000-0000-000000000005', '43000000-0000-0000-0000-000000000006'] LOOP
    PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', v_actor)::text, true);
    BEGIN
      INSERT INTO public.events (title, event_date) VALUES ('Not allowed', current_date);
      RAISE EXCEPTION '% created an event', v_actor;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    UPDATE public.events SET location = 'Hacked' WHERE id = '43500000-0000-0000-0000-000000000001';
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows <> 0 THEN RAISE EXCEPTION '% updated an event', v_actor; END IF;
    DELETE FROM public.events WHERE id = '43500000-0000-0000-0000-000000000001';
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows <> 0 THEN RAISE EXCEPTION '% deleted an event', v_actor; END IF;
  END LOOP;

  -- Media assets: staff see private ones; only the uploader or the DevCom Head may delete.
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '43000000-0000-0000-0000-000000000007')::text, true);
  SELECT count(*) INTO v_rows FROM public.media_assets WHERE id::text LIKE '43100000-%';
  IF v_rows <> 2 THEN RAISE EXCEPTION 'a student saw % test media assets, expected 2', v_rows; END IF;
  DELETE FROM public.media_assets WHERE id = '43100000-0000-0000-0000-000000000003';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN RAISE EXCEPTION 'a student deleted someone else''s media asset'; END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '43000000-0000-0000-0000-000000000002')::text, true);
  SELECT count(*) INTO v_rows FROM public.media_assets WHERE id::text LIKE '43100000-%';
  IF v_rows <> 3 THEN RAISE EXCEPTION 'an officer saw % test media assets, expected 3', v_rows; END IF;
  DELETE FROM public.media_assets WHERE id = '43100000-0000-0000-0000-000000000001';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN RAISE EXCEPTION 'an officer deleted a media asset they did not upload'; END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '43000000-0000-0000-0000-000000000006')::text, true);
  DELETE FROM public.media_assets WHERE id = '43100000-0000-0000-0000-000000000003';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN RAISE EXCEPTION 'the uploader could not delete their own media asset'; END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '43000000-0000-0000-0000-000000000001')::text, true);
  DELETE FROM public.media_assets WHERE id = '43100000-0000-0000-0000-000000000001';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN RAISE EXCEPTION 'the DevCom Head could not delete a media asset'; END IF;

  -- Photobooth: owners see their own photos, photobooth staff manage all, students only add their own.
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '43000000-0000-0000-0000-000000000006')::text, true);
  SELECT count(*) INTO v_rows FROM public.photobooth_gallery WHERE id::text LIKE '43200000-%';
  IF v_rows <> 2 THEN RAISE EXCEPTION 'the owner saw % of their photobooth photos, expected 2', v_rows; END IF;
  UPDATE public.photobooth_gallery SET featured = true WHERE id = '43200000-0000-0000-0000-000000000002';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN RAISE EXCEPTION 'a student featured their own photo'; END IF;
  DELETE FROM public.photobooth_gallery WHERE id = '43200000-0000-0000-0000-000000000002';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN RAISE EXCEPTION 'a student deleted a photobooth photo'; END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '43000000-0000-0000-0000-000000000007')::text, true);
  SELECT count(*) INTO v_rows FROM public.photobooth_gallery WHERE id::text LIKE '43200000-%';
  IF v_rows <> 1 THEN RAISE EXCEPTION 'another student saw % photobooth photos, expected 1', v_rows; END IF;
  INSERT INTO public.photobooth_gallery (profile_id, image_url) VALUES ('43000000-0000-0000-0000-000000000007', 'https://example.invalid/own');
  BEGIN
    INSERT INTO public.photobooth_gallery (profile_id, image_url) VALUES ('43000000-0000-0000-0000-000000000006', 'https://example.invalid/forged');
    RAISE EXCEPTION 'a student added a photo under someone else''s name';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '43000000-0000-0000-0000-000000000002')::text, true);
  SELECT count(*) INTO v_rows FROM public.photobooth_gallery WHERE id::text LIKE '43200000-%';
  IF v_rows <> 1 THEN RAISE EXCEPTION 'an officer saw % photobooth photos, expected the 1 featured', v_rows; END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '43000000-0000-0000-0000-000000000005')::text, true);
  SELECT count(*) INTO v_rows FROM public.photobooth_gallery WHERE id::text LIKE '43200000-%';
  IF v_rows <> 2 THEN RAISE EXCEPTION 'photobooth staff saw % photos, expected 2', v_rows; END IF;
  UPDATE public.photobooth_gallery SET featured = true WHERE id = '43200000-0000-0000-0000-000000000002';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN RAISE EXCEPTION 'photobooth staff could not feature a photo'; END IF;
  DELETE FROM public.photobooth_gallery WHERE id = '43200000-0000-0000-0000-000000000002';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN RAISE EXCEPTION 'photobooth staff could not delete a photo'; END IF;

  -- Concerns and conversations: the owner and officers/DevCom Head read them; nobody else does.
  FOREACH v_actor IN ARRAY ARRAY['43000000-0000-0000-0000-000000000006', '43000000-0000-0000-0000-000000000002', '43000000-0000-0000-0000-000000000001'] LOOP
    PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', v_actor)::text, true);
    IF NOT EXISTS (SELECT 1 FROM public.concerns WHERE id = '43300000-0000-0000-0000-000000000001')
       OR NOT EXISTS (SELECT 1 FROM public.conversations WHERE profile_id = '43000000-0000-0000-0000-000000000006') THEN
      RAISE EXCEPTION '% could not read the student''s concern or conversation', v_actor;
    END IF;
  END LOOP;
  FOREACH v_actor IN ARRAY ARRAY['43000000-0000-0000-0000-000000000007', '43000000-0000-0000-0000-000000000003'] LOOP
    PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', v_actor)::text, true);
    IF EXISTS (SELECT 1 FROM public.concerns WHERE id = '43300000-0000-0000-0000-000000000001')
       OR EXISTS (SELECT 1 FROM public.conversations WHERE profile_id = '43000000-0000-0000-0000-000000000006') THEN
      RAISE EXCEPTION '% read someone else''s concern or conversation', v_actor;
    END IF;
  END LOOP;

  -- Signed-in callers still get their own role.
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '43000000-0000-0000-0000-000000000004')::text, true);
  IF public.get_user_role() IS DISTINCT FROM 'comm_registration' THEN
    RAISE EXCEPTION 'get_user_role() returned % for a registration committee member', public.get_user_role();
  END IF;
END;
$signed_in$;
RESET ROLE;

ROLLBACK;
