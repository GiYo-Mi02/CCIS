\set ON_ERROR_STOP on

-- Site season: everyone reads the one row; only the DevCom Head changes the season; nobody
-- inserts or deletes; the season is limited to the known values; audit columns are set by the
-- database.

BEGIN;

INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) VALUES
  ('00000000-0000-0000-0000-000000000000', '41000000-0000-0000-0000-000000000001',
   'authenticated', 'authenticated', 'season-head-test@umak.edu.ph', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '41000000-0000-0000-0000-000000000002',
   'authenticated', 'authenticated', 'season-content-test@umak.edu.ph', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '41000000-0000-0000-0000-000000000003',
   'authenticated', 'authenticated', 'season-officer-test@umak.edu.ph', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '41000000-0000-0000-0000-000000000004',
   'authenticated', 'authenticated', 'season-student-test@umak.edu.ph', '', now(), '{}', '{}', now(), now());

UPDATE public.profiles SET role = 'devcom_head', status = 'approved' WHERE id = '41000000-0000-0000-0000-000000000001';
UPDATE public.profiles SET role = 'comm_content', status = 'approved' WHERE id = '41000000-0000-0000-0000-000000000002';
UPDATE public.profiles SET role = 'officer', status = 'approved' WHERE id = '41000000-0000-0000-0000-000000000003';
UPDATE public.profiles SET role = 'student', status = 'approved' WHERE id = '41000000-0000-0000-0000-000000000004';

-- The seeded row exists and starts on 'auto'.
DO $seed$
BEGIN
  IF (SELECT count(*) FROM public.site_season_settings) <> 1 THEN
    RAISE EXCEPTION 'site_season_settings should hold exactly one row';
  END IF;
  IF (SELECT season FROM public.site_season_settings WHERE id = 1) <> 'auto' THEN
    RAISE EXCEPTION 'site_season_settings should be seeded with auto';
  END IF;
END;
$seed$;

-- Anonymous visitors: read the season, change nothing.
SET LOCAL ROLE anon;
SET LOCAL request.jwt.claims = '{"role":"anon"}';

DO $anon$
DECLARE
  v_season text;
  v_rows integer;
BEGIN
  SELECT season INTO v_season FROM public.site_season_settings WHERE id = 1;
  IF v_season IS NULL THEN
    RAISE EXCEPTION 'anon should read the site season';
  END IF;

  BEGIN
    UPDATE public.site_season_settings SET season = 'off' WHERE id = 1;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows <> 0 THEN RAISE EXCEPTION 'anon UPDATE of the site season was allowed'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    DELETE FROM public.site_season_settings WHERE id = 1;
    RAISE EXCEPTION 'anon DELETE of the site season was allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$anon$;

RESET ROLE;

DO $staff$
DECLARE
  v_rows integer;
  v_season text;
  v_updated_by uuid;
BEGIN
  SET LOCAL ROLE authenticated;

  -- A student, an officer and the Content Committee all read it but cannot change it.
  PERFORM set_config('request.jwt.claims', json_build_object(
    'role', 'authenticated', 'sub', '41000000-0000-0000-0000-000000000004')::text, true);
  IF (SELECT count(*) FROM public.site_season_settings) <> 1 THEN
    RAISE EXCEPTION 'a student should read the site season';
  END IF;
  UPDATE public.site_season_settings SET season = 'summer' WHERE id = 1;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN RAISE EXCEPTION 'a student changed the site season'; END IF;

  PERFORM set_config('request.jwt.claims', json_build_object(
    'role', 'authenticated', 'sub', '41000000-0000-0000-0000-000000000003')::text, true);
  UPDATE public.site_season_settings SET season = 'summer' WHERE id = 1;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN RAISE EXCEPTION 'an officer changed the site season'; END IF;

  PERFORM set_config('request.jwt.claims', json_build_object(
    'role', 'authenticated', 'sub', '41000000-0000-0000-0000-000000000002')::text, true);
  UPDATE public.site_season_settings SET season = 'summer' WHERE id = 1;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN RAISE EXCEPTION 'the content committee changed the site season'; END IF;

  -- The DevCom Head changes it; the audit columns are filled by the database.
  PERFORM set_config('request.jwt.claims', json_build_object(
    'role', 'authenticated', 'sub', '41000000-0000-0000-0000-000000000001')::text, true);
  UPDATE public.site_season_settings SET season = 'winter' WHERE id = 1;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 THEN RAISE EXCEPTION 'the DevCom Head could not change the site season'; END IF;
  SELECT season, updated_by INTO v_season, v_updated_by FROM public.site_season_settings WHERE id = 1;
  IF v_season <> 'winter' OR v_updated_by <> '41000000-0000-0000-0000-000000000001' THEN
    RAISE EXCEPTION 'the site season or its audit columns were not recorded';
  END IF;

  -- Only the known seasons are accepted.
  BEGIN
    UPDATE public.site_season_settings SET season = 'monsoon' WHERE id = 1;
    RAISE EXCEPTION 'an unknown season was accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  -- The id and the audit columns are not client-editable.
  BEGIN
    UPDATE public.site_season_settings SET id = 2 WHERE id = 1;
    RAISE EXCEPTION 'the site season id was changed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    UPDATE public.site_season_settings SET updated_by = NULL WHERE id = 1;
    RAISE EXCEPTION 'a site season audit column was written by a client';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Even the DevCom Head cannot add or remove the row.
  BEGIN
    INSERT INTO public.site_season_settings (id, season) VALUES (2, 'fall');
    RAISE EXCEPTION 'INSERT of a site season row was allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    DELETE FROM public.site_season_settings WHERE id = 1;
    RAISE EXCEPTION 'DELETE of the site season row was allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$staff$;

ROLLBACK;
