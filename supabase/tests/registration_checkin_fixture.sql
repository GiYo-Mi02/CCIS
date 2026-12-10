BEGIN;

DELETE FROM internal.email_outbox
WHERE source_id = '00000000-0000-0000-0000-000000000003';
DELETE FROM public.events
WHERE id = '00000000-0000-0000-0000-000000000003';
DELETE FROM auth.users
WHERE id IN ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002');

INSERT INTO auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) VALUES
  ('00000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'registration-admin@umak.edu.ph', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('00000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated', 'registration-student@umak.edu.ph', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now());

UPDATE public.profiles
SET role = 'comm_registration', status = 'approved'
WHERE id = '00000000-0000-0000-0000-000000000001';

UPDATE public.profiles
SET status = 'approved'
WHERE id = '00000000-0000-0000-0000-000000000002';

INSERT INTO public.events (id, title, event_date)
VALUES ('00000000-0000-0000-0000-000000000003', 'Registration check-in contract', current_date);

INSERT INTO public.event_registrations (id, event_id, profile_id)
VALUES (
  '00000000-0000-0000-0000-000000000004',
  '00000000-0000-0000-0000-000000000003',
  '00000000-0000-0000-0000-000000000002'
);

-- Check cancellation before releasing the confirmed fixture to the two scanners.
SAVEPOINT before_cancel;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000002"}',true);
DO $rotate$
DECLARE old_pass text; new_pass text;
BEGIN
  SELECT attendance_qr_code INTO STRICT old_pass FROM public.issue_attendance_pass(false);
  SELECT attendance_qr_code INTO STRICT new_pass FROM public.issue_attendance_pass(true);
  PERFORM set_config('request.jwt.claims','{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000001"}',true);
  IF EXISTS (SELECT 1 FROM public.lookup_attendance_profile(old_pass))
     OR EXISTS (SELECT 1 FROM public.lookup_attendance_profile('00000000-0000-0000-0000-000000000002'))
     OR NOT EXISTS (SELECT 1 FROM public.lookup_attendance_profile(new_pass) WHERE attendance_qr_code IS NULL) THEN
    RAISE EXCEPTION 'pass rotation or identifier separation failed';
  END IF;
END;
$rotate$;
RESET ROLE;
UPDATE public.event_registrations SET status = 'cancelled' WHERE id = '00000000-0000-0000-0000-000000000004';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"00000000-0000-0000-0000-000000000001"}',true);
DO $cancelled$
BEGIN
  PERFORM public.check_in_event_registration('00000000-0000-0000-0000-000000000004');
  RAISE EXCEPTION 'cancelled registration was accepted';
EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'REGISTRATION_CANCELLED' THEN RAISE; END IF;
END;
$cancelled$;
ROLLBACK TO SAVEPOINT before_cancel;
COMMIT;
