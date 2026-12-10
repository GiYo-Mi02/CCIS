-- Admin redesign, stage 3: custom registration forms, anonymous evaluations, registrants and the scanner.
--
-- Rollback (forward-only; run as a new migration):
--   * DROP FUNCTION the functions created in sections 3 to 6 (register_for_event: see below);
--   * register_for_event(uuid, uuid): recreate it from 20260824122000 after dropping the new one;
--   * queue_event_emails_fn(): recreate it without the two conditions, then
--     ALTER TABLE public.events DROP COLUMN email_subscribers;
--   * DROP TABLE public.event_form_files, public.event_form_responses, public.event_evaluation_receipts,
--     internal.event_evaluation_answers, public.event_forms (this removes every form and its answers;
--     uploaded files stay in R2 under event-forms/ and can be deleted there).
-- The older list_registration_admin_rows, lookup_* and check_in_* functions are untouched.

-- ---------------------------------------------------------------------------------------------------
-- 1. Choosing whether a new event is emailed to everyone who subscribed
-- ---------------------------------------------------------------------------------------------------
ALTER TABLE public.events ADD COLUMN email_subscribers boolean NOT NULL DEFAULT true;
COMMENT ON COLUMN public.events.email_subscribers IS 'Whether subscribers were emailed when the event was added. Changing it later sends nothing.';

CREATE FUNCTION internal.manila_today() RETURNS date LANGUAGE sql STABLE SET search_path = ''
AS $$ SELECT (now() AT TIME ZONE 'Asia/Manila')::date $$;

CREATE OR REPLACE FUNCTION public.queue_event_emails_fn() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  -- An event typed in afterwards, for the record, is not news.
  IF NEW.email_subscribers AND NEW.event_date >= internal.manila_today() THEN
    INSERT INTO internal.email_outbox (event_type, source_id)
    VALUES ('event_created', NEW.id)
    ON CONFLICT (event_type, source_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------------------------------
-- 2. Tables
-- ---------------------------------------------------------------------------------------------------
CREATE TABLE public.event_forms (
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('registration', 'evaluation')),
  is_open boolean NOT NULL DEFAULT false,
  intro text NOT NULL DEFAULT '' CHECK (char_length(intro) <= 1000),
  questions jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, kind)
);
COMMENT ON TABLE public.event_forms IS 'The questions of an event: asked when a student registers, or afterwards as an evaluation. Written by save_event_form() only.';

CREATE TABLE public.event_form_responses (
  registration_id uuid PRIMARY KEY REFERENCES public.event_registrations(id) ON DELETE CASCADE,
  answers jsonb NOT NULL,
  submitted_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.event_form_responses IS 'A student''s registration answers, by question id. Written by register_for_event() only.';

CREATE TABLE public.event_form_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- These become NULL when their row goes away, so the daily clean-up still finds the stored file.
  event_id uuid REFERENCES public.events(id) ON DELETE SET NULL,
  profile_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  registration_id uuid REFERENCES public.event_registrations(id) ON DELETE SET NULL,
  question_id text NOT NULL,
  object_key text NOT NULL UNIQUE CHECK (object_key ~ '^event-forms/[0-9a-f-]{36}\.(pdf|webp)$'),
  file_name text NOT NULL CHECK (char_length(file_name) BETWEEN 1 AND 150),
  content_type text NOT NULL CHECK (content_type IN ('application/pdf', 'image/webp')),
  bytes integer NOT NULL CHECK (bytes BETWEEN 1 AND 4194304),
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.event_form_files IS 'Files students attached to a registration form. The files are in the private R2 bucket. registration_id is NULL until the form is sent.';
CREATE INDEX event_form_files_event_idx ON public.event_form_files (event_id);
CREATE INDEX event_form_files_profile_idx ON public.event_form_files (profile_id);
CREATE INDEX event_form_files_registration_idx ON public.event_form_files (registration_id);

-- Who answered an evaluation is kept apart from what they answered: no time, no shared id.
CREATE TABLE public.event_evaluation_receipts (
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  PRIMARY KEY (event_id, profile_id)
);
COMMENT ON TABLE public.event_evaluation_receipts IS 'Who has answered an event''s evaluation, so each student answers once. Holds no answer.';
CREATE INDEX event_evaluation_receipts_profile_idx ON public.event_evaluation_receipts (profile_id);

CREATE TABLE internal.event_evaluation_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  answers jsonb NOT NULL
);
COMMENT ON TABLE internal.event_evaluation_answers IS 'Anonymous evaluation answers. Never store who or when here.';
CREATE INDEX event_evaluation_answers_event_idx ON internal.event_evaluation_answers (event_id);
ALTER TABLE internal.event_evaluation_answers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON internal.event_evaluation_answers FROM PUBLIC, anon, authenticated;

DO $tables$
DECLARE
  v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['event_forms', 'event_form_responses', 'event_form_files', 'event_evaluation_receipts'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_table);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', v_table);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', v_table);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', v_table);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', v_table);
  END LOOP;
END;
$tables$;

CREATE POLICY event_forms_read ON public.event_forms FOR SELECT TO authenticated
  USING (is_open OR (SELECT public.get_user_role()) IN ('devcom_head', 'comm_content', 'comm_registration'));
-- event_registrations already shows a row only to its owner, the DevCom Head and Registration.
CREATE POLICY event_form_responses_read ON public.event_form_responses FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.event_registrations AS registration WHERE registration.id = registration_id));
CREATE POLICY event_form_files_read ON public.event_form_files FOR SELECT TO authenticated
  USING (profile_id = (SELECT auth.uid()) OR (SELECT public.get_user_role()) IN ('devcom_head', 'comm_registration'));
CREATE POLICY event_evaluation_receipts_own_read ON public.event_evaluation_receipts FOR SELECT TO authenticated
  USING (profile_id = (SELECT auth.uid()));

-- ---------------------------------------------------------------------------------------------------
-- 3. Forms
-- A question: {id, type, label, help?, required?, options?, rows?, columns?, min?, max?, archived?}.
-- Answers: {question id: value}. Choices are stored as the text the student saw.
-- ---------------------------------------------------------------------------------------------------
-- A list of different, non-empty texts.
CREATE FUNCTION internal.is_text_list(p_list jsonb, p_min integer, p_max integer) RETURNS boolean
  LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$
  SELECT CASE WHEN jsonb_typeof(p_list) IS DISTINCT FROM 'array' THEN false ELSE (
    SELECT count(*) BETWEEN p_min AND p_max AND count(DISTINCT item) = count(*)
       AND COALESCE(bool_and(jsonb_typeof(item) = 'string' AND char_length(btrim(item #>> '{}')) BETWEEN 1 AND 200), true)
    FROM jsonb_array_elements(p_list) AS item
  ) END;
$$;

CREATE FUNCTION internal.check_form_questions(p_kind text, p_questions jsonb) RETURNS void
  LANGUAGE plpgsql IMMUTABLE SET search_path = ''
AS $$
DECLARE
  v_question jsonb;
  v_type text;
BEGIN
  IF jsonb_typeof(p_questions) IS DISTINCT FROM 'array' OR jsonb_array_length(p_questions) > 60
     OR octet_length(p_questions::text) > 100000 THEN
    RAISE EXCEPTION 'INVALID_FORM' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(DISTINCT question->>'id') <> count(*) FROM jsonb_array_elements(p_questions) AS question) THEN
    RAISE EXCEPTION 'INVALID_FORM' USING ERRCODE = '22023', DETAIL = 'Two questions share an id.';
  END IF;

  FOR v_question IN SELECT value FROM jsonb_array_elements(p_questions) LOOP
    v_type := v_question->>'type';
    IF COALESCE(v_question->>'id', '') !~ '^[a-z0-9-]{4,40}$'
       OR v_type IS NULL OR v_type NOT IN ('short', 'paragraph', 'number', 'dropdown', 'choice', 'checkboxes', 'likert', 'rating', 'date', 'file', 'heading')
       OR char_length(btrim(COALESCE(v_question->>'label', ''))) NOT BETWEEN 1 AND 300
       OR char_length(COALESCE(v_question->>'help', '')) > 500
       -- A file could name its sender, and an evaluation is anonymous.
       OR (v_type = 'file' AND p_kind = 'evaluation')
       OR (v_type IN ('dropdown', 'choice', 'checkboxes') AND NOT internal.is_text_list(v_question->'options', 1, 40))
       OR (v_type = 'likert' AND NOT (internal.is_text_list(v_question->'rows', 1, 20) AND internal.is_text_list(v_question->'columns', 2, 7))) THEN
      RAISE EXCEPTION 'INVALID_FORM' USING ERRCODE = '22023', DETAIL = COALESCE(v_question->>'id', '');
    END IF;
  END LOOP;
END;
$$;

-- The answers worth keeping, or an error naming the question that is missing or wrong.
CREATE FUNCTION internal.clean_form_answers(p_questions jsonb, p_answers jsonb) RETURNS jsonb
  LANGUAGE plpgsql IMMUTABLE SET search_path = ''
AS $$
DECLARE
  v_question jsonb;
  v_answer jsonb;
  v_text text;
  v_type text;
  v_shape text;
  v_required boolean;
  v_valid boolean;
  v_clean jsonb := '{}'::jsonb;
BEGIN
  IF jsonb_typeof(COALESCE(p_answers, '{}'::jsonb)) <> 'object' OR octet_length(p_answers::text) > 100000 THEN
    RAISE EXCEPTION 'ANSWER_INVALID' USING ERRCODE = '22023';
  END IF;

  FOR v_question IN SELECT value FROM jsonb_array_elements(p_questions) LOOP
    v_type := v_question->>'type';
    CONTINUE WHEN v_type = 'heading' OR v_question->'archived' = 'true'::jsonb;
    v_required := v_question->'required' = 'true'::jsonb;
    v_answer := p_answers->(v_question->>'id');
    v_shape := jsonb_typeof(v_answer);
    v_text := v_answer #>> '{}';

    IF v_answer IS NULL OR v_answer IN ('null'::jsonb, '[]'::jsonb, '{}'::jsonb) OR (v_shape = 'string' AND btrim(v_text) = '') THEN
      IF v_required THEN RAISE EXCEPTION 'ANSWER_REQUIRED' USING ERRCODE = '22023', DETAIL = v_question->>'id'; END IF;
      CONTINUE;
    END IF;

    v_valid := false;
    CASE v_type
      WHEN 'short' THEN v_valid := v_shape = 'string' AND char_length(v_text) <= 300;
      WHEN 'paragraph' THEN v_valid := v_shape = 'string' AND char_length(v_text) <= 4000;
      WHEN 'date' THEN v_valid := v_shape = 'string' AND v_text ~ '^\d{4}-\d{2}-\d{2}$';
      WHEN 'file' THEN v_valid := v_shape = 'string' AND v_text ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$';
      WHEN 'dropdown', 'choice' THEN v_valid := v_shape = 'string' AND v_question->'options' ? v_text;
      WHEN 'number' THEN
        IF v_shape = 'number' THEN
          v_valid := (jsonb_typeof(v_question->'min') IS DISTINCT FROM 'number' OR v_text::numeric >= (v_question->>'min')::numeric)
            AND (jsonb_typeof(v_question->'max') IS DISTINCT FROM 'number' OR v_text::numeric <= (v_question->>'max')::numeric);
        END IF;
      WHEN 'rating' THEN v_valid := v_answer IN ('1'::jsonb, '2'::jsonb, '3'::jsonb, '4'::jsonb, '5'::jsonb);
      WHEN 'checkboxes' THEN
        IF v_shape = 'array' THEN
          SELECT count(DISTINCT item) = count(*) AND bool_and(jsonb_typeof(item) = 'string' AND v_question->'options' ? (item #>> '{}'))
          INTO v_valid FROM jsonb_array_elements(v_answer) AS item;
        END IF;
      WHEN 'likert' THEN
        IF v_shape = 'object' THEN
          SELECT bool_and(v_question->'rows' ? line.key AND jsonb_typeof(line.value) = 'string' AND v_question->'columns' ? (line.value #>> '{}'))
          INTO v_valid FROM jsonb_each(v_answer) AS line;
          IF v_valid AND v_required AND (SELECT count(*) FROM jsonb_object_keys(v_answer)) < jsonb_array_length(v_question->'rows') THEN
            RAISE EXCEPTION 'ANSWER_REQUIRED' USING ERRCODE = '22023', DETAIL = v_question->>'id';
          END IF;
        END IF;
      ELSE v_valid := false;
    END CASE;
    IF v_valid IS NOT TRUE THEN
      RAISE EXCEPTION 'ANSWER_INVALID' USING ERRCODE = '22023', DETAIL = v_question->>'id';
    END IF;

    v_clean := v_clean || jsonb_build_object(v_question->>'id', CASE WHEN v_shape = 'string' THEN to_jsonb(btrim(v_text)) ELSE v_answer END);
  END LOOP;
  RETURN v_clean;
END;
$$;

-- A signed-in, verified student (or staff) who is not banned.
CREATE FUNCTION internal.assert_active_student() RETURNS uuid
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
BEGIN
  SELECT * INTO v_profile FROM public.profiles WHERE id = auth.uid();
  IF NOT FOUND OR v_profile.status <> 'approved' THEN RAISE EXCEPTION 'APPROVED_PROFILE_REQUIRED' USING ERRCODE = '42501'; END IF;
  IF v_profile.banned AND (v_profile.banned_until IS NULL OR v_profile.banned_until > now()) THEN
    RAISE EXCEPTION 'ACCOUNT_BANNED' USING ERRCODE = '42501';
  END IF;
  RETURN v_profile.id;
END;
$$;

CREATE FUNCTION public.save_event_form(p_event_id uuid, p_kind text, p_questions jsonb, p_is_open boolean, p_intro text DEFAULT '')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_role text := public.get_user_role();
  v_title text;
  v_saved jsonb;
  v_answered boolean;
BEGIN
  IF v_role IS NULL OR v_role NOT IN ('devcom_head', 'comm_content') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('registration', 'evaluation') OR p_is_open IS NULL THEN
    RAISE EXCEPTION 'INVALID_FORM' USING ERRCODE = '22023';
  END IF;
  -- Locked against a registration being sent at the same moment.
  SELECT title INTO v_title FROM public.events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'EVENT_NOT_FOUND' USING ERRCODE = '22023'; END IF;

  PERFORM internal.check_form_questions(p_kind, p_questions);
  IF p_is_open AND NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_questions) AS question
    WHERE question->>'type' <> 'heading' AND question->'archived' IS DISTINCT FROM 'true'::jsonb
  ) THEN
    RAISE EXCEPTION 'FORM_EMPTY' USING ERRCODE = '22023';
  END IF;

  -- Answers point at their question, so an answered question may be hidden (archived) but not removed or changed in type.
  SELECT questions INTO v_saved FROM public.event_forms WHERE event_id = p_event_id AND kind = p_kind;
  IF p_kind = 'registration' THEN
    v_answered := EXISTS (
      SELECT 1 FROM public.event_form_responses AS response
      JOIN public.event_registrations AS registration ON registration.id = response.registration_id
      WHERE registration.event_id = p_event_id);
  ELSE
    v_answered := EXISTS (SELECT 1 FROM internal.event_evaluation_answers WHERE event_id = p_event_id);
  END IF;
  IF v_answered AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_saved) AS old
    WHERE old->>'type' <> 'heading' AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(p_questions) AS new WHERE new->>'id' = old->>'id' AND new->>'type' = old->>'type')
  ) THEN
    RAISE EXCEPTION 'QUESTION_HAS_ANSWERS' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.event_forms AS form (event_id, kind, is_open, intro, questions)
  VALUES (p_event_id, p_kind, p_is_open, btrim(COALESCE(p_intro, '')), p_questions)
  ON CONFLICT (event_id, kind) DO UPDATE
    SET is_open = EXCLUDED.is_open, intro = EXCLUDED.intro, questions = EXCLUDED.questions, updated_at = now();

  PERFORM internal.append_admin_audit(auth.uid(), v_role, 'event.form_saved', p_event_id,
    jsonb_build_object('name', left(v_title, 120), 'form', p_kind, 'open', p_is_open));
END;
$$;

-- ---------------------------------------------------------------------------------------------------
-- 4. Registering, with the event's form when it has one
-- ---------------------------------------------------------------------------------------------------
-- A new parameter would leave two functions the API cannot tell apart, so the old one goes first.
-- Calls that send only the event and the student keep working.
DROP FUNCTION public.register_for_event(uuid, uuid);

CREATE FUNCTION public.register_for_event(p_event_id uuid, p_profile_id uuid, p_answers jsonb DEFAULT NULL)
RETURNS public.event_registrations LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_event public.events%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_registration public.event_registrations%ROWTYPE;
  v_questions jsonb;
  v_answers jsonb;
  v_file record;
  v_count INTEGER;
  v_html TEXT;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_profile_id IS DISTINCT FROM auth.uid()
     AND public.get_user_role() NOT IN ('devcom_head', 'comm_registration')
     AND auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'UNAUTHORIZED_REGISTRATION';
  END IF;
  PERFORM internal.enforce_rate_limit('event_registration', auth.uid()::TEXT, 10, 60);

  SELECT * INTO STRICT v_profile FROM public.profiles WHERE id = p_profile_id;
  IF NOT internal.is_allowed_identity(v_profile.email) THEN RAISE EXCEPTION 'INSTITUTIONAL_EMAIL_REQUIRED'; END IF;
  IF v_profile.status <> 'approved' THEN RAISE EXCEPTION 'APPROVED_PROFILE_REQUIRED'; END IF;
  IF v_profile.banned AND (v_profile.banned_until IS NULL OR v_profile.banned_until > now()) THEN RAISE EXCEPTION 'ACCOUNT_BANNED'; END IF;

  SELECT * INTO STRICT v_event FROM public.events WHERE id = p_event_id FOR UPDATE;
  IF NOT v_event.registration_required THEN RAISE EXCEPTION 'EVENT_DOES_NOT_REQUIRE_REGISTRATION'; END IF;
  IF v_event.event_date < internal.manila_today() THEN RAISE EXCEPTION 'EVENT_REGISTRATION_CLOSED'; END IF;

  SELECT * INTO v_registration
  FROM public.event_registrations
  WHERE event_id = p_event_id AND profile_id = p_profile_id
  FOR UPDATE;

  IF FOUND AND v_registration.status <> 'cancelled' THEN RETURN v_registration; END IF;
  SELECT count(*) INTO v_count FROM public.event_registrations
  WHERE event_id = p_event_id AND status <> 'cancelled';
  IF v_event.registration_cap IS NOT NULL AND v_count >= v_event.registration_cap THEN RAISE EXCEPTION 'EVENT_FULL'; END IF;

  SELECT questions INTO v_questions FROM public.event_forms
  WHERE event_id = p_event_id AND kind = 'registration' AND is_open;
  IF FOUND THEN
    -- A page loaded before the form was added sends no answers at all.
    IF p_answers IS NULL THEN RAISE EXCEPTION 'FORM_REQUIRED' USING ERRCODE = '22023'; END IF;
    v_answers := internal.clean_form_answers(v_questions, p_answers);
  END IF;

  IF v_registration.id IS NOT NULL THEN
    UPDATE public.event_registrations
    SET status = 'confirmed', registered_at = now(), attended_at = NULL, attendance_origin = 'registered'
    WHERE id = v_registration.id RETURNING * INTO v_registration;
  ELSE
    INSERT INTO public.event_registrations (event_id, profile_id, status, registered_at)
    VALUES (p_event_id, p_profile_id, 'confirmed', now())
    ON CONFLICT (event_id, profile_id) DO UPDATE
      SET status = CASE WHEN event_registrations.status = 'cancelled' THEN 'confirmed' ELSE event_registrations.status END,
          registered_at = CASE WHEN event_registrations.status = 'cancelled' THEN now() ELSE event_registrations.registered_at END
    RETURNING * INTO v_registration;
  END IF;

  IF v_answers IS NOT NULL THEN
    INSERT INTO public.event_form_responses (registration_id, answers) VALUES (v_registration.id, v_answers)
    ON CONFLICT (registration_id) DO UPDATE SET answers = EXCLUDED.answers, submitted_at = now();
    -- Files of an earlier, cancelled registration are let go; the clean-up removes them.
    UPDATE public.event_form_files SET registration_id = NULL WHERE registration_id = v_registration.id;
    FOR v_file IN
      SELECT question->>'id' AS question_id, v_answers->>(question->>'id') AS file_id
      FROM jsonb_array_elements(v_questions) AS question
      WHERE question->>'type' = 'file' AND v_answers ? (question->>'id')
    LOOP
      UPDATE public.event_form_files SET registration_id = v_registration.id
      WHERE id = v_file.file_id::uuid AND profile_id = p_profile_id
        AND event_id = p_event_id AND question_id = v_file.question_id;
      IF NOT FOUND THEN RAISE EXCEPTION 'ANSWER_INVALID' USING ERRCODE = '22023', DETAIL = v_file.question_id; END IF;
    END LOOP;
  END IF;

  v_html := '<!doctype html><html><body style="font-family:Arial,sans-serif;background:#FAF7EA;color:#123524;padding:32px">' ||
    '<main style="max-width:560px;margin:auto;background:#fff;border:1px solid rgba(18,53,36,.22);border-radius:20px;padding:28px">' ||
    '<h1>Participant registration confirmed</h1><h2>' || public.html_escape(v_event.title) || '</h2>' ||
    '<p><strong>Heron:</strong> ' || public.html_escape(COALESCE(v_profile.full_name, 'Student')) || '<br>' ||
    '<strong>Ticket reference:</strong> <code>' || v_registration.id::TEXT || '</code></p>' ||
    '<p>Open your CCIS Portal account to display the scannable ticket. Do not share your ticket reference.</p></main></body></html>';
  INSERT INTO public.email_queue (profile_id, recipient_email, email_type, subject, html_body, logical_key, provider_idempotency_key)
  VALUES (
    v_profile.id, v_profile.email, 'ticket', '[CCIS SC] Participant pass — ' || v_event.title,
    v_html, 'ticket:' || v_registration.id::TEXT, 'ticket-' || v_registration.id::TEXT
  ) ON CONFLICT (logical_key) WHERE logical_key IS NOT NULL DO NOTHING;
  RETURN v_registration;
END;
$$;

-- Records an uploaded file before it is stored. The caller is api/event-forms/file, acting as the student.
CREATE FUNCTION public.add_event_form_file(p_event_id uuid, p_question_id text, p_file_name text, p_content_type text, p_bytes integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_profile uuid := internal.assert_active_student();
  v_id uuid := gen_random_uuid();
  v_key text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.event_forms AS form
    JOIN public.events AS event ON event.id = form.event_id
    CROSS JOIN LATERAL jsonb_array_elements(form.questions) AS question
    WHERE form.event_id = p_event_id AND form.kind = 'registration' AND form.is_open
      AND event.registration_required AND event.event_date >= internal.manila_today()
      AND question->>'id' = p_question_id AND question->>'type' = 'file'
      AND question->'archived' IS DISTINCT FROM 'true'::jsonb
  ) THEN
    RAISE EXCEPTION 'FORM_CLOSED' USING ERRCODE = '22023';
  END IF;
  IF p_content_type IS NULL OR p_content_type NOT IN ('application/pdf', 'image/webp')
     OR p_bytes IS NULL OR p_bytes NOT BETWEEN 1 AND 4194304 THEN
    RAISE EXCEPTION 'INVALID_FILE' USING ERRCODE = '22023';
  END IF;
  PERFORM internal.enforce_rate_limit('event_form_upload', v_profile::text, 20, 86400);

  v_key := 'event-forms/' || v_id::text || CASE p_content_type WHEN 'application/pdf' THEN '.pdf' ELSE '.webp' END;
  INSERT INTO public.event_form_files (id, event_id, profile_id, question_id, object_key, file_name, content_type, bytes)
  VALUES (v_id, p_event_id, v_profile, p_question_id, v_key,
    left(COALESCE(NULLIF(btrim(p_file_name), ''), 'File'), 150), p_content_type, p_bytes);
  RETURN jsonb_build_object('id', v_id, 'key', v_key);
END;
$$;

-- Forgets one of the caller's files that is not on a sent form. Returns where it is stored, or NULL.
CREATE FUNCTION public.remove_event_form_file(p_id uuid) RETURNS text
  LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  DELETE FROM public.event_form_files
  WHERE id = p_id AND profile_id = auth.uid() AND registration_id IS NULL
  RETURNING object_key;
$$;

-- The daily clean-up: files that were never sent with a form, or whose registration is gone.
CREATE FUNCTION public.event_form_sweep_candidates(p_limit integer DEFAULT 200)
RETURNS TABLE (id uuid, object_key text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT file.id, file.object_key FROM public.event_form_files AS file
  WHERE file.registration_id IS NULL AND file.created_at < now() - interval '1 day'
  ORDER BY file.created_at LIMIT LEAST(GREATEST(p_limit, 1), 500);
$$;

CREATE FUNCTION public.event_form_forget_files(p_ids uuid[]) RETURNS integer
  LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  WITH gone AS (
    DELETE FROM public.event_form_files
    WHERE id = ANY (p_ids) AND registration_id IS NULL AND created_at < now() - interval '1 day'
    RETURNING 1
  ) SELECT count(*)::integer FROM gone;
$$;

-- ---------------------------------------------------------------------------------------------------
-- 5. Evaluations: attendees only, once each, and nobody can see who said what
-- ---------------------------------------------------------------------------------------------------
CREATE FUNCTION public.list_my_evaluations() RETURNS jsonb
  LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'event_id', event.id, 'title', event.title, 'event_date', event.event_date,
    'intro', form.intro, 'questions', form.questions) ORDER BY event.event_date DESC, event.id), '[]'::jsonb)
  FROM public.event_registrations AS registration
  JOIN public.events AS event ON event.id = registration.event_id
  JOIN public.event_forms AS form ON form.event_id = event.id AND form.kind = 'evaluation' AND form.is_open
  WHERE registration.profile_id = (SELECT auth.uid()) AND registration.status = 'attended'
    AND NOT EXISTS (
      SELECT 1 FROM public.event_evaluation_receipts AS receipt
      WHERE receipt.event_id = event.id AND receipt.profile_id = (SELECT auth.uid()));
$$;

CREATE FUNCTION public.submit_event_evaluation(p_event_id uuid, p_answers jsonb) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_profile uuid := internal.assert_active_student();
  v_questions jsonb;
  v_answers jsonb;
BEGIN
  PERFORM internal.enforce_rate_limit('event_evaluation', v_profile::text, 10, 60);
  SELECT questions INTO v_questions FROM public.event_forms
  WHERE event_id = p_event_id AND kind = 'evaluation' AND is_open;
  IF NOT FOUND THEN RAISE EXCEPTION 'EVALUATION_CLOSED' USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.event_registrations
    WHERE event_id = p_event_id AND profile_id = v_profile AND status = 'attended'
  ) THEN
    RAISE EXCEPTION 'ATTENDEES_ONLY' USING ERRCODE = '42501';
  END IF;

  v_answers := internal.clean_form_answers(v_questions, p_answers);
  IF v_answers = '{}'::jsonb THEN RAISE EXCEPTION 'ANSWER_REQUIRED' USING ERRCODE = '22023'; END IF;

  INSERT INTO public.event_evaluation_receipts (event_id, profile_id) VALUES (p_event_id, v_profile) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RAISE EXCEPTION 'ALREADY_ANSWERED' USING ERRCODE = '22023'; END IF;
  INSERT INTO internal.event_evaluation_answers (event_id, answers) VALUES (p_event_id, v_answers);
END;
$$;

-- The answers to each question, sorted so that one person's answers cannot be matched up across
-- questions, and only once five students have answered.
CREATE FUNCTION public.get_event_evaluation(p_event_id uuid) RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_role text := public.get_user_role();
  v_answered integer;
BEGIN
  IF v_role IS NULL OR v_role NOT IN ('devcom_head', 'comm_content') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  SELECT count(*) INTO v_answered FROM internal.event_evaluation_answers WHERE event_id = p_event_id;
  RETURN jsonb_build_object(
    'attended', (SELECT count(*) FROM public.event_registrations WHERE event_id = p_event_id AND status = 'attended'),
    'answered', v_answered,
    'needed', 5,
    'results', CASE WHEN v_answered >= 5 THEN COALESCE((
      SELECT jsonb_object_agg(question.id, question.answers) FROM (
        SELECT answer.key AS id, jsonb_agg(answer.value ORDER BY answer.value) AS answers
        FROM internal.event_evaluation_answers AS response CROSS JOIN LATERAL jsonb_each(response.answers) AS answer
        WHERE response.event_id = p_event_id GROUP BY answer.key
      ) AS question), '{}'::jsonb) END
  );
END;
$$;

-- ---------------------------------------------------------------------------------------------------
-- 6. Registrants and the door
-- ---------------------------------------------------------------------------------------------------
CREATE FUNCTION public.list_event_registrants(
  p_event_id uuid, p_search text DEFAULT NULL, p_state text DEFAULT NULL, p_sort text DEFAULT 'newest',
  p_limit integer DEFAULT 25, p_offset integer DEFAULT 0
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_role text := public.get_user_role();
  v_search text := lower(btrim(COALESCE(p_search, '')));
  v_result jsonb;
BEGIN
  IF v_role IS NULL OR v_role NOT IN ('devcom_head', 'comm_registration') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  IF p_event_id IS NULL OR p_sort IS NULL OR p_sort NOT IN ('newest', 'name', 'section')
     OR (p_state IS NOT NULL AND p_state NOT IN ('going', 'attended', 'walk_in', 'cancelled'))
     OR p_limit IS NULL OR p_limit < 1 OR p_limit > 5000 OR p_offset IS NULL OR p_offset < 0 OR length(v_search) > 100 THEN
    RAISE EXCEPTION 'INVALID_REQUEST' USING ERRCODE = '22023';
  END IF;

  WITH everyone AS MATERIALIZED (
    SELECT registration.id, registration.status, registration.registered_at, registration.attended_at,
      registration.attendance_origin, profile.full_name, profile.student_number, profile.email,
      profile.program, profile.year_level, profile.section, profile.avatar_url
    FROM public.event_registrations AS registration
    JOIN public.profiles AS profile ON profile.id = registration.profile_id
    WHERE registration.event_id = p_event_id
  ), filtered AS MATERIALIZED (
    SELECT *, row_number() OVER (ORDER BY
      CASE WHEN p_sort = 'newest' THEN registered_at END DESC,
      CASE WHEN p_sort = 'section' THEN concat_ws(' ', program, year_level::text, section) END,
      lower(full_name), id) AS place
    FROM everyone
    WHERE (p_state IS NULL
        OR (p_state = 'going' AND status IN ('confirmed', 'pending'))
        OR (p_state = 'attended' AND status = 'attended')
        OR (p_state = 'walk_in' AND status = 'attended' AND attendance_origin = 'walk_in')
        OR (p_state = 'cancelled' AND status = 'cancelled'))
      AND (v_search = '' OR strpos(lower(concat_ws(' ', full_name, student_number, email, section)), v_search) > 0)
  )
  SELECT jsonb_build_object(
    'rows', COALESCE((
      SELECT jsonb_agg(to_jsonb(page) - 'place' || jsonb_build_object('answers', response.answers) ORDER BY page.place)
      FROM (SELECT * FROM filtered ORDER BY place LIMIT p_limit OFFSET p_offset) AS page
      LEFT JOIN public.event_form_responses AS response ON response.registration_id = page.id
    ), '[]'::jsonb),
    'total', (SELECT count(*) FROM filtered),
    'counts', (SELECT jsonb_build_object(
      'going', count(*) FILTER (WHERE status IN ('confirmed', 'pending')),
      'attended', count(*) FILTER (WHERE status = 'attended'),
      'walk_in', count(*) FILTER (WHERE status = 'attended' AND attendance_origin = 'walk_in'),
      'cancelled', count(*) FILTER (WHERE status = 'cancelled')) FROM everyone)
  ) INTO v_result;
  RETURN v_result;
END;
$$;

-- Marks registrants of one event as attended, cancels them, or puts them back on the list.
CREATE FUNCTION public.set_registration_status(p_ids uuid[], p_status text) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_role text := public.get_user_role();
  v_event public.events%ROWTYPE;
  v_taken integer;
  v_returning integer;
  v_changed integer;
BEGIN
  IF v_role IS NULL OR v_role NOT IN ('devcom_head', 'comm_registration') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  IF p_status IS NULL OR p_status NOT IN ('confirmed', 'attended', 'cancelled')
     OR cardinality(p_ids) IS NULL OR cardinality(p_ids) NOT BETWEEN 1 AND 200
     OR (SELECT count(DISTINCT event_id) FROM public.event_registrations WHERE id = ANY (p_ids)) <> 1 THEN
    RAISE EXCEPTION 'INVALID_REQUEST' USING ERRCODE = '22023';
  END IF;
  SELECT event.* INTO v_event FROM public.events AS event
  WHERE event.id = (SELECT event_id FROM public.event_registrations WHERE id = ANY (p_ids) LIMIT 1) FOR UPDATE;

  IF p_status = 'confirmed' AND v_event.registration_cap IS NOT NULL THEN
    SELECT count(*) FILTER (WHERE status <> 'cancelled'), count(*) FILTER (WHERE status = 'cancelled' AND id = ANY (p_ids))
    INTO v_taken, v_returning FROM public.event_registrations WHERE event_id = v_event.id;
    IF v_returning > 0 AND v_taken + v_returning > v_event.registration_cap THEN
      RAISE EXCEPTION 'EVENT_FULL' USING ERRCODE = '22023';
    END IF;
  END IF;

  UPDATE public.event_registrations SET
    status = p_status,
    attended_at = CASE p_status WHEN 'attended' THEN now() WHEN 'confirmed' THEN NULL ELSE attended_at END
  WHERE id = ANY (p_ids) AND status <> p_status AND NOT (p_status = 'attended' AND status = 'cancelled');
  GET DIAGNOSTICS v_changed = ROW_COUNT;

  IF v_changed > 0 THEN
    PERFORM internal.append_admin_audit(auth.uid(), v_role,
      CASE p_status WHEN 'attended' THEN 'event.attendance_marked' WHEN 'cancelled' THEN 'event.registration_cancelled' ELSE 'event.registration_restored' END,
      v_event.id, jsonb_build_object('name', left(v_event.title, 120), 'count', v_changed));
  END IF;
  RETURN v_changed;
END;
$$;

-- One scan at the door of one event: a ticket, an attendance pass, or a typed student number.
-- Outcomes: in, already, wrong_event, cancelled, not_verified, banned, not_found.
CREATE FUNCTION public.check_in_pass(
  p_event_id uuid, p_registration_id uuid DEFAULT NULL, p_attendance_token text DEFAULT NULL, p_student_number text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_role text := public.get_user_role();
  v_profile public.profiles%ROWTYPE;
  v_registration public.event_registrations%ROWTYPE;
  v_outcome text;
  v_event_id uuid;
  v_profile_id uuid;
BEGIN
  IF v_role IS NULL OR v_role NOT IN ('devcom_head', 'comm_registration') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  PERFORM internal.enforce_rate_limit('attendance_scan', auth.uid()::text, 180, 60);
  IF NOT EXISTS (SELECT 1 FROM public.events WHERE id = p_event_id) THEN
    RAISE EXCEPTION 'EVENT_NOT_FOUND' USING ERRCODE = '22023';
  END IF;

  IF p_registration_id IS NOT NULL THEN
    SELECT event_id, profile_id INTO v_event_id, v_profile_id FROM public.event_registrations WHERE id = p_registration_id;
  ELSIF NULLIF(btrim(p_attendance_token), '') IS NOT NULL THEN
    SELECT id INTO v_profile_id FROM public.profiles WHERE attendance_qr_code = btrim(p_attendance_token);
  ELSIF NULLIF(btrim(p_student_number), '') IS NOT NULL THEN
    -- A number two accounts share names nobody in particular.
    SELECT (array_agg(id))[1] INTO v_profile_id FROM public.profiles
    WHERE student_number IN (btrim(p_student_number), upper(btrim(p_student_number))) HAVING count(*) = 1;
  END IF;
  SELECT * INTO v_profile FROM public.profiles WHERE id = v_profile_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('outcome', 'not_found'); END IF;

  IF v_event_id <> p_event_id THEN
    v_outcome := 'wrong_event';
  ELSIF v_profile.status <> 'approved' THEN
    v_outcome := 'not_verified';
  ELSIF v_profile.banned AND (v_profile.banned_until IS NULL OR v_profile.banned_until > now()) THEN
    v_outcome := 'banned';
  ELSE
    -- The unique pair (event, student) settles two scanners reading the same student at once.
    INSERT INTO public.event_registrations (event_id, profile_id, status, registered_at, attended_at, attendance_origin)
    VALUES (p_event_id, v_profile.id, 'attended', now(), now(), 'walk_in')
    ON CONFLICT (event_id, profile_id) DO NOTHING RETURNING * INTO v_registration;
    IF FOUND THEN
      v_outcome := 'in';
    ELSE
      SELECT * INTO v_registration FROM public.event_registrations
      WHERE event_id = p_event_id AND profile_id = v_profile.id FOR UPDATE;
      v_outcome := CASE v_registration.status WHEN 'cancelled' THEN 'cancelled' WHEN 'attended' THEN 'already' ELSE 'in' END;
      IF v_outcome = 'in' THEN
        UPDATE public.event_registrations SET status = 'attended', attended_at = now()
        WHERE id = v_registration.id RETURNING * INTO v_registration;
      END IF;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'outcome', v_outcome,
    'student', jsonb_build_object('full_name', v_profile.full_name, 'student_number', v_profile.student_number,
      'program', v_profile.program, 'year_level', v_profile.year_level, 'section', v_profile.section, 'avatar_url', v_profile.avatar_url),
    'registered', v_registration.attendance_origin = 'registered',
    'attended_at', v_registration.attended_at,
    'ticket_event', CASE WHEN v_outcome = 'wrong_event' THEN (SELECT title FROM public.events WHERE id = v_event_id) END,
    'attended', (SELECT count(*) FROM public.event_registrations WHERE event_id = p_event_id AND status = 'attended')
  );
END;
$$;

-- ---------------------------------------------------------------------------------------------------
-- 7. Who may call what
-- ---------------------------------------------------------------------------------------------------
REVOKE ALL ON FUNCTION internal.manila_today(), internal.is_text_list(jsonb, integer, integer),
  internal.check_form_questions(text, jsonb), internal.clean_form_answers(jsonb, jsonb),
  internal.assert_active_student() FROM PUBLIC, anon, authenticated;

DO $grants$
DECLARE
  v_signature text;
BEGIN
  FOREACH v_signature IN ARRAY ARRAY[
    'public.save_event_form(uuid, text, jsonb, boolean, text)',
    'public.register_for_event(uuid, uuid, jsonb)',
    'public.add_event_form_file(uuid, text, text, text, integer)',
    'public.remove_event_form_file(uuid)',
    'public.list_my_evaluations()',
    'public.submit_event_evaluation(uuid, jsonb)',
    'public.get_event_evaluation(uuid)',
    'public.list_event_registrants(uuid, text, text, text, integer, integer)',
    'public.set_registration_status(uuid[], text)',
    'public.check_in_pass(uuid, uuid, text, text)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', v_signature);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', v_signature);
  END LOOP;
  FOREACH v_signature IN ARRAY ARRAY['public.event_form_sweep_candidates(integer)', 'public.event_form_forget_files(uuid[])'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', v_signature);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', v_signature);
  END LOOP;
END;
$grants$;

NOTIFY pgrst, 'reload schema';
