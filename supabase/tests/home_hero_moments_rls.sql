\set ON_ERROR_STOP on

-- Home hero moments: everyone reads the four slots; only the DevCom Head and the Content
-- Committee edit them; nobody inserts or deletes; audit columns are set by the database;
-- image URLs are limited to the site's own photographs and the media pipeline's folder.

BEGIN;

INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) VALUES
  ('00000000-0000-0000-0000-000000000000', '40000000-0000-0000-0000-000000000001',
   'authenticated', 'authenticated', 'hero-head-test@umak.edu.ph', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '40000000-0000-0000-0000-000000000002',
   'authenticated', 'authenticated', 'hero-content-test@umak.edu.ph', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '40000000-0000-0000-0000-000000000003',
   'authenticated', 'authenticated', 'hero-officer-test@umak.edu.ph', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '40000000-0000-0000-0000-000000000004',
   'authenticated', 'authenticated', 'hero-student-test@umak.edu.ph', '', now(), '{}', '{}', now(), now());

UPDATE public.profiles SET role = 'devcom_head', status = 'approved' WHERE id = '40000000-0000-0000-0000-000000000001';
UPDATE public.profiles SET role = 'comm_content', status = 'approved' WHERE id = '40000000-0000-0000-0000-000000000002';
UPDATE public.profiles SET role = 'officer', status = 'approved' WHERE id = '40000000-0000-0000-0000-000000000003';
UPDATE public.profiles SET role = 'student', status = 'approved' WHERE id = '40000000-0000-0000-0000-000000000004';

-- Anonymous visitors: read all four, change nothing.
SET LOCAL ROLE anon;
SET LOCAL request.jwt.claims = '{"role":"anon"}';

DO $anon$
DECLARE
  v_count integer;
  v_rows integer;
BEGIN
  SELECT count(*) INTO v_count FROM public.home_hero_moments;
  IF v_count <> 4 THEN
    RAISE EXCEPTION 'anon should read the 4 hero moments, read %', v_count;
  END IF;

  BEGIN
    UPDATE public.home_hero_moments SET title = 'Anon edit' WHERE slot = 1;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows <> 0 THEN RAISE EXCEPTION 'anon UPDATE of a hero moment was allowed'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    DELETE FROM public.home_hero_moments WHERE slot = 1;
    RAISE EXCEPTION 'anon DELETE of a hero moment was allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$anon$;

RESET ROLE;

DO $staff$
DECLARE
  v_rows integer;
  v_title text;
  v_updated_by uuid;
BEGIN
  SET LOCAL ROLE authenticated;

  -- A student and an officer outside the content committee cannot edit.
  PERFORM set_config('request.jwt.claims', json_build_object(
    'role', 'authenticated', 'sub', '40000000-0000-0000-0000-000000000004')::text, true);
  UPDATE public.home_hero_moments SET title = 'Student edit' WHERE slot = 1;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN RAISE EXCEPTION 'a student edited a hero moment'; END IF;

  PERFORM set_config('request.jwt.claims', json_build_object(
    'role', 'authenticated', 'sub', '40000000-0000-0000-0000-000000000003')::text, true);
  UPDATE public.home_hero_moments SET title = 'Officer edit' WHERE slot = 1;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN RAISE EXCEPTION 'an officer outside content edited a hero moment'; END IF;

  -- The Content Committee edits a moment; the audit columns are filled by the database.
  PERFORM set_config('request.jwt.claims', json_build_object(
    'role', 'authenticated', 'sub', '40000000-0000-0000-0000-000000000002')::text, true);
  UPDATE public.home_hero_moments
  SET title = 'Content edit', location = 'UMak Auditorium', taken_on = DATE '2026-11-20'
  WHERE slot = 3;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN RAISE EXCEPTION 'the content committee could not edit a hero moment'; END IF;
  SELECT title, updated_by INTO v_title, v_updated_by FROM public.home_hero_moments WHERE slot = 3;
  IF v_title <> 'Content edit' OR v_updated_by <> '40000000-0000-0000-0000-000000000002' THEN
    RAISE EXCEPTION 'hero moment edit or its audit columns were not recorded';
  END IF;

  -- The DevCom Head edits too, and may point a slot at an uploaded image in home-moments.
  PERFORM set_config('request.jwt.claims', json_build_object(
    'role', 'authenticated', 'sub', '40000000-0000-0000-0000-000000000001')::text, true);
  UPDATE public.home_hero_moments
  SET image_url = 'https://abcdefgh.supabase.co/storage/v1/object/public/banners/home-moments/v2/3f0e/main.webp'
  WHERE slot = 2;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN RAISE EXCEPTION 'the DevCom Head could not edit a hero moment'; END IF;

  -- No arbitrary external image.
  BEGIN
    UPDATE public.home_hero_moments SET image_url = 'https://evil.example/tracker.webp' WHERE slot = 2;
    RAISE EXCEPTION 'an external image URL was accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  -- The slot number and audit columns are not client-editable.
  BEGIN
    UPDATE public.home_hero_moments SET slot = 4 WHERE slot = 1;
    RAISE EXCEPTION 'a hero moment slot number was changed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    UPDATE public.home_hero_moments SET updated_by = NULL WHERE slot = 1;
    RAISE EXCEPTION 'a hero moment audit column was written by a client';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Even staff cannot add or remove slots.
  BEGIN
    INSERT INTO public.home_hero_moments (slot, title, event_name, image_url, image_thumb_url, image_alt)
    VALUES (4, 'x', 'x', '/images/moments/x.webp', '/images/home/x.webp', 'x');
    RAISE EXCEPTION 'staff INSERT of a hero moment was allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    DELETE FROM public.home_hero_moments WHERE slot = 4;
    RAISE EXCEPTION 'staff DELETE of a hero moment was allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$staff$;

ROLLBACK;
