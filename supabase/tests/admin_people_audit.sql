\set ON_ERROR_STOP on

-- Resigned officers, committee members, the account list and the audit log of content changes.
BEGIN;

CREATE FUNCTION pg_temp.actor(p_id uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
$$;

-- Runs a statement that must be refused.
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

-- 1 DevCom Head, 2 Officer, 3 Welfare, 4 Content, 5 verified, 6 waiting, 7 unfinished, 8 banned student.
INSERT INTO auth.users (instance_id, id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
SELECT '00000000-0000-0000-0000-000000000000', ('c0110000-0000-4000-8000-00000000000' || n)::uuid,
       'authenticated', 'authenticated', 'people-fixture-' || n || '@umak.edu.ph', '{}', '{}'
FROM generate_series(1, 8) AS n;

UPDATE public.profiles SET
  role = CASE right(id::text, 1) WHEN '1' THEN 'devcom_head' WHEN '2' THEN 'officer' WHEN '3' THEN 'comm_welfare'
    WHEN '4' THEN 'comm_content' ELSE 'student' END,
  status = CASE WHEN right(id::text, 1) IN ('6', '7') THEN 'pending' ELSE 'approved' END,
  profile_complete = right(id::text, 1) <> '7',
  banned = right(id::text, 1) = '8',
  full_name = 'People Fixture ' || right(id::text, 1),
  contact_number = '09170000000',
  program = CASE WHEN right(id::text, 1) = '5' THEN 'Fixture Program' ELSE 'BSCS' END,
  year_level = 2, section = 'ACSAD'
WHERE id::text LIKE 'c0110000-0000-4000-8000-00000000000_';

INSERT INTO public.committees (id, name, slug, display_order) VALUES
  ('c0110000-0000-4000-8000-000000000021', 'Fixture committee A', 'fixture-a', 101),
  ('c0110000-0000-4000-8000-000000000022', 'Fixture committee B', 'fixture-b', 102);
INSERT INTO public.committee_subteams (id, committee_id, name)
VALUES ('c0110000-0000-4000-8000-000000000031', 'c0110000-0000-4000-8000-000000000021', 'Fixture team');

SET LOCAL ROLE authenticated;

-- The DevCom Head: officers take the next free place, and a resignation keeps the record.
SELECT pg_temp.actor('c0110000-0000-4000-8000-000000000001');
INSERT INTO public.officers (id, name, position, term, organization) VALUES
  ('c0110000-0000-4000-8000-000000000041', 'Fixture Secretary', 'Secretary', '2090-2091', 'Fixture Org'),
  ('c0110000-0000-4000-8000-000000000042', 'Fixture Treasurer', 'Treasurer', '2090-2091', 'Fixture Org'),
  ('c0110000-0000-4000-8000-000000000043', 'Fixture Auditor', 'Auditor', '2090-2091', 'Fixture Org');
DELETE FROM public.officers WHERE id = 'c0110000-0000-4000-8000-000000000041';
INSERT INTO public.officers (id, name, position, term, organization)
VALUES ('c0110000-0000-4000-8000-000000000044', 'Fixture New Secretary', 'Secretary', '2090-2091', 'Fixture Org');
UPDATE public.officers SET is_active = false WHERE id = 'c0110000-0000-4000-8000-000000000042';

DO $$
BEGIN
  IF (SELECT array_agg(display_order ORDER BY display_order) FROM public.officers WHERE term = '2090-2091') <> ARRAY[2, 3, 4] THEN
    RAISE EXCEPTION 'Officers did not take the next free place';
  END IF;
  IF (SELECT count(*) FROM public.officers WHERE id = 'c0110000-0000-4000-8000-000000000042') <> 1 THEN
    RAISE EXCEPTION 'The DevCom Head lost sight of a resigned officer';
  END IF;
END;
$$;

-- Thirty names pasted at once is one audit entry.
INSERT INTO public.committee_members (committee_id, subteam_id, full_name, role) VALUES
  ('c0110000-0000-4000-8000-000000000021', 'c0110000-0000-4000-8000-000000000031', 'Ana Fixture', 'Lead'),
  ('c0110000-0000-4000-8000-000000000021', NULL, 'Ben Fixture', 'Member');

DO $$
BEGIN
  BEGIN
    INSERT INTO public.committee_members (committee_id, full_name) VALUES ('c0110000-0000-4000-8000-000000000021', ' ana fixture ');
    RAISE EXCEPTION 'The same name was listed twice in one committee';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN
    INSERT INTO public.committee_members (committee_id, subteam_id, full_name)
    VALUES ('c0110000-0000-4000-8000-000000000022', 'c0110000-0000-4000-8000-000000000031', 'Cora Fixture');
    RAISE EXCEPTION 'A member joined another committee''s team';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;
END;
$$;

-- The account list filters, and leaves private fields out.
DO $$
DECLARE
  v jsonb := public.list_accounts(p_search => 'people fixture');
BEGIN
  IF (v->>'total')::integer <> 8 OR jsonb_array_length(v->'rows') <> 8 THEN
    RAISE EXCEPTION 'Expected eight accounts: %', v->>'total';
  END IF;
  IF v::text LIKE '%09170000000%' OR (v->'rows'->0) ?| ARRAY['last_ip', 'contact_number', 'attendance_qr_code'] THEN
    RAISE EXCEPTION 'The account list carries private fields';
  END IF;
  IF (public.list_accounts(p_search => 'people fixture', p_role => 'staff')->>'total')::integer <> 4
     OR (public.list_accounts(p_search => 'people fixture', p_role => 'comm_welfare')->>'total')::integer <> 1
     OR (public.list_accounts(p_search => 'people fixture', p_state => 'waiting')->>'total')::integer <> 1
     OR (public.list_accounts(p_search => 'people fixture', p_state => 'incomplete')->>'total')::integer <> 1
     OR (public.list_accounts(p_search => 'people fixture', p_state => 'banned')->'rows'->0->>'full_name') <> 'People Fixture 8'
     OR (public.list_accounts(p_program => 'Fixture Program')->>'total')::integer <> 1 THEN
    RAISE EXCEPTION 'An account filter is wrong';
  END IF;
END;
$$;

-- Content staff are recorded too; a change of place alone is not.
SELECT pg_temp.actor('c0110000-0000-4000-8000-000000000004');
INSERT INTO public.announcements (id, title, content, category, status)
VALUES ('c0110000-0000-4000-8000-000000000051', 'Fixture announcement', 'Body', 'general', 'draft');
UPDATE public.announcements SET status = 'published' WHERE id = 'c0110000-0000-4000-8000-000000000051';
DELETE FROM public.announcements WHERE id = 'c0110000-0000-4000-8000-000000000051';
SELECT pg_temp.refused('SELECT public.list_admin_audit()');
SELECT pg_temp.refused('SELECT public.list_accounts()');
SELECT pg_temp.refused($$INSERT INTO public.committee_members (committee_id, full_name) VALUES ('c0110000-0000-4000-8000-000000000021', 'Sneaky')$$);

SELECT pg_temp.actor('c0110000-0000-4000-8000-000000000001');
SELECT public.swap_officer_order('c0110000-0000-4000-8000-000000000043', 'up');

DO $$
DECLARE
  v jsonb := public.list_admin_audit(p_actor => 'c0110000-0000-4000-8000-000000000001');
  v_actions text[] := ARRAY(SELECT row->>'action' FROM jsonb_array_elements(v->'rows') WITH ORDINALITY AS t(row, n) ORDER BY n DESC);
BEGIN
  IF v_actions <> ARRAY['officer.created', 'officer.created', 'officer.created', 'officer.deleted', 'officer.created', 'officer.resigned', 'committee.members_added'] THEN
    RAISE EXCEPTION 'Unexpected audit entries: %', v_actions;
  END IF;
  IF (v->'rows'->0->'details') IS DISTINCT FROM '{"name": "Fixture committee A", "count": 2}'::jsonb
     OR (v->'rows'->0->>'actor_name') <> 'People Fixture 1' OR (v->'rows'->1->>'target_name') <> 'Fixture Treasurer' THEN
    RAISE EXCEPTION 'Audit entries are missing names: %', v->'rows'->0;
  END IF;

  v := public.list_admin_audit(p_kinds => ARRAY['announcement'], p_actor => 'c0110000-0000-4000-8000-000000000004');
  IF (v->>'total')::integer <> 3 OR (v->'rows'->1->>'action') <> 'announcement.published' OR (v->'rows'->0->>'target_name') <> 'Fixture announcement' THEN
    RAISE EXCEPTION 'Announcement changes were not recorded: %', v;
  END IF;
  IF (public.verify_admin_audit_chain()->>'valid') <> 'true' THEN
    RAISE EXCEPTION 'The audit chain broke';
  END IF;
END;
$$;

-- Twenty to a page.
DO $$
DECLARE
  v_first jsonb;
  v_second jsonb;
BEGIN
  FOR n IN 1..25 LOOP
    UPDATE public.committees SET description = 'Round ' || n WHERE id = 'c0110000-0000-4000-8000-000000000022';
  END LOOP;
  v_first := public.list_admin_audit(1, ARRAY['committee']);
  v_second := public.list_admin_audit(2, ARRAY['committee']);
  IF jsonb_array_length(v_first->'rows') <> 20 OR jsonb_array_length(v_second->'rows') < 6
     OR (v_first->'rows'->19->>'sequence')::bigint <= (v_second->'rows'->0->>'sequence')::bigint THEN
    RAISE EXCEPTION 'The log is not paged by twenty';
  END IF;
END;
$$;

-- A student or a visitor sees current officers and members, and cannot change them.
SELECT pg_temp.actor('c0110000-0000-4000-8000-000000000005');
DO $$
BEGIN
  IF (SELECT count(*) FROM public.officers WHERE term = '2090-2091') <> 2 THEN
    RAISE EXCEPTION 'A student can read a resigned officer';
  END IF;
  UPDATE public.officers SET is_active = true WHERE id = 'c0110000-0000-4000-8000-000000000042';
  DELETE FROM public.committee_members WHERE committee_id = 'c0110000-0000-4000-8000-000000000021';
  IF (SELECT count(*) FROM public.committee_members WHERE committee_id = 'c0110000-0000-4000-8000-000000000021') <> 2 THEN
    RAISE EXCEPTION 'A student removed committee members';
  END IF;
END;
$$;
SELECT pg_temp.refused('SELECT public.list_admin_audit()');
SELECT pg_temp.refused('SELECT public.list_accounts()');

RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
SET LOCAL ROLE anon;
DO $$
BEGIN
  IF (SELECT count(*) FROM public.officers WHERE term = '2090-2091') <> 2 THEN
    RAISE EXCEPTION 'A visitor can read a resigned officer';
  END IF;
  IF (SELECT count(*) FROM public.committee_members WHERE committee_id = 'c0110000-0000-4000-8000-000000000021') <> 2 THEN
    RAISE EXCEPTION 'A visitor cannot read committee members';
  END IF;
END;
$$;
SELECT pg_temp.refused('SELECT public.list_accounts()');
SELECT pg_temp.refused($$DELETE FROM public.committee_members$$);
RESET ROLE;

ROLLBACK;
