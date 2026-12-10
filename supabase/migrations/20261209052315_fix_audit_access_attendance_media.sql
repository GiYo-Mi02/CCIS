BEGIN;

-- An ineligible caller has no application role. The non-NULL result also makes
-- legacy negative role checks deny access under PostgreSQL three-valued logic.
CREATE OR REPLACE FUNCTION public.get_user_role()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce((SELECT p.role FROM public.profiles AS p
    WHERE p.id = auth.uid() AND p.status = 'approved'
      AND NOT (p.banned AND (p.banned_until IS NULL OR p.banned_until > now()))), '');
$$;

CREATE OR REPLACE FUNCTION public.update_student_profile(
  p_full_name TEXT DEFAULT NULL,
  p_avatar_url TEXT DEFAULT NULL,
  p_student_number TEXT DEFAULT NULL,
  p_year_level SMALLINT DEFAULT NULL,
  p_program TEXT DEFAULT NULL,
  p_section TEXT DEFAULT NULL,
  p_contact_number TEXT DEFAULT NULL,
  p_clear_avatar_url BOOLEAN DEFAULT false,
  p_clear_contact_number BOOLEAN DEFAULT false
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_profile public.profiles;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  PERFORM internal.enforce_rate_limit('profile_update', auth.uid()::TEXT, 20, 3600);

  SELECT * INTO STRICT v_profile FROM public.profiles WHERE id = auth.uid() FOR UPDATE;
  IF v_profile.banned AND (v_profile.banned_until IS NULL OR v_profile.banned_until > now()) THEN
    RAISE EXCEPTION 'ACCOUNT_BANNED';
  END IF;
  IF v_profile.profile_complete AND (p_full_name IS NOT NULL OR p_student_number IS NOT NULL
     OR p_year_level IS NOT NULL OR p_program IS NOT NULL OR p_section IS NOT NULL
     OR p_contact_number IS NOT NULL OR p_clear_contact_number) THEN
    RAISE EXCEPTION 'PROFILE_LOCKED';
  END IF;

  UPDATE public.profiles
  SET
    full_name = COALESCE(NULLIF(btrim(p_full_name), ''), full_name),
    avatar_url = CASE WHEN p_clear_avatar_url THEN NULL ELSE COALESCE(p_avatar_url, avatar_url) END,
    student_number = COALESCE(NULLIF(btrim(p_student_number), ''), student_number),
    year_level = COALESCE(p_year_level, year_level),
    program = COALESCE(NULLIF(btrim(p_program), ''), program),
    section = COALESCE(NULLIF(btrim(p_section), ''), section),
    contact_number = CASE WHEN p_clear_contact_number THEN NULL ELSE COALESCE(p_contact_number, contact_number) END,
    profile_complete = profile_complete OR
      (p_student_number IS NOT NULL AND p_year_level IS NOT NULL AND p_program IS NOT NULL AND p_section IS NOT NULL),
    updated_at = now()
  WHERE id = auth.uid()
  RETURNING * INTO v_profile;

  IF NOT FOUND THEN RAISE EXCEPTION 'Profile not found'; END IF;
  RETURN v_profile;
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_profile_for_verification(
  p_student_number TEXT,
  p_year_level SMALLINT,
  p_program TEXT,
  p_section TEXT,
  p_contact_number TEXT DEFAULT NULL
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_profile public.profiles;
  v_submission_key TEXT;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  PERFORM internal.enforce_rate_limit('verification_submit', auth.uid()::TEXT, 3, 3600);

  SELECT * INTO STRICT v_profile FROM public.profiles WHERE id = auth.uid() FOR UPDATE;
  IF v_profile.status = 'approved' AND v_profile.profile_complete THEN RAISE EXCEPTION 'PROFILE_LOCKED'; END IF;
  IF v_profile.status = 'pending'
     AND v_profile.profile_complete
     AND v_profile.submitted_at IS NOT NULL THEN
    RETURN v_profile;
  END IF;
  IF NOT internal.is_allowed_identity(v_profile.email) THEN RAISE EXCEPTION 'INSTITUTIONAL_EMAIL_REQUIRED'; END IF;
  IF v_profile.privacy_agreed_at IS NULL THEN RAISE EXCEPTION 'PRIVACY_CONSENT_REQUIRED'; END IF;
  IF v_profile.banned AND (v_profile.banned_until IS NULL OR v_profile.banned_until > now()) THEN
    RAISE EXCEPTION 'ACCOUNT_BANNED';
  END IF;
  IF NULLIF(btrim(p_student_number), '') IS NULL
     OR p_year_level IS NULL OR p_year_level < 1 OR p_year_level > 6
     OR NULLIF(btrim(p_program), '') IS NULL
     OR NULLIF(btrim(p_section), '') IS NULL THEN
    RAISE EXCEPTION 'INCOMPLETE_PROFILE';
  END IF;

  UPDATE public.profiles
  SET student_number = btrim(p_student_number),
      year_level = p_year_level,
      program = btrim(p_program),
      section = btrim(p_section),
      contact_number = NULLIF(btrim(p_contact_number), ''),
      status = 'pending',
      profile_complete = true,
      submitted_at = now(),
      approved_at = NULL,
      approved_by = NULL,
      rejection_reason = NULL,
      updated_at = now()
  WHERE id = auth.uid()
  RETURNING * INTO v_profile;

  v_submission_key := v_profile.id::TEXT || ':' || floor(extract(epoch FROM v_profile.submitted_at))::BIGINT::TEXT;
  PERFORM internal.enqueue_verification_emails(v_profile.id, v_submission_key);
  RETURN v_profile;
END;
$$;

CREATE OR REPLACE FUNCTION public.lookup_attendance_profile(p_identifier TEXT)
RETURNS TABLE (
  id UUID,
  student_number TEXT,
  full_name TEXT,
  program TEXT,
  section TEXT,
  status TEXT,
  banned BOOLEAN,
  attendance_qr_code TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF public.get_user_role() NOT IN ('devcom_head', 'comm_registration') THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;

  RETURN QUERY
  SELECT p.id, p.student_number, p.full_name, p.program, p.section,
    p.status, (p.banned AND (p.banned_until IS NULL OR p.banned_until > now())), NULL::text
  FROM public.profiles AS p
  WHERE p.attendance_qr_code = NULLIF(btrim(p_identifier), '');
END;
$$;

CREATE OR REPLACE FUNCTION public.check_in_event_registration(p_registration_id UUID)
RETURNS TABLE (
  id UUID,
  status TEXT,
  attended_at TIMESTAMPTZ,
  attendance_origin TEXT,
  event_title TEXT,
  full_name TEXT,
  student_number TEXT,
  program TEXT,
  section TEXT,
  was_already_attended BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_registration public.event_registrations%ROWTYPE;
BEGIN
  IF public.get_user_role() NOT IN ('devcom_head', 'comm_registration') THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;

  PERFORM internal.enforce_rate_limit('attendance_scan', auth.uid()::TEXT, 180, 60);

  SELECT * INTO v_registration
  FROM public.event_registrations
  WHERE event_registrations.id = p_registration_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'REGISTRATION_NOT_FOUND';
  END IF;

  IF v_registration.status = 'cancelled' THEN RAISE EXCEPTION 'REGISTRATION_CANCELLED'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = v_registration.profile_id AND p.status = 'approved'
    AND NOT (p.banned AND (p.banned_until IS NULL OR p.banned_until > now()))) THEN
    RAISE EXCEPTION 'INACTIVE_REGISTRANT';
  END IF;
  IF v_registration.status = 'attended' THEN
    RETURN QUERY
    SELECT
      v_registration.id,
      v_registration.status,
      v_registration.attended_at,
      v_registration.attendance_origin,
      events.title,
      profiles.full_name,
      profiles.student_number,
      profiles.program,
      profiles.section,
      true
    FROM public.events
    JOIN public.profiles ON profiles.id = v_registration.profile_id
    WHERE events.id = v_registration.event_id;
    RETURN;
  END IF;

  UPDATE public.event_registrations
  SET status = 'attended', attended_at = now()
  WHERE event_registrations.id = v_registration.id
  RETURNING * INTO v_registration;

  RETURN QUERY
  SELECT
    v_registration.id,
    v_registration.status,
    v_registration.attended_at,
    v_registration.attendance_origin,
    events.title,
    profiles.full_name,
    profiles.student_number,
    profiles.program,
    profiles.section,
    false
  FROM public.events
  JOIN public.profiles ON profiles.id = v_registration.profile_id
  WHERE events.id = v_registration.event_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.check_in_audience(p_event_id UUID, p_attendance_token TEXT)
RETURNS TABLE (
  registration_id UUID,
  profile_id UUID,
  was_already_attended BOOLEAN,
  attended_at TIMESTAMPTZ,
  is_event_registrant BOOLEAN,
  attendance_origin TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_profile_id UUID;
  v_registration public.event_registrations%ROWTYPE;
  v_was_registered BOOLEAN := false;
BEGIN
  IF public.get_user_role() NOT IN ('devcom_head', 'comm_registration') THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;
  PERFORM internal.enforce_rate_limit('attendance_scan', auth.uid()::TEXT, 180, 60);
  IF NULLIF(btrim(p_attendance_token), '') IS NULL THEN
    RAISE EXCEPTION 'ATTENDANCE_TOKEN_REQUIRED';
  END IF;

  PERFORM 1 FROM public.events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'EVENT_NOT_FOUND'; END IF;

  SELECT id INTO STRICT v_profile_id
  FROM public.profiles
  WHERE attendance_qr_code = btrim(p_attendance_token)
    AND status = 'approved'
    AND NOT (banned AND (banned_until IS NULL OR banned_until > now()));

  SELECT * INTO v_registration
  FROM public.event_registrations
  WHERE event_id = p_event_id
    AND event_registrations.profile_id = v_profile_id
  FOR UPDATE;

  IF FOUND AND v_registration.status = 'cancelled' THEN RAISE EXCEPTION 'REGISTRATION_CANCELLED'; END IF;
  v_was_registered := FOUND AND v_registration.attendance_origin = 'registered';

  IF FOUND AND v_registration.status = 'attended' THEN
    RETURN QUERY SELECT
      v_registration.id,
      v_profile_id,
      true,
      COALESCE(v_registration.attended_at, v_registration.registered_at),
      v_was_registered,
      v_registration.attendance_origin;
    RETURN;
  END IF;

  IF FOUND THEN
    UPDATE public.event_registrations
    SET status = 'attended', attended_at = now()
    WHERE id = v_registration.id
    RETURNING * INTO v_registration;
  ELSE
    INSERT INTO public.event_registrations (
      event_id, profile_id, status, registered_at, attended_at, attendance_origin
    ) VALUES (
      p_event_id, v_profile_id, 'attended', now(), now(), 'walk_in'
    ) RETURNING * INTO v_registration;
  END IF;

  RETURN QUERY SELECT
    v_registration.id,
    v_profile_id,
    false,
    v_registration.attended_at,
    v_was_registered,
    v_registration.attendance_origin;
END;
$$;

ALTER TABLE public.showcase_media ADD COLUMN cleanup_started_at timestamptz,
  ADD CONSTRAINT showcase_media_cleanup_unattached CHECK (cleanup_started_at IS NULL OR post_id IS NULL);

-- Reserve decoding and storage capacity even for files which ultimately fail validation.
CREATE TABLE internal.showcase_upload_reservations (
  folder uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '10 minutes')
);
CREATE INDEX showcase_upload_reservations_expiry ON internal.showcase_upload_reservations(expires_at);
ALTER TABLE internal.showcase_upload_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON internal.showcase_upload_reservations FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.reserve_showcase_upload() RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE reserved uuid;
BEGIN
  PERFORM internal.showcase_assert_author();
  PERFORM internal.enforce_rate_limit('showcase_media_upload', auth.uid()::text, 20, 86400);
  DELETE FROM internal.showcase_upload_reservations WHERE expires_at < now();
  INSERT INTO internal.showcase_upload_reservations(profile_id) VALUES (auth.uid()) RETURNING folder INTO reserved;
  RETURN reserved;
END;
$$;
REVOKE ALL ON FUNCTION public.reserve_showcase_upload() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reserve_showcase_upload() TO authenticated;

CREATE OR REPLACE FUNCTION public.register_showcase_media(
  p_object_key text,
  p_thumb_key text,
  p_width integer,
  p_height integer,
  p_bytes integer,
  p_thumb_bytes integer
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id uuid;
BEGIN
  PERFORM internal.showcase_assert_author();
  DELETE FROM internal.showcase_upload_reservations AS r
  WHERE r.profile_id = auth.uid() AND r.folder::text = split_part(p_object_key, '/', 2)
    AND r.expires_at >= now();
  IF NOT FOUND THEN
    -- Older upload clients register directly and use the same quota.
    PERFORM internal.enforce_rate_limit('showcase_media_upload', auth.uid()::text, 20, 86400);
  END IF;

  INSERT INTO public.showcase_media (profile_id, object_key, thumb_key, width, height, bytes, thumb_bytes)
  VALUES (auth.uid(), p_object_key, p_thumb_key, p_width, p_height, p_bytes, p_thumb_bytes)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION internal.showcase_attach_media(p_post_id uuid, p_media_ids uuid[], p_alts text[])
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_ids uuid[] := COALESCE(p_media_ids, '{}');
  v_usable integer;
BEGIN
  IF cardinality(v_ids) > 4 THEN RAISE EXCEPTION 'SHOWCASE_TOO_MANY_PHOTOS'; END IF;
  IF cardinality(v_ids) <> (SELECT count(DISTINCT id) FROM unnest(v_ids) AS id) THEN
    RAISE EXCEPTION 'SHOWCASE_MEDIA_INVALID';
  END IF;
  IF cardinality(COALESCE(p_alts, '{}')) > cardinality(v_ids)
     OR EXISTS (SELECT 1 FROM unnest(COALESCE(p_alts, '{}')) AS alt WHERE char_length(alt) > 200) THEN
    RAISE EXCEPTION 'SHOWCASE_MEDIA_INVALID';
  END IF;

  -- Every photo must belong to the caller and be free, or already be on this same post.
  SELECT count(*) INTO v_usable
  FROM (
    SELECT id FROM public.showcase_media
    WHERE cleanup_started_at IS NULL AND id = ANY (v_ids) AND profile_id = auth.uid()
      AND (post_id IS NULL OR post_id = p_post_id)
    ORDER BY id FOR UPDATE
  ) AS locked;
  IF v_usable <> cardinality(v_ids) THEN RAISE EXCEPTION 'SHOWCASE_MEDIA_INVALID'; END IF;

  -- Free the slots first so the (post_id, position) uniqueness never trips mid-way.
  UPDATE public.showcase_media SET post_id = NULL, position = NULL WHERE post_id = p_post_id;

  UPDATE public.showcase_media AS media
  SET post_id = p_post_id,
      position = (picked.ordinality - 1)::smallint,
      alt_text = NULLIF(btrim(COALESCE(p_alts[picked.ordinality], '')), '')
  FROM unnest(v_ids) WITH ORDINALITY AS picked(id, ordinality)
  WHERE media.id = picked.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.discard_showcase_media(p_media_id uuid)
RETURNS TABLE (object_key text, thumb_key text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  RETURN QUERY
  DELETE FROM public.showcase_media AS media
  WHERE media.id = p_media_id
    AND media.profile_id = auth.uid()
    AND media.post_id IS NULL AND media.cleanup_started_at IS NULL
  RETURNING media.object_key, media.thumb_key;
END;
$$;

CREATE OR REPLACE FUNCTION public.showcase_sweep_candidates(p_limit integer DEFAULT 200)
RETURNS TABLE (id uuid, object_key text, thumb_key text)
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  DELETE FROM public.showcase_posts AS post
  WHERE post.status = 'rejected' AND post.reviewed_at < now() - interval '30 days';

  RETURN QUERY
  WITH candidates AS (
    SELECT m.id FROM public.showcase_media AS m
    WHERE m.post_id IS NULL AND m.created_at < now() - interval '24 hours'
      AND (m.cleanup_started_at IS NULL OR m.cleanup_started_at < now() - interval '1 hour')
    ORDER BY m.created_at, m.id LIMIT LEAST(GREATEST(COALESCE(p_limit, 200), 1), 1000)
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.showcase_media AS m SET cleanup_started_at = now()
  FROM candidates c WHERE m.id = c.id
  RETURNING m.id, m.object_key, m.thumb_key;
END;
$$;

CREATE OR REPLACE FUNCTION public.showcase_forget_media(p_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_rows integer;
BEGIN
  DELETE FROM public.showcase_media WHERE id = ANY (COALESCE(p_ids, '{}')) AND cleanup_started_at IS NOT NULL AND post_id IS NULL;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows;
END;
$$;

CREATE OR REPLACE FUNCTION public.check_in_registration(p_registration_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_registration public.event_registrations%ROWTYPE;
  v_already_attended BOOLEAN;
  v_result JSONB;
BEGIN
  IF public.get_user_role() NOT IN ('devcom_head', 'comm_registration') THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;
  SELECT c.was_already_attended INTO STRICT v_already_attended
  FROM public.check_in_event_registration(p_registration_id) AS c;
  SELECT * INTO STRICT v_registration FROM public.event_registrations WHERE id = p_registration_id;

  SELECT jsonb_build_object(
    'id', v_registration.id,
    'event_id', v_registration.event_id,
    'profile_id', v_registration.profile_id,
    'status', v_registration.status,
    'registered_at', v_registration.registered_at,
    'attended_at', v_registration.attended_at,
    'attendance_origin', v_registration.attendance_origin,
    'was_already_attended', v_already_attended,
    'profiles', jsonb_build_object(
      'full_name', profile.full_name,
      'student_number', profile.student_number,
      'program', profile.program,
      'section', profile.section
    ),
    'events', jsonb_build_object('title', event.title)
  )
  INTO v_result
  FROM public.profiles AS profile
  JOIN public.events AS event ON event.id = v_registration.event_id
  WHERE profile.id = v_registration.profile_id;

  RETURN v_result;
EXCEPTION
  WHEN no_data_found THEN
    RAISE EXCEPTION 'TICKET_NOT_FOUND';
END;
$$;

COMMIT;
