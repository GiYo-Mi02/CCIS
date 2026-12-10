\set ON_ERROR_STOP on

BEGIN;

CREATE FUNCTION pg_temp.actor(p_id uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
$$;

INSERT INTO auth.users (instance_id, id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
SELECT '00000000-0000-0000-0000-000000000000', ('a0110000-0000-4000-8000-00000000000' || n)::uuid,
       'authenticated', 'authenticated', 'admin-activity-fixture-' || n || '@umak.edu.ph', '{}', '{}'
FROM generate_series(1, 6) AS n;

UPDATE public.profiles SET role = CASE right(id::text, 1)
    WHEN '1' THEN 'devcom_head' WHEN '2' THEN 'officer' WHEN '3' THEN 'comm_welfare'
    WHEN '4' THEN 'comm_content' ELSE 'student' END,
  status = CASE WHEN right(id::text, 1) = '6' THEN 'pending' ELSE 'approved' END,
  profile_complete = true
WHERE id::text LIKE 'a0110000-0000-4000-8000-00000000000_';

INSERT INTO public.showcase_posts (id, profile_id, author_name, title, body, project_type)
VALUES ('a0110000-0000-4000-8000-000000000050', 'a0110000-0000-4000-8000-000000000005',
  'Synthetic student', 'Test project', 'Description for the synthetic test project.', 'capstone');

INSERT INTO public.conversations (id, profile_id)
VALUES ('a0110000-0000-4000-8000-000000000040', 'a0110000-0000-4000-8000-000000000005');

INSERT INTO public.messages (id, conversation_id, sender_id, sender_role, content, read_by_admin)
VALUES
  ('a0110000-0000-4000-8000-000000000041', 'a0110000-0000-4000-8000-000000000040',
    'a0110000-0000-4000-8000-000000000005', 'student', 'Synthetic request A', false),
  ('a0110000-0000-4000-8000-000000000042', 'a0110000-0000-4000-8000-000000000040',
    'a0110000-0000-4000-8000-000000000005', 'student', 'Synthetic request B', false);

SET LOCAL ROLE service_role;
SELECT public.record_site_activity('a0110000-0000-4000-8000-000000000010', NULL, NULL);
SELECT public.record_site_activity('a0110000-0000-4000-8000-000000000010', 'a0110000-0000-4000-8000-000000000005', NULL);
SELECT public.record_site_activity('a0110000-0000-4000-8000-000000000011', 'a0110000-0000-4000-8000-000000000005', NULL);
SELECT public.record_site_activity('a0110000-0000-4000-8000-000000000012', NULL, NULL);
RESET ROLE;

INSERT INTO internal.site_activity VALUES ('a0110000-0000-4000-8000-000000000013', NULL, now() - interval '20 minutes');
SELECT internal.prune_site_activity();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM internal.site_activity WHERE browser_id = 'a0110000-0000-4000-8000-000000000013') THEN
    RAISE EXCEPTION 'Expired activity was kept';
  END IF;

  IF has_function_privilege('anon','public.get_admin_activity_summary(boolean,boolean)','execute')
    OR has_function_privilege('anon','public.list_admin_audit_entries(bigint,timestamptz,timestamptz,text,uuid)','execute')
    OR has_function_privilege('anon','public.verify_admin_audit_chain()','execute')
    OR has_function_privilege('authenticated','public.record_site_activity(uuid,uuid,text)','execute')
    OR has_function_privilege('authenticated','public.finish_audited_account_deletion(uuid,uuid,text)','execute')
    OR has_table_privilege('authenticated','internal.admin_audit_entries','select')
    OR has_table_privilege('service_role','internal.admin_audit_entries','insert') THEN
    RAISE EXCEPTION 'An audit or presence write/read boundary is missing';
  END IF;
END;
$$;

SET LOCAL ROLE authenticated;
SELECT pg_temp.actor('a0110000-0000-4000-8000-000000000001');

DO $$
DECLARE v jsonb := public.get_admin_activity_summary(true, true);
BEGIN
  IF v IS DISTINCT FROM '{"messages":1,"account_help":0,"showcase":1,"verification":1,"active":2}'::jsonb THEN
    RAISE EXCEPTION 'Unexpected admin counters: %', v;
  END IF;
END;
$$;

SELECT pg_temp.actor('a0110000-0000-4000-8000-000000000002');

DO $$
BEGIN
  IF public.get_admin_activity_summary(false, false) IS DISTINCT FROM '{"messages":1,"account_help":0,"showcase":null,"verification":null,"active":null}'::jsonb THEN
    RAISE EXCEPTION 'Officer counters ignored queue access or Showcase flag';
  END IF;
  BEGIN
    PERFORM public.list_admin_audit_entries();
    RAISE EXCEPTION 'Officer read the audit log';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.verify_admin_audit_chain();
    RAISE EXCEPTION 'Officer verified the restricted log';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  PERFORM public.review_showcase_post('a0110000-0000-4000-8000-000000000050', 'approved');
  INSERT INTO public.messages (conversation_id, sender_id, sender_role, content)
  VALUES ('a0110000-0000-4000-8000-000000000040', auth.uid(), 'admin', 'Synthetic sensitive reply');

  IF public.mark_messages_read_by_admin(ARRAY['a0110000-0000-4000-8000-000000000041','a0110000-0000-4000-8000-000000000042']::uuid[]) <> 2
     OR public.mark_messages_read_by_admin(ARRAY['a0110000-0000-4000-8000-000000000041']::uuid[]) <> 0 THEN
    RAISE EXCEPTION 'Mark-as-read did not remain idempotent';
  END IF;
END;
$$;

SELECT pg_temp.actor('a0110000-0000-4000-8000-000000000003');

DO $$
BEGIN
  IF public.get_admin_activity_summary(true, true) IS DISTINCT FROM '{"messages":0,"account_help":0,"showcase":null,"verification":1,"active":2}'::jsonb THEN
    RAISE EXCEPTION 'Welfare committee counters were incorrect';
  END IF;
  BEGIN
    PERFORM public.list_admin_audit_entries();
    RAISE EXCEPTION 'Committee reader accessed audit logs';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM public.admin_reject_user('a0110000-0000-4000-8000-000000000006', 'Synthetic sensitive verification reason');
END;
$$;

SELECT pg_temp.actor('a0110000-0000-4000-8000-000000000005');

DO $$
BEGIN
  BEGIN
    PERFORM public.get_admin_activity_summary(true, true);
    RAISE EXCEPTION 'Student read admin counters';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM public.list_admin_audit_entries();
    RAISE EXCEPTION 'Student read audit entries';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$$;

SELECT pg_temp.actor('a0110000-0000-4000-8000-000000000001');

DO $$
DECLARE
  v_user constant uuid := 'a0110000-0000-4000-8000-000000000005';
BEGIN
  BEGIN
    PERFORM public.admin_set_profile_ban(v_user, true);
    RAISE no_data_found;
  EXCEPTION WHEN no_data_found THEN NULL; END;

  PERFORM public.admin_set_profile_ban(v_user, true);
  PERFORM public.admin_update_profile_role(v_user, 'officer', 'Synthetic role');
  PERFORM public.admin_set_profile_completion(v_user, false);
  IF public.get_admin_activity_summary(true, true) IS DISTINCT FROM '{"messages":0,"account_help":0,"showcase":0,"verification":0,"active":2}'::jsonb THEN
    RAISE EXCEPTION 'Queue counters did not reflect the workflow decisions';
  END IF;
END;
$$;
RESET ROLE;

INSERT INTO public.account_deletion_tombstones (user_id, deleted_by, storage_deleted, public_data_deleted, auth_deleted, lock_id)
VALUES ('a0110000-0000-4000-8000-000000000020', 'a0110000-0000-4000-8000-000000000001', true, true, true, 'lock-one');

SET LOCAL ROLE service_role;
SELECT public.finish_audited_account_deletion('a0110000-0000-4000-8000-000000000020','a0110000-0000-4000-8000-000000000001','lock-one');
RESET ROLE;
UPDATE public.account_deletion_tombstones SET lock_id = 'lock-two' WHERE user_id = 'a0110000-0000-4000-8000-000000000020';
SET LOCAL ROLE service_role;
SELECT public.finish_audited_account_deletion('a0110000-0000-4000-8000-000000000020','a0110000-0000-4000-8000-000000000001','lock-two');
RESET ROLE;

SET LOCAL ROLE authenticated;
DO $$
DECLARE
  v_result jsonb := public.verify_admin_audit_chain();
BEGIN
  IF (v_result->>'valid') IS DISTINCT FROM 'true' OR (v_result->>'checked')::integer <> 8 THEN
    RAISE EXCEPTION 'Audit chain or committed event count failed: %', v_result;
  END IF;
  IF (SELECT count(*) FROM public.list_admin_audit_entries(p_action => 'account.deleted')) <> 1
     OR (SELECT count(*) FROM public.list_admin_audit_entries(p_actor => 'a0110000-0000-4000-8000-000000000002')) <> 3 THEN
    RAISE EXCEPTION 'Deletion retry or actor filter failed';
  END IF;
  IF EXISTS (SELECT 1 FROM public.list_admin_audit_entries() WHERE details::text ILIKE '%sensitive%') THEN
    RAISE EXCEPTION 'Audit entries contain private text';
  END IF;
END;
$$;
RESET ROLE;

DO $$
BEGIN
  BEGIN
    UPDATE internal.admin_audit_entries SET details = '{}' WHERE sequence = 1;
    IF (public.verify_admin_audit_chain()->>'valid') IS DISTINCT FROM 'false' THEN
      RAISE EXCEPTION 'Tampered payload passed the chain check';
    END IF;
    RAISE no_data_found;
  EXCEPTION WHEN no_data_found THEN NULL; END;
  DELETE FROM internal.admin_audit_entries WHERE sequence = 8;
  IF (public.verify_admin_audit_chain()->>'valid') IS DISTINCT FROM 'false' THEN
    RAISE EXCEPTION 'Missing tail entry passed the chain check';
  END IF;
END;
$$;

ROLLBACK;
