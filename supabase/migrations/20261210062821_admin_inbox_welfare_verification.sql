-- Admin redesign, stage 1: inbox ordering, the Welfare role, the verification desk and the dashboard.
--
-- Rollback (forward-only; run as a new migration):
--   * ALTER FUNCTION public.update_conversation_last_message_at() SECURITY INVOKER;
--   * move every comm_welfare profile back to another role, then re-add profiles_role_check without it;
--   * restore the policies and function bodies from 20260825044618, 20260831105207, 20260818152000,
--     20260824122000 and 20261208060127;
--   * DROP FUNCTION the new functions listed in the grants block at the end, and the two indexes.
-- No rows are removed. The only data change is conversations.last_message_at, which is recomputed
-- from the messages themselves.

-- ---------------------------------------------------------------------------------------------------
-- 1. Inbox ordering
-- A student's message has to move their conversation to the top of the inbox, but only staff may
-- update public.conversations. As SECURITY INVOKER the trigger ran with the student's rights, RLS
-- matched no row, and it failed silently. The trigger takes no caller input except the conversation
-- of a message RLS already accepted, and it ignores the (caller-supplied) created_at.
-- ---------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_conversation_last_message_at() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
BEGIN
  UPDATE public.conversations
  SET last_message_at = now()
  WHERE id = NEW.conversation_id;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.update_conversation_last_message_at() FROM PUBLIC, anon, authenticated;

UPDATE public.conversations AS conversation
SET last_message_at = latest.sent_at
FROM (
  SELECT conversation_id, least(max(created_at), now()) AS sent_at
  FROM public.messages
  GROUP BY conversation_id
) AS latest
WHERE latest.conversation_id = conversation.id
  AND conversation.last_message_at IS DISTINCT FROM latest.sent_at;

-- The thread view and the list preview both read "newest messages of one conversation".
CREATE INDEX IF NOT EXISTS messages_conversation_recent_idx ON public.messages (conversation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS conversations_recent_idx ON public.conversations (last_message_at DESC);

-- ---------------------------------------------------------------------------------------------------
-- 2. The Welfare role: verifications and the Concern Inbox
-- ---------------------------------------------------------------------------------------------------
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_role_check CHECK (role IN (
  'student', 'officer', 'devcom_head', 'comm_content', 'comm_registration', 'comm_photobooth', 'comm_welfare'
));

CREATE OR REPLACE FUNCTION public.admin_update_profile_role(p_user_id uuid, p_role text, p_position text DEFAULT NULL)
  RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE
  v_updated public.profiles;
BEGIN
  IF public.get_user_role() <> 'devcom_head' THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;

  IF p_user_id IS NULL OR p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'A DevCom Head cannot change their own role.';
  END IF;

  IF p_role IS NULL OR p_role NOT IN (
    'student', 'officer', 'devcom_head', 'comm_content',
    'comm_registration', 'comm_photobooth', 'comm_welfare'
  ) THEN
    RAISE EXCEPTION 'Invalid profile role.';
  END IF;

  UPDATE public.profiles
  SET role = p_role,
      position = CASE WHEN p_role = 'student' THEN NULL ELSE p_position END,
      profile_complete = CASE WHEN p_role = 'student' THEN profile_complete ELSE true END,
      updated_at = now()
  WHERE id = p_user_id
  RETURNING * INTO v_updated;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found.';
  END IF;

  RETURN jsonb_build_object('id', v_updated.id, 'role', v_updated.role, 'position', v_updated.position);
END;
$$;

ALTER POLICY concern_replies_owner_or_staff_read ON public.concern_replies USING (EXISTS (
  SELECT 1 FROM public.concerns AS concern
  WHERE concern.id = concern_replies.concern_id
    AND (concern.profile_id = (SELECT auth.uid())
      OR (SELECT public.get_user_role()) IN ('devcom_head', 'officer', 'comm_welfare'))
));
ALTER POLICY concern_replies_staff_insert ON public.concern_replies WITH CHECK (
  admin_id = (SELECT auth.uid())
  AND (SELECT public.get_user_role()) IN ('devcom_head', 'officer', 'comm_welfare')
);
ALTER POLICY concerns_owner_or_staff_read ON public.concerns USING (
  profile_id = (SELECT auth.uid())
  OR (SELECT public.get_user_role()) IN ('devcom_head', 'officer', 'comm_welfare')
);
ALTER POLICY concerns_staff_update ON public.concerns
  USING ((SELECT public.get_user_role()) IN ('devcom_head', 'officer', 'comm_welfare'))
  WITH CHECK ((SELECT public.get_user_role()) IN ('devcom_head', 'officer', 'comm_welfare'));
ALTER POLICY conversations_owner_or_staff_read ON public.conversations USING (
  profile_id = (SELECT auth.uid())
  OR (SELECT public.get_user_role()) IN ('devcom_head', 'officer', 'comm_welfare')
);
ALTER POLICY messages_owner_or_staff_read ON public.messages USING (EXISTS (
  SELECT 1 FROM public.conversations AS conversation
  WHERE conversation.id = messages.conversation_id
    AND (conversation.profile_id = (SELECT auth.uid())
      OR (SELECT public.get_user_role()) IN ('devcom_head', 'officer', 'comm_welfare'))
));
ALTER POLICY messages_scoped_insert ON public.messages WITH CHECK (
  (sender_role = 'student' AND sender_id = (SELECT auth.uid()) AND EXISTS (
    SELECT 1 FROM public.conversations AS conversation
    WHERE conversation.id = messages.conversation_id AND conversation.profile_id = (SELECT auth.uid())
  ))
  OR (sender_role = 'admin' AND sender_id = (SELECT auth.uid())
    AND (SELECT public.get_user_role()) IN ('devcom_head', 'officer', 'comm_welfare'))
);

CREATE OR REPLACE FUNCTION public.get_dashboard_unread_counts() RETURNS TABLE(conversation_id uuid, unread_count bigint)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
BEGIN
  IF public.get_user_role() NOT IN ('devcom_head', 'officer', 'comm_welfare') THEN
    RAISE EXCEPTION 'Only message administrators can view unread counts';
  END IF;

  RETURN QUERY
  SELECT m.conversation_id, count(*)::BIGINT
  FROM public.messages AS m
  WHERE NOT m.read_by_admin AND m.sender_role = 'student'
  GROUP BY m.conversation_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_messages_read_by_admin(p_message_ids uuid[]) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE
  v_role text := public.get_user_role();
  v_conversation record;
  v_total integer := 0;
BEGIN
  IF v_role IS NULL OR v_role NOT IN ('devcom_head', 'officer', 'comm_welfare') THEN
    RAISE EXCEPTION 'Administrator access required' USING ERRCODE = '42501';
  END IF;

  FOR v_conversation IN
    WITH updated AS (
      UPDATE public.messages
      SET read_by_admin = true
      WHERE id = ANY(p_message_ids) AND sender_role = 'student' AND read_by_admin = false
      RETURNING conversation_id
    )
    SELECT conversation_id, count(*)::integer AS message_count FROM updated GROUP BY conversation_id ORDER BY conversation_id
  LOOP
    PERFORM internal.append_admin_audit(auth.uid(), v_role, 'concern.marked_read', v_conversation.conversation_id,
      jsonb_build_object('message_count', v_conversation.message_count));
    v_total := v_total + v_conversation.message_count;
  END LOOP;
  RETURN v_total;
END;
$$;

CREATE OR REPLACE FUNCTION internal.audit_concern_reply() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE
  v_role text := public.get_user_role();
BEGIN
  IF v_role IN ('devcom_head', 'officer', 'comm_welfare') AND NEW.sender_id = auth.uid() THEN
    PERFORM internal.append_admin_audit(auth.uid(), v_role, 'concern.replied', NEW.conversation_id,
      jsonb_build_object('message_id', NEW.id));
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION internal.audit_profile_admin_change() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE
  v_role text := public.get_user_role();
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL THEN RETURN NULL; END IF;

  IF v_role IN ('devcom_head', 'comm_welfare') AND OLD.status IS DISTINCT FROM NEW.status
     AND NEW.status IN ('approved', 'rejected') THEN
    PERFORM internal.append_admin_audit(v_actor, v_role, 'verification.' || NEW.status, NEW.id,
      jsonb_build_object('from', OLD.status, 'to', NEW.status));
  END IF;

  IF v_role = 'devcom_head' THEN
    IF OLD.role IS DISTINCT FROM NEW.role OR OLD.position IS DISTINCT FROM NEW.position THEN
      PERFORM internal.append_admin_audit(v_actor, v_role, 'account.role_changed', NEW.id,
        jsonb_build_object('from', OLD.role, 'to', NEW.role, 'position_changed', OLD.position IS DISTINCT FROM NEW.position));
    END IF;
    IF OLD.profile_complete IS DISTINCT FROM NEW.profile_complete AND (v_actor <> NEW.id OR NEW.submitted_at IS NOT DISTINCT FROM OLD.submitted_at) THEN
      PERFORM internal.append_admin_audit(v_actor, v_role, 'account.completion_changed', NEW.id,
        jsonb_build_object('from', OLD.profile_complete, 'to', NEW.profile_complete));
    END IF;
    IF (OLD.banned, OLD.banned_until) IS DISTINCT FROM (NEW.banned, NEW.banned_until) THEN
      PERFORM internal.append_admin_audit(v_actor, v_role, 'account.ban_changed', NEW.id,
        jsonb_build_object('from', OLD.banned, 'to', NEW.banned,
          'expires_at', to_char(NEW.banned_until AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')));
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

-- ---------------------------------------------------------------------------------------------------
-- 3. Verification desk
-- The per-submission staff email is gone: 1,700 sign-ups would use up the mailbox's daily limit and
-- hold back event tickets. Staff now see the count in the admin. Students still get their own email.
-- ---------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION internal.enqueue_verification_emails(p_profile_id uuid, p_submission_key text) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_student_html TEXT;
  v_inserted INTEGER := 0;
BEGIN
  SELECT * INTO STRICT v_profile FROM public.profiles WHERE id = p_profile_id;

  IF v_profile.status <> 'pending' OR NOT v_profile.profile_complete OR v_profile.submitted_at IS NULL THEN
    RAISE EXCEPTION 'Profile is not in a submittable verification state';
  END IF;

  v_student_html := '<!doctype html><html><body style="font-family:Arial,sans-serif;background:#FAF7EA;color:#123524;padding:32px">' ||
    '<main style="max-width:600px;margin:auto;background:#fff;border:1px solid rgba(18,53,36,.22);border-radius:20px;padding:28px">' ||
    '<h1>Profile submitted</h1><p>Hello <strong>' || public.html_escape(COALESCE(v_profile.full_name, 'Student')) || '</strong>,</p>' ||
    '<p>Your CCIS profile is pending Student Council verification.</p>' ||
    '<p><strong>Student number:</strong> ' || public.html_escape(COALESCE(v_profile.student_number, 'N/A')) || '<br>' ||
    '<strong>Program / section:</strong> ' || public.html_escape(COALESCE(v_profile.program, 'CCIS')) || ' / ' || public.html_escape(COALESCE(v_profile.section, 'N/A')) || '</p>' ||
    '</main></body></html>';

  INSERT INTO public.email_queue (
    profile_id, recipient_email, email_type, subject, html_body, logical_key, provider_idempotency_key
  ) VALUES (
    v_profile.id, v_profile.email, 'verification_student',
    '[CCIS SC] Profile submitted — pending verification', v_student_html,
    'verification-student:' || p_submission_key, 'verification-student-' || p_submission_key
  )
  ON CONFLICT (logical_key) WHERE logical_key IS NOT NULL DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted;
END;
$$;

-- The approval itself, shared by the single and the bulk action. Callers check the role first.
CREATE FUNCTION internal.approve_verification(p_user_id uuid, p_actor uuid, p_actor_role text) RETURNS jsonb
  LANGUAGE plpgsql SET search_path TO ''
AS $$
DECLARE
  v_target public.profiles%ROWTYPE;
  v_key TEXT;
  v_rows INTEGER;
BEGIN
  SELECT * INTO STRICT v_target FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  -- Welfare verifies students. Staff accounts stay with the DevCom Head.
  IF v_target.role <> 'student' AND p_actor_role <> 'devcom_head' THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;
  IF v_target.status = 'approved' THEN
    RETURN jsonb_build_object('approved', true, 'email_queued', false, 'already_approved', true);
  END IF;
  UPDATE public.profiles
  SET status = 'approved', approved_at = now(), approved_by = p_actor,
      rejection_reason = NULL, profile_complete = true, updated_at = now()
  WHERE id = p_user_id;
  v_key := 'verification-approved:' || p_user_id::TEXT || ':' || floor(extract(epoch FROM now()))::BIGINT::TEXT;
  INSERT INTO public.email_queue (
    profile_id, recipient_email, email_type, subject, html_body, logical_key, provider_idempotency_key
  ) VALUES (
    p_user_id, v_target.email, 'verification_approved', '[CCIS SC] Account approved',
    '<p>Hello <strong>' || public.html_escape(COALESCE(v_target.full_name, 'Student')) ||
      '</strong>, your CCIS Portal profile has been approved.</p>',
    v_key, replace(v_key, ':', '-')
  ) ON CONFLICT (logical_key) WHERE logical_key IS NOT NULL DO NOTHING;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN jsonb_build_object('approved', true, 'email_queued', v_rows = 1);
END;
$$;
REVOKE ALL ON FUNCTION internal.approve_verification(uuid, uuid, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_approve_user(p_user_id uuid) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE
  v_role text := public.get_user_role();
BEGIN
  IF v_role NOT IN ('devcom_head', 'comm_welfare') THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;
  PERFORM internal.enforce_rate_limit('verification_admin', auth.uid()::TEXT, 300, 3600);
  RETURN internal.approve_verification(p_user_id, auth.uid(), v_role);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reject_user(p_user_id uuid, p_reason text) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE
  v_role text := public.get_user_role();
  v_target public.profiles%ROWTYPE;
  v_reason TEXT;
  v_key TEXT;
  v_rows INTEGER;
BEGIN
  IF v_role NOT IN ('devcom_head', 'comm_welfare') THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;
  PERFORM internal.enforce_rate_limit('verification_admin', auth.uid()::TEXT, 300, 3600);
  v_reason := COALESCE(NULLIF(btrim(p_reason), ''), 'No specific reason provided.');
  SELECT * INTO STRICT v_target FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  -- Rejecting a staff account removes their access, so only the DevCom Head may do it.
  IF v_target.role <> 'student' AND v_role <> 'devcom_head' THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;
  IF v_target.status = 'rejected' AND v_target.rejection_reason = v_reason THEN
    RETURN jsonb_build_object('rejected', true, 'email_queued', false, 'already_rejected', true);
  END IF;
  UPDATE public.profiles
  SET status = 'rejected', rejection_reason = v_reason, profile_complete = false,
      approved_at = NULL, approved_by = NULL, updated_at = now()
  WHERE id = p_user_id;
  v_key := 'verification-rejected:' || p_user_id::TEXT || ':' || floor(extract(epoch FROM now()))::BIGINT::TEXT;
  INSERT INTO public.email_queue (
    profile_id, recipient_email, email_type, subject, html_body, logical_key, provider_idempotency_key
  ) VALUES (
    p_user_id, v_target.email, 'verification_rejected', '[CCIS SC] Profile changes required',
    '<p>Hello <strong>' || public.html_escape(COALESCE(v_target.full_name, 'Student')) ||
      '</strong>. Your profile needs changes.</p><p><strong>Reason:</strong> ' ||
      public.html_escape(v_reason) || '</p>',
    v_key, replace(v_key, ':', '-')
  ) ON CONFLICT (logical_key) WHERE logical_key IS NOT NULL DO NOTHING;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN jsonb_build_object('rejected', true, 'email_queued', v_rows = 1);
END;
$$;

-- Kept for pages still open on the previous release.
CREATE OR REPLACE FUNCTION public.list_pending_verifications(p_search text DEFAULT NULL, p_limit integer DEFAULT 10, p_offset integer DEFAULT 0)
  RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE
  v_result JSONB;
BEGIN
  IF public.get_user_role() NOT IN ('devcom_head', 'comm_welfare') THEN
    RAISE EXCEPTION 'FORBIDDEN';
  END IF;

  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 100 OR p_offset IS NULL OR p_offset < 0 THEN
    RAISE EXCEPTION 'INVALID_PAGINATION';
  END IF;

  WITH filtered AS MATERIALIZED (
    SELECT profile.id, profile.email, profile.full_name, profile.student_number, profile.year_level,
      profile.program, profile.section, profile.contact_number, profile.created_at, profile.submitted_at,
      profile.status, profile.profile_complete
    FROM public.profiles AS profile
    WHERE profile.status = 'pending' AND profile.profile_complete
      AND (
        NULLIF(btrim(p_search), '') IS NULL
        OR profile.full_name ILIKE '%' || btrim(p_search) || '%'
        OR profile.email ILIKE '%' || btrim(p_search) || '%'
        OR profile.student_number ILIKE '%' || btrim(p_search) || '%'
      )
  ), page AS (
    SELECT * FROM filtered
    ORDER BY submitted_at DESC NULLS LAST, created_at DESC
    LIMIT p_limit OFFSET p_offset
  )
  SELECT jsonb_build_object(
    'rows', COALESCE((SELECT jsonb_agg(to_jsonb(page)) FROM page), '[]'::JSONB),
    'total', (SELECT count(*) FROM filtered)
  ) INTO v_result;

  RETURN v_result;
END;
$$;

-- The functions below check the caller's role themselves, because their rows span other people's
-- profiles, which RLS keeps to the owner and the DevCom Head.
CREATE FUNCTION public.list_verifications(
  p_status text DEFAULT 'pending', p_search text DEFAULT NULL, p_program text DEFAULT NULL,
  p_year integer DEFAULT NULL, p_section text DEFAULT NULL, p_sort text DEFAULT 'oldest',
  p_limit integer DEFAULT 25, p_offset integer DEFAULT 0
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE
  v_search text := lower(btrim(COALESCE(p_search, '')));
  v_result jsonb;
BEGIN
  IF public.get_user_role() NOT IN ('devcom_head', 'comm_welfare') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  IF p_status IS NULL OR p_status NOT IN ('pending', 'approved', 'rejected')
     OR p_sort IS NULL OR p_sort NOT IN ('oldest', 'newest', 'name', 'section', 'number')
     OR p_limit IS NULL OR p_limit < 1 OR p_limit > 100 OR p_offset IS NULL OR p_offset < 0
     OR length(v_search) > 100 THEN
    RAISE EXCEPTION 'INVALID_REQUEST' USING ERRCODE = '22023';
  END IF;

  WITH students AS MATERIALIZED (
    SELECT profile.id, profile.email, profile.full_name, profile.student_number, profile.year_level,
      NULLIF(btrim(profile.program), '') AS program, NULLIF(btrim(profile.section), '') AS section,
      profile.status, profile.submitted_at, profile.approved_at, profile.rejection_reason, profile.approved_by,
      CASE p_status WHEN 'approved' THEN profile.approved_at WHEN 'rejected' THEN profile.updated_at
        ELSE COALESCE(profile.submitted_at, profile.created_at) END AS listed_at
    FROM public.profiles AS profile
    WHERE profile.status = p_status AND profile.role = 'student'
      AND (p_status <> 'pending' OR profile.profile_complete)
  ), filtered AS MATERIALIZED (
    SELECT * FROM students
    WHERE (p_program IS NULL OR program = p_program)
      AND (p_year IS NULL OR year_level = p_year)
      AND (p_section IS NULL OR section = p_section)
      AND (v_search = '' OR strpos(lower(concat_ws(' ', full_name, email, student_number)), v_search) > 0)
  ), page AS (
    SELECT filtered.*, row_number() OVER (ORDER BY
      CASE WHEN p_sort = 'section' THEN lower(COALESCE(program, '~')) END,
      CASE WHEN p_sort = 'section' THEN COALESCE(year_level, 99) END,
      CASE WHEN p_sort = 'section' THEN lower(COALESCE(section, '~')) END,
      CASE WHEN p_sort = 'number' THEN COALESCE(lower(student_number), '~') END,
      CASE WHEN p_sort IN ('name', 'section') THEN lower(full_name) END,
      CASE WHEN p_sort = 'newest' THEN listed_at END DESC NULLS LAST,
      listed_at ASC NULLS LAST, id) AS row_no
    FROM filtered
    ORDER BY row_no
    LIMIT p_limit OFFSET p_offset
  )
  SELECT jsonb_build_object(
    'rows', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', page.id, 'email', page.email, 'full_name', page.full_name, 'student_number', page.student_number,
        'year_level', page.year_level, 'program', page.program, 'section', page.section, 'status', page.status,
        'listed_at', page.listed_at, 'rejection_reason', page.rejection_reason, 'approved_by_name', approver.full_name,
        -- A student number already used by another account is the one mistake the form cannot catch.
        'duplicate_number', EXISTS (
          SELECT 1 FROM public.profiles AS other
          WHERE other.student_number = page.student_number AND other.id <> page.id
        )
      ) ORDER BY page.row_no)
      FROM page LEFT JOIN public.profiles AS approver ON approver.id = page.approved_by
    ), '[]'::jsonb),
    'total', (SELECT count(*) FROM filtered),
    'counts', (
      SELECT jsonb_build_object(
        'pending', count(*) FILTER (WHERE status = 'pending' AND profile_complete),
        'approved', count(*) FILTER (WHERE status = 'approved'),
        'rejected', count(*) FILTER (WHERE status = 'rejected'))
      FROM public.profiles WHERE role = 'student'
    ),
    'programs', COALESCE((SELECT jsonb_agg(DISTINCT program ORDER BY program) FROM students WHERE program IS NOT NULL), '[]'::jsonb),
    'sections', COALESCE((
      SELECT jsonb_agg(DISTINCT section ORDER BY section) FROM students
      WHERE section IS NOT NULL AND (p_program IS NULL OR program = p_program) AND (p_year IS NULL OR year_level = p_year)
    ), '[]'::jsonb)
  ) INTO v_result;
  RETURN v_result;
END;
$$;

CREATE FUNCTION public.admin_approve_users(p_user_ids uuid[]) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE
  v_role text := public.get_user_role();
  v_id uuid;
  v_approved integer := 0;
  v_skipped integer := 0;
BEGIN
  IF v_role NOT IN ('devcom_head', 'comm_welfare') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  IF p_user_ids IS NULL OR cardinality(p_user_ids) NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION 'INVALID_REQUEST' USING ERRCODE = '22023';
  END IF;
  PERFORM internal.enforce_rate_limit('verification_admin_bulk', auth.uid()::TEXT, 40, 3600);

  -- Only submissions still waiting. Anything another staff member already handled is skipped.
  FOR v_id IN SELECT DISTINCT listed.id FROM unnest(p_user_ids) AS listed(id) ORDER BY 1 LOOP
    PERFORM 1 FROM public.profiles
    WHERE id = v_id AND role = 'student' AND status = 'pending' AND profile_complete
    FOR UPDATE;
    IF FOUND THEN
      PERFORM internal.approve_verification(v_id, auth.uid(), v_role);
      v_approved := v_approved + 1;
    ELSE
      v_skipped := v_skipped + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('approved', v_approved, 'skipped', v_skipped);
END;
$$;

CREATE FUNCTION public.list_concern_conversations(
  p_search text DEFAULT NULL, p_unread_only boolean DEFAULT false, p_limit integer DEFAULT 30, p_offset integer DEFAULT 0
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE
  v_search text := lower(btrim(COALESCE(p_search, '')));
  v_result jsonb;
BEGIN
  IF public.get_user_role() NOT IN ('devcom_head', 'officer', 'comm_welfare') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 100 OR p_offset IS NULL OR p_offset < 0 OR length(v_search) > 100 THEN
    RAISE EXCEPTION 'INVALID_REQUEST' USING ERRCODE = '22023';
  END IF;

  WITH unread AS MATERIALIZED (
    SELECT message.conversation_id, count(*) AS total
    FROM public.messages AS message
    WHERE message.sender_role = 'student' AND NOT message.read_by_admin
    GROUP BY message.conversation_id
  ), matches AS MATERIALIZED (
    SELECT conversation.id, conversation.profile_id, conversation.last_message_at, COALESCE(unread.total, 0) AS unread_count,
      profile.full_name, profile.email, profile.avatar_url, profile.student_number, profile.program, profile.year_level,
      profile.section
    FROM public.conversations AS conversation
    LEFT JOIN public.profiles AS profile ON profile.id = conversation.profile_id
    LEFT JOIN unread ON unread.conversation_id = conversation.id
    WHERE EXISTS (SELECT 1 FROM public.messages AS message WHERE message.conversation_id = conversation.id)
      AND (NOT COALESCE(p_unread_only, false) OR unread.total > 0)
      AND (v_search = '' OR strpos(lower(concat_ws(' ', profile.full_name, profile.email, profile.student_number)), v_search) > 0)
  ), page AS (
    SELECT * FROM matches ORDER BY last_message_at DESC, id LIMIT p_limit OFFSET p_offset
  )
  SELECT jsonb_build_object(
    'rows', COALESCE((
      SELECT jsonb_agg(to_jsonb(page) || jsonb_build_object('preview', latest.preview, 'preview_sender', latest.sender_role)
        ORDER BY page.last_message_at DESC, page.id)
      FROM page CROSS JOIN LATERAL (
        SELECT left(message.content, 160) AS preview, message.sender_role
        FROM public.messages AS message
        WHERE message.conversation_id = page.id
        ORDER BY message.created_at DESC LIMIT 1
      ) AS latest
    ), '[]'::jsonb),
    'total', (SELECT count(*) FROM matches),
    'unread', (SELECT count(*) FROM unread)
  ) INTO v_result;
  RETURN v_result;
END;
$$;

CREATE FUNCTION public.list_account_concerns(p_resolved boolean DEFAULT false, p_limit integer DEFAULT 30, p_offset integer DEFAULT 0)
  RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE
  v_result jsonb;
BEGIN
  IF public.get_user_role() NOT IN ('devcom_head', 'officer', 'comm_welfare') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  IF p_resolved IS NULL OR p_limit IS NULL OR p_limit < 1 OR p_limit > 100 OR p_offset IS NULL OR p_offset < 0 THEN
    RAISE EXCEPTION 'INVALID_REQUEST' USING ERRCODE = '22023';
  END IF;

  SELECT jsonb_build_object(
    'rows', COALESCE((
      SELECT jsonb_agg(to_jsonb(page) ORDER BY page.created_at DESC, page.id) FROM (
        SELECT concern.id, concern.profile_id, concern.category, concern.subject, concern.message, concern.status,
          concern.created_at, profile.full_name, profile.email, profile.student_number, profile.program, profile.section
        FROM public.concerns AS concern
        LEFT JOIN public.profiles AS profile ON profile.id = concern.profile_id
        WHERE (concern.status = 'resolved') = p_resolved
        ORDER BY concern.created_at DESC, concern.id LIMIT p_limit OFFSET p_offset
      ) AS page
    ), '[]'::jsonb),
    'total', (SELECT count(*) FROM public.concerns WHERE (status = 'resolved') = p_resolved),
    'open', (SELECT count(*) FROM public.concerns WHERE status <> 'resolved')
  ) INTO v_result;
  RETURN v_result;
END;
$$;

-- Lets staff write first, for example to answer a student's account-help note.
CREATE FUNCTION public.start_concern_conversation(p_profile_id uuid) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF public.get_user_role() NOT IN ('devcom_head', 'officer', 'comm_welfare') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM public.profiles WHERE id = p_profile_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
  INSERT INTO public.conversations (profile_id) VALUES (p_profile_id) ON CONFLICT (profile_id) DO NOTHING;
  SELECT id INTO STRICT v_id FROM public.conversations WHERE profile_id = p_profile_id;
  RETURN v_id;
END;
$$;

-- ---------------------------------------------------------------------------------------------------
-- 4. Counts and dashboard
-- ---------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_admin_activity_summary(p_include_showcase boolean DEFAULT false, p_include_active boolean DEFAULT false)
  RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE
  v_role text := public.get_user_role();
  v_messages bigint;
  v_account_help bigint;
  v_showcase bigint;
  v_verification bigint;
  v_active bigint;
BEGIN
  IF v_role IS NULL OR v_role NOT IN ('devcom_head', 'officer', 'comm_registration', 'comm_content', 'comm_photobooth', 'comm_welfare') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  IF v_role IN ('devcom_head', 'officer', 'comm_welfare') THEN
    SELECT count(DISTINCT conversation_id) INTO v_messages
    FROM public.messages WHERE sender_role = 'student' AND NOT read_by_admin;
    SELECT count(*) INTO v_account_help FROM public.concerns WHERE status = 'new';
  END IF;

  IF v_role IN ('devcom_head', 'officer') AND p_include_showcase THEN
    SELECT count(*) INTO v_showcase FROM public.showcase_posts WHERE status = 'pending';
  END IF;

  IF v_role IN ('devcom_head', 'comm_welfare') THEN
    SELECT count(*) INTO v_verification FROM public.profiles
    WHERE status = 'pending' AND profile_complete AND role = 'student';
  END IF;

  IF p_include_active THEN
    SELECT count(DISTINCT account_id) + count(*) FILTER (WHERE account_id IS NULL) INTO v_active
    FROM internal.site_activity WHERE seen_at >= statement_timestamp() - interval '2 minutes';
  END IF;

  RETURN jsonb_build_object('messages', v_messages, 'account_help', v_account_help, 'showcase', v_showcase,
    'verification', v_verification, 'active', v_active);
END;
$$;

CREATE FUNCTION public.get_admin_dashboard() RETURNS jsonb
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE
  v_role text := public.get_user_role();
  v_today date := (now() AT TIME ZONE 'Asia/Manila')::date;
  v_result jsonb;
BEGIN
  IF v_role IS NULL OR v_role NOT IN ('devcom_head', 'officer', 'comm_registration', 'comm_content', 'comm_photobooth', 'comm_welfare') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_build_object('today', v_today,
    'events', COALESCE(jsonb_agg(to_jsonb(upcoming) ORDER BY upcoming.event_date, upcoming.event_time NULLS FIRST), '[]'::jsonb))
  INTO v_result
  FROM (
    SELECT event.id, event.title, event.event_date, event.event_time, event.location, event.category, event.event_type,
      event.registration_required, event.registration_cap,
      COALESCE(counts.active_count, 0) AS registered,
      (SELECT count(*) FROM public.event_registrations AS registration
        WHERE registration.event_id = event.id AND registration.status = 'attended') AS attended
    FROM public.events AS event
    LEFT JOIN public.event_registration_counts AS counts ON counts.event_id = event.id
    WHERE event.event_date >= v_today
    ORDER BY event.event_date, event.event_time NULLS FIRST
    LIMIT 4
  ) AS upcoming;

  IF v_role IN ('devcom_head', 'comm_welfare') THEN
    v_result := v_result || jsonb_build_object('verification', (
      SELECT jsonb_build_object(
        'pending', count(*) FILTER (WHERE status = 'pending' AND profile_complete),
        'oldest_at', min(submitted_at) FILTER (WHERE status = 'pending' AND profile_complete),
        'approved_total', count(*) FILTER (WHERE status = 'approved'),
        'approved_week', count(*) FILTER (WHERE status = 'approved' AND approved_at >= now() - interval '7 days'))
      FROM public.profiles WHERE role = 'student'
    ));
  END IF;

  IF v_role IN ('devcom_head', 'officer', 'comm_welfare') THEN
    v_result := v_result || jsonb_build_object('inbox', jsonb_build_object(
      'unread', (SELECT count(DISTINCT conversation_id) FROM public.messages WHERE sender_role = 'student' AND NOT read_by_admin),
      'account_help', (SELECT count(*) FROM public.concerns WHERE status = 'new'),
      'recent', COALESCE((
        SELECT jsonb_agg(to_jsonb(waiting) ORDER BY waiting.last_message_at DESC) FROM (
          SELECT conversation.id, conversation.last_message_at, profile.full_name, unread.preview
          FROM public.conversations AS conversation
          JOIN LATERAL (
            SELECT left(message.content, 120) AS preview FROM public.messages AS message
            WHERE message.conversation_id = conversation.id AND message.sender_role = 'student' AND NOT message.read_by_admin
            ORDER BY message.created_at DESC LIMIT 1
          ) AS unread ON true
          LEFT JOIN public.profiles AS profile ON profile.id = conversation.profile_id
          ORDER BY conversation.last_message_at DESC LIMIT 4
        ) AS waiting
      ), '[]'::jsonb)
    ));
  END IF;

  IF v_role IN ('devcom_head', 'comm_content') THEN
    v_result := v_result || jsonb_build_object('content', jsonb_build_object(
      'drafts', (SELECT count(*) FROM public.announcements WHERE status = 'draft'),
      'recent', COALESCE((
        SELECT jsonb_agg(to_jsonb(post) ORDER BY post.updated_at DESC) FROM (
          SELECT id, title, status, pinned, updated_at FROM public.announcements ORDER BY updated_at DESC LIMIT 4
        ) AS post
      ), '[]'::jsonb)
    ));
  END IF;

  IF v_role = 'devcom_head' THEN
    v_result := v_result || jsonb_build_object(
      'email', (
        SELECT jsonb_build_object(
          'waiting', count(*) FILTER (WHERE status IN ('pending', 'processing', 'failed')),
          'problems', count(*) FILTER (WHERE status IN ('dead_letter', 'delivery_unknown')))
        FROM public.email_queue
        WHERE status <> 'sent' AND created_at >= now() - interval '14 days'
      ),
      'audit', COALESCE((
        SELECT jsonb_agg(to_jsonb(entry) ORDER BY entry.sequence DESC) FROM (
          SELECT log.sequence, log.occurred_at, log.action, log.details - 'message_id' AS details,
            actor.full_name AS actor_name, COALESCE(target.full_name, owner.full_name) AS target_name
          FROM internal.admin_audit_entries AS log
          LEFT JOIN public.profiles AS actor ON actor.id = log.actor_id
          LEFT JOIN public.profiles AS target ON target.id = log.target_id
          LEFT JOIN public.conversations AS conversation ON conversation.id = log.target_id
          LEFT JOIN public.profiles AS owner ON owner.id = conversation.profile_id
          ORDER BY log.sequence DESC LIMIT 6
        ) AS entry
      ), '[]'::jsonb)
    );
  END IF;

  RETURN v_result;
END;
$$;

DO $grants$
DECLARE
  v_signature text;
BEGIN
  FOREACH v_signature IN ARRAY ARRAY[
    'public.list_verifications(text, text, text, integer, text, text, integer, integer)',
    'public.admin_approve_users(uuid[])',
    'public.list_concern_conversations(text, boolean, integer, integer)',
    'public.list_account_concerns(boolean, integer, integer)',
    'public.start_concern_conversation(uuid)',
    'public.get_admin_dashboard()'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', v_signature);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', v_signature);
  END LOOP;
END;
$grants$;
