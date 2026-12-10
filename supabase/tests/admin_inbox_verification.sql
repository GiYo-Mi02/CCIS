\set ON_ERROR_STOP on

-- Inbox ordering, the Welfare role, the verification desk and the dashboard.
BEGIN;

CREATE FUNCTION pg_temp.actor(p_id uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
$$;

-- Runs a statement that must be refused with FORBIDDEN.
CREATE FUNCTION pg_temp.refused(p_sql text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE p_sql;
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'FORBIDDEN' OR SQLSTATE = '42501' THEN RETURN; END IF;
    RAISE;
  END;
  RAISE EXCEPTION 'Was not refused: %', p_sql;
END;
$$;

-- 1 DevCom Head, 2 Officer, 3 Welfare, 4 Registration, 5 Content, 6-7 approved students, 8-9 waiting students.
INSERT INTO auth.users (instance_id, id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
SELECT '00000000-0000-0000-0000-000000000000', ('b0110000-0000-4000-8000-00000000000' || n)::uuid,
       'authenticated', 'authenticated', 'inbox-fixture-' || n || '@umak.edu.ph', '{}', '{}'
FROM generate_series(1, 9) AS n;

UPDATE public.profiles SET
  role = CASE right(id::text, 1) WHEN '1' THEN 'devcom_head' WHEN '2' THEN 'officer' WHEN '3' THEN 'comm_welfare'
    WHEN '4' THEN 'comm_registration' WHEN '5' THEN 'comm_content' ELSE 'student' END,
  status = CASE WHEN right(id::text, 1) IN ('8', '9') THEN 'pending' ELSE 'approved' END,
  full_name = CASE right(id::text, 1) WHEN '6' THEN 'Student Six' WHEN '7' THEN 'Student Seven'
    WHEN '8' THEN 'Zed Waiting' WHEN '9' THEN 'Amy Waiting' ELSE 'Staff' END,
  program = CASE WHEN right(id::text, 1) = '8' THEN 'BSIT' ELSE 'BSCS' END,
  year_level = 2, section = 'ACSAD', student_number = CASE WHEN right(id::text, 1) IN ('8', '9') THEN 'K11111111' END,
  submitted_at = CASE right(id::text, 1) WHEN '8' THEN now() - interval '2 days' ELSE now() - interval '1 day' END,
  profile_complete = true
WHERE id::text LIKE 'b0110000-0000-4000-8000-00000000000_';

INSERT INTO public.conversations (id, profile_id, last_message_at) VALUES
  ('b0110000-0000-4000-8000-000000000060', 'b0110000-0000-4000-8000-000000000006', now() - interval '3 days'),
  ('b0110000-0000-4000-8000-000000000070', 'b0110000-0000-4000-8000-000000000007', now() - interval '1 day');
INSERT INTO public.messages (conversation_id, sender_id, sender_role, content, created_at)
VALUES ('b0110000-0000-4000-8000-000000000070', 'b0110000-0000-4000-8000-000000000007', 'student', 'Older question', now() - interval '1 day');
UPDATE public.conversations SET last_message_at = now() - interval '1 day' WHERE id = 'b0110000-0000-4000-8000-000000000070';
INSERT INTO public.concerns (id, profile_id, message)
VALUES ('b0110000-0000-4000-8000-000000000080', 'b0110000-0000-4000-8000-000000000008', 'I cannot finish my profile');

SET LOCAL ROLE authenticated;

-- A student's own message moves the conversation up, even with a back-dated created_at.
SELECT pg_temp.actor('b0110000-0000-4000-8000-000000000006');
INSERT INTO public.messages (conversation_id, sender_id, sender_role, content, created_at)
VALUES ('b0110000-0000-4000-8000-000000000060', auth.uid(), 'student', 'Newest question', now() - interval '9 days');
DO $$
BEGIN
  IF (SELECT last_message_at FROM public.conversations WHERE id = 'b0110000-0000-4000-8000-000000000060') <> now() THEN
    RAISE EXCEPTION 'A student message did not move its conversation up';
  END IF;
END;
$$;
-- A student still cannot move it directly, nor open any of the staff lists.
DO $$
DECLARE
  v_rows integer;
BEGIN
  UPDATE public.conversations SET last_message_at = now() + interval '1 year' WHERE profile_id = auth.uid();
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 0 THEN RAISE EXCEPTION 'A student changed their conversation directly'; END IF;
  PERFORM pg_temp.refused('SELECT public.list_concern_conversations()');
  PERFORM pg_temp.refused('SELECT public.list_account_concerns()');
  PERFORM pg_temp.refused('SELECT public.start_concern_conversation(''b0110000-0000-4000-8000-000000000007'')');
  PERFORM pg_temp.refused('SELECT public.list_verifications()');
  PERFORM pg_temp.refused('SELECT public.admin_approve_users(ARRAY[''b0110000-0000-4000-8000-000000000009'']::uuid[])');
  PERFORM pg_temp.refused('SELECT public.get_admin_dashboard()');
  PERFORM pg_temp.refused('SELECT internal.approve_verification(auth.uid(), auth.uid(), ''devcom_head'')');
END;
$$;

-- Registration and Content: no inbox and no verifications, but a dashboard with events only.
DO $$
DECLARE
  v_actor uuid;
  v jsonb;
BEGIN
  FOREACH v_actor IN ARRAY ARRAY['b0110000-0000-4000-8000-000000000004', 'b0110000-0000-4000-8000-000000000005']::uuid[] LOOP
    PERFORM pg_temp.actor(v_actor);
    PERFORM pg_temp.refused('SELECT public.list_concern_conversations()');
    PERFORM pg_temp.refused('SELECT public.list_account_concerns()');
    PERFORM pg_temp.refused('SELECT public.list_verifications()');
    PERFORM pg_temp.refused('SELECT public.list_pending_verifications()');
    PERFORM pg_temp.refused('SELECT public.admin_approve_user(''b0110000-0000-4000-8000-000000000009'')');
    PERFORM pg_temp.refused('SELECT public.admin_approve_users(ARRAY[''b0110000-0000-4000-8000-000000000009'']::uuid[])');
    PERFORM pg_temp.refused('SELECT public.admin_reject_user(''b0110000-0000-4000-8000-000000000009'', ''No'')');
    IF EXISTS (SELECT 1 FROM public.messages) OR EXISTS (SELECT 1 FROM public.concerns) THEN
      RAISE EXCEPTION 'Committee % can read concerns', v_actor;
    END IF;
    v := public.get_admin_dashboard();
    IF NOT v ? 'events' OR v ? 'verification' OR v ? 'inbox' OR v ? 'audit' OR v ? 'email' THEN
      RAISE EXCEPTION 'Committee % dashboard has the wrong sections: %', v_actor, v;
    END IF;
  END LOOP;
END;
$$;

-- Officers keep the inbox and do not gain verifications.
SELECT pg_temp.actor('b0110000-0000-4000-8000-000000000002');
DO $$
DECLARE
  v jsonb := public.list_concern_conversations();
BEGIN
  IF (v->'rows'->0->>'id') <> 'b0110000-0000-4000-8000-000000000060'
     OR (v->'rows'->0->>'full_name') <> 'Student Six'
     OR (v->'rows'->0->>'preview') <> 'Newest question'
     OR (v->'rows'->0->>'unread_count') <> '1'
     OR (v->>'total') <> '2' OR (v->>'unread') <> '2' THEN
    RAISE EXCEPTION 'Inbox list is wrong: %', v;
  END IF;
  IF (public.list_concern_conversations('seven')->>'total') <> '1'
     OR (public.list_concern_conversations('%')->>'total') <> '0' THEN
    RAISE EXCEPTION 'Inbox search is wrong';
  END IF;
  PERFORM pg_temp.refused('SELECT public.list_verifications()');
  PERFORM pg_temp.refused('SELECT public.admin_approve_user(''b0110000-0000-4000-8000-000000000009'')');
END;
$$;

-- Welfare: inbox, account help and verifications, and nothing that changes accounts.
SELECT pg_temp.actor('b0110000-0000-4000-8000-000000000003');
DO $$
DECLARE
  v jsonb;
  v_rows integer;
BEGIN
  IF (SELECT count(*) FROM public.messages) <> 2 THEN RAISE EXCEPTION 'Welfare cannot read the inbox'; END IF;
  INSERT INTO public.messages (conversation_id, sender_id, sender_role, content)
  VALUES ('b0110000-0000-4000-8000-000000000070', auth.uid(), 'admin', 'Reply from Welfare');
  IF public.mark_messages_read_by_admin((SELECT array_agg(id) FROM public.messages WHERE conversation_id = 'b0110000-0000-4000-8000-000000000070')) <> 1 THEN
    RAISE EXCEPTION 'Welfare could not mark a conversation as read';
  END IF;
  -- A separate statement, so the STABLE list sees the update above.
  IF (public.list_concern_conversations(NULL, true)->>'total') <> '1' THEN
    RAISE EXCEPTION 'The unread filter still shows a read conversation';
  END IF;

  v := public.list_account_concerns();
  IF (v->>'open') <> '1' OR (v->'rows'->0->>'full_name') <> 'Zed Waiting' THEN RAISE EXCEPTION 'Account help list is wrong: %', v; END IF;
  IF public.start_concern_conversation('b0110000-0000-4000-8000-000000000008') IS DISTINCT FROM
     public.start_concern_conversation('b0110000-0000-4000-8000-000000000008') THEN
    RAISE EXCEPTION 'Starting a conversation twice made two';
  END IF;
  UPDATE public.concerns SET status = 'resolved' WHERE id = 'b0110000-0000-4000-8000-000000000080';
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows <> 1 OR (public.list_account_concerns(true)->>'total') <> '1' THEN RAISE EXCEPTION 'Welfare could not resolve account help'; END IF;

  v := public.list_verifications();
  IF (v->>'total') <> '2' OR (v->'rows'->0->>'full_name') <> 'Zed Waiting' OR (v->'counts'->>'pending') <> '2'
     OR (v->'rows'->0->>'duplicate_number') <> 'true' OR v->'programs' <> '["BSCS", "BSIT"]'::jsonb THEN
    RAISE EXCEPTION 'Verification list is wrong: %', v;
  END IF;
  IF v->'rows'->0 ?| ARRAY['contact_number', 'attendance_qr_code', 'last_ip'] THEN
    RAISE EXCEPTION 'Verification list exposes a private field';
  END IF;
  IF (public.list_verifications(p_sort => 'name')->'rows'->0->>'full_name') <> 'Amy Waiting'
     OR (public.list_verifications(p_sort => 'newest')->'rows'->0->>'full_name') <> 'Amy Waiting'
     OR (public.list_verifications(p_sort => 'section')->'rows'->0->>'full_name') <> 'Amy Waiting'
     OR (public.list_verifications(p_program => 'BSIT')->>'total') <> '1'
     OR (public.list_verifications(p_year => 3)->>'total') <> '0'
     OR (public.list_verifications(p_search => 'amy')->>'total') <> '1'
     OR (public.list_verifications(p_limit => 1, p_offset => 1)->'rows'->0->>'full_name') <> 'Amy Waiting' THEN
    RAISE EXCEPTION 'Verification filters or sorting are wrong';
  END IF;

  -- Staff accounts stay with the DevCom Head, whichever way they are reached.
  PERFORM pg_temp.refused('SELECT public.admin_reject_user(''b0110000-0000-4000-8000-000000000001'', ''No'')');
  PERFORM pg_temp.refused('SELECT public.admin_update_profile_role(''b0110000-0000-4000-8000-000000000006'', ''officer'')');
  PERFORM pg_temp.refused('SELECT public.admin_set_profile_ban(''b0110000-0000-4000-8000-000000000006'', true)');
  PERFORM pg_temp.refused('SELECT public.list_admin_audit_entries()');

  -- Bulk approval handles the waiting ones and skips everything else.
  v := public.admin_approve_users(ARRAY['b0110000-0000-4000-8000-000000000008', 'b0110000-0000-4000-8000-000000000009',
    'b0110000-0000-4000-8000-000000000006', 'b0110000-0000-4000-8000-000000000001', 'b0110000-0000-4000-8000-000000000009']::uuid[]);
  IF v IS DISTINCT FROM '{"approved": 2, "skipped": 2}'::jsonb THEN RAISE EXCEPTION 'Bulk approval is wrong: %', v; END IF;
  v := public.list_verifications(p_status => 'approved');
  IF (v->'counts'->>'pending') <> '0' OR NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v->'rows') AS r WHERE r->>'full_name' = 'Amy Waiting' AND r->>'approved_by_name' = 'Staff') THEN
    RAISE EXCEPTION 'Approved students are wrong: %', v;
  END IF;

  v := public.get_admin_dashboard();
  IF (v->'verification'->>'approved_week') <> '2' OR (v->'inbox'->>'unread') <> '1'
     OR (v->'inbox'->'recent'->0->>'full_name') <> 'Student Six' OR v ? 'audit' OR v ? 'content' THEN
    RAISE EXCEPTION 'Welfare dashboard is wrong: %', v;
  END IF;
END;
$$;

SELECT pg_temp.actor('b0110000-0000-4000-8000-000000000001');
DO $$
DECLARE
  v jsonb;
BEGIN
  IF (SELECT count(*) FROM public.list_admin_audit_entries(p_action => 'verification.approved', p_actor => 'b0110000-0000-4000-8000-000000000003')) <> 2 THEN
    RAISE EXCEPTION 'Welfare approvals were not recorded';
  END IF;
  v := public.get_admin_dashboard();
  IF NOT v ?& ARRAY['events', 'verification', 'inbox', 'content', 'email', 'audit']
     OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v->'audit') AS entry
       WHERE entry->>'action' = 'verification.approved' AND entry->>'actor_name' = 'Staff' AND entry->>'target_name' LIKE '%Waiting') THEN
    RAISE EXCEPTION 'DevCom dashboard is wrong: %', v;
  END IF;
  IF (public.admin_update_profile_role('b0110000-0000-4000-8000-000000000006', 'comm_welfare', 'Welfare')->>'role') <> 'comm_welfare' THEN
    RAISE EXCEPTION 'DevCom Head cannot give the Welfare role';
  END IF;
END;
$$;
RESET ROLE;

-- A new submission emails the student only.
DO $$
BEGIN
  UPDATE public.profiles SET status = 'pending', approved_at = NULL, approved_by = NULL WHERE id = 'b0110000-0000-4000-8000-000000000009';
  IF internal.enqueue_verification_emails('b0110000-0000-4000-8000-000000000009', 'inbox-fixture') <> 1
     OR EXISTS (SELECT 1 FROM public.email_queue WHERE logical_key = 'verification-admin:inbox-fixture') THEN
    RAISE EXCEPTION 'A submission still emails staff';
  END IF;
  IF has_function_privilege('anon', 'public.list_verifications(text,text,text,integer,text,text,integer,integer)', 'execute')
     OR has_function_privilege('anon', 'public.get_admin_dashboard()', 'execute')
     OR has_function_privilege('anon', 'public.list_concern_conversations(text,boolean,integer,integer)', 'execute')
     OR has_function_privilege('authenticated', 'public.update_conversation_last_message_at()', 'execute') THEN
    RAISE EXCEPTION 'A stage 1 function is callable by the wrong role';
  END IF;
END;
$$;

ROLLBACK;
