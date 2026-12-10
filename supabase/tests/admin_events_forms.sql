\set ON_ERROR_STOP on

-- Custom registration forms, anonymous evaluations, registrants and the scanner.
BEGIN;

CREATE FUNCTION pg_temp.actor(p_id uuid) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
$$;

-- Runs a statement that must fail with this message.
CREATE FUNCTION pg_temp.fails(p_sql text, p_message text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE p_sql;
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%' || p_message || '%' THEN RETURN; END IF;
    RAISE EXCEPTION 'Expected %, got % from: %', p_message, SQLERRM, p_sql;
  END;
  RAISE EXCEPTION 'Did not fail with %: %', p_message, p_sql;
END;
$$;

-- 1 DevCom Head, 2 Registration, 3 Content, 4 Welfare, 5 to 9 and 0 students, where 0 is not verified.
INSERT INTO auth.users (instance_id, id, aud, role, email, raw_app_meta_data, raw_user_meta_data)
SELECT '00000000-0000-0000-0000-000000000000', ('e0110000-0000-4000-8000-00000000000' || n)::uuid,
       'authenticated', 'authenticated', 'events-fixture-' || n || '@umak.edu.ph', '{}', '{}'
FROM generate_series(0, 9) AS n;

UPDATE public.profiles SET
  role = CASE right(id::text, 1) WHEN '1' THEN 'devcom_head' WHEN '2' THEN 'comm_registration' WHEN '3' THEN 'comm_content'
    WHEN '4' THEN 'comm_welfare' ELSE 'student' END,
  status = CASE WHEN right(id::text, 1) = '0' THEN 'pending' ELSE 'approved' END,
  profile_complete = true, full_name = 'Events Fixture ' || right(id::text, 1),
  student_number = 'K9990000' || right(id::text, 1), program = 'BSCS', year_level = 2, section = 'ACSAD',
  attendance_qr_code = 'CCIS-PASS-e0110000-0000-4000-8000-0000000000a' || right(id::text, 1)
WHERE id::text LIKE 'e0110000-0000-4000-8000-00000000000_';

SET LOCAL ROLE authenticated;

-- Content adds two events and writes the forms. Only the first one emails subscribers.
SELECT pg_temp.actor('e0110000-0000-4000-8000-000000000003');
INSERT INTO public.events (id, title, event_date, registration_required, registration_cap, email_subscribers) VALUES
  ('e0110000-0000-4000-8000-0000000000e1', 'Fixture Workshop', current_date + 5, true, 6, true),
  ('e0110000-0000-4000-8000-0000000000e2', 'Fixture Assembly', current_date + 5, false, NULL, false);

SELECT public.save_event_form('e0110000-0000-4000-8000-0000000000e1', 'registration', '[
  {"id": "team-name", "type": "short", "label": "Team name", "required": true},
  {"id": "shirt", "type": "dropdown", "label": "Shirt size", "options": ["S", "M", "L"]},
  {"id": "agree", "type": "likert", "label": "How ready are you?", "rows": ["Coding", "Design"], "columns": ["Not yet", "Ready"], "required": true},
  {"id": "waiver", "type": "file", "label": "Signed waiver"},
  {"id": "players", "type": "number", "label": "Players", "min": 1, "max": 5}
]', true, 'Tell us about your team.');

-- Forms that make no sense are refused.
SELECT pg_temp.fails(format('SELECT public.save_event_form(%L, %L, %L, true)', 'e0110000-0000-4000-8000-0000000000e2', 'evaluation', v.form), v.message)
FROM (VALUES
  ('[]', 'FORM_EMPTY'),
  ('[{"id": "only-title", "type": "heading", "label": "Part 1"}]', 'FORM_EMPTY'),
  ('[{"id": "same-id", "type": "short", "label": "A"}, {"id": "same-id", "type": "short", "label": "B"}]', 'INVALID_FORM'),
  ('[{"id": "no-options", "type": "choice", "label": "A"}]', 'INVALID_FORM'),
  ('[{"id": "twice", "type": "choice", "label": "A", "options": ["x", "x"]}]', 'INVALID_FORM'),
  ('[{"id": "named-file", "type": "file", "label": "Your ID"}]', 'INVALID_FORM'),
  ('[{"id": "odd-type", "type": "video", "label": "A"}]', 'INVALID_FORM'),
  ('{"id": "not-a-list"}', 'INVALID_FORM')
) AS v(form, message);

-- Registration reads forms but does not write them, and a student does neither.
SELECT pg_temp.actor('e0110000-0000-4000-8000-000000000002');
SELECT pg_temp.fails($q$SELECT public.save_event_form('e0110000-0000-4000-8000-0000000000e1', 'registration', '[]', false)$q$, 'FORBIDDEN');
SELECT pg_temp.actor('e0110000-0000-4000-8000-000000000005');
SELECT pg_temp.fails($q$SELECT public.save_event_form('e0110000-0000-4000-8000-0000000000e1', 'registration', '[]', false)$q$, 'FORBIDDEN');
SELECT pg_temp.fails($q$INSERT INTO public.event_forms (event_id, kind) VALUES ('e0110000-0000-4000-8000-0000000000e2', 'evaluation')$q$, 'permission denied');

-- A student must answer what the form asks, with the answers it offers.
SELECT pg_temp.fails($q$SELECT public.register_for_event('e0110000-0000-4000-8000-0000000000e1', 'e0110000-0000-4000-8000-000000000005')$q$, 'FORM_REQUIRED');
SELECT pg_temp.fails(format('SELECT public.register_for_event(%L, %L, %L)', 'e0110000-0000-4000-8000-0000000000e1', 'e0110000-0000-4000-8000-000000000005', v.answers), v.message)
FROM (VALUES
  ('{}', 'ANSWER_REQUIRED'),
  ('{"team-name": "  ", "agree": {"Coding": "Ready", "Design": "Ready"}}', 'ANSWER_REQUIRED'),
  ('{"team-name": "Herons", "agree": {"Coding": "Ready"}}', 'ANSWER_REQUIRED'),
  ('{"team-name": "Herons", "agree": {"Coding": "Maybe", "Design": "Ready"}}', 'ANSWER_INVALID'),
  ('{"team-name": "Herons", "agree": {"Coding": "Ready", "Design": "Ready"}, "shirt": "XXL"}', 'ANSWER_INVALID'),
  ('{"team-name": "Herons", "agree": {"Coding": "Ready", "Design": "Ready"}, "players": 9}', 'ANSWER_INVALID'),
  ('{"team-name": 5, "agree": {"Coding": "Ready", "Design": "Ready"}}', 'ANSWER_INVALID'),
  ('{"team-name": "Herons", "agree": {"Coding": "Ready", "Design": "Ready"}, "waiver": "e0110000-0000-4000-8000-0000000000ff"}', 'ANSWER_INVALID')
) AS v(answers, message);

-- Two students prepare files; neither can use or see the other's.
SELECT pg_temp.fails($q$SELECT public.add_event_form_file('e0110000-0000-4000-8000-0000000000e1', 'team-name', 'a.pdf', 'application/pdf', 100)$q$, 'FORM_CLOSED');
SELECT pg_temp.fails($q$SELECT public.add_event_form_file('e0110000-0000-4000-8000-0000000000e1', 'waiver', 'a.svg', 'image/svg+xml', 100)$q$, 'INVALID_FILE');
CREATE TEMP TABLE fixture_files AS
  SELECT 5 AS owner, public.add_event_form_file('e0110000-0000-4000-8000-0000000000e1', 'waiver', 'waiver.pdf', 'application/pdf', 1000) AS file;
SELECT pg_temp.actor('e0110000-0000-4000-8000-000000000006');
INSERT INTO fixture_files SELECT 6, public.add_event_form_file('e0110000-0000-4000-8000-0000000000e1', 'waiver', '', 'image/webp', 1000);
SELECT pg_temp.actor('e0110000-0000-4000-8000-000000000000');
SELECT pg_temp.fails($q$SELECT public.add_event_form_file('e0110000-0000-4000-8000-0000000000e1', 'waiver', 'a.pdf', 'application/pdf', 100)$q$, 'APPROVED_PROFILE_REQUIRED');
SELECT pg_temp.actor('e0110000-0000-4000-8000-000000000005');
SELECT pg_temp.fails(format('SELECT public.register_for_event(%L, %L, %L)', 'e0110000-0000-4000-8000-0000000000e1', 'e0110000-0000-4000-8000-000000000005',
  jsonb_build_object('team-name', 'Herons', 'agree', '{"Coding": "Ready", "Design": "Ready"}'::jsonb, 'waiver', file->>'id')), 'ANSWER_INVALID')
FROM fixture_files WHERE owner = 6;
SELECT public.register_for_event('e0110000-0000-4000-8000-0000000000e1', 'e0110000-0000-4000-8000-000000000005',
  jsonb_build_object('team-name', ' Herons ', 'shirt', 'M', 'agree', '{"Coding": "Ready", "Design": "Not yet"}'::jsonb, 'waiver', file->>'id', 'unknown', 'dropped'))
FROM fixture_files WHERE owner = 5;

DO $$
DECLARE
  v_answers jsonb;
BEGIN
  SELECT answers INTO STRICT v_answers FROM public.event_form_responses;
  IF v_answers->>'team-name' <> 'Herons' OR v_answers ? 'unknown' OR v_answers->'agree'->>'Design' <> 'Not yet' THEN
    RAISE EXCEPTION 'Answers were not saved as given: %', v_answers;
  END IF;
  IF (SELECT count(*) FROM public.event_form_files) <> 1 OR (SELECT registration_id FROM public.event_form_files) IS NULL THEN
    RAISE EXCEPTION 'A student sees other files, or a sent file is not attached';
  END IF;
  -- A sent file can no longer be pulled back.
  IF public.remove_event_form_file((SELECT id FROM public.event_form_files)) IS NOT NULL THEN RAISE EXCEPTION 'A sent file was removed'; END IF;
END;
$$;

-- Another student sees none of it, and may drop their own unused file only.
SELECT pg_temp.actor('e0110000-0000-4000-8000-000000000006');
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.event_form_responses) THEN RAISE EXCEPTION 'A student reads another student''s answers'; END IF;
  IF (SELECT count(*) FROM public.event_form_files) <> 1 THEN RAISE EXCEPTION 'A student reads another student''s files'; END IF;
  IF public.remove_event_form_file((SELECT (file->>'id')::uuid FROM fixture_files WHERE owner = 5)) IS NOT NULL THEN RAISE EXCEPTION 'A student removed another''s file'; END IF;
  IF public.remove_event_form_file((SELECT (file->>'id')::uuid FROM fixture_files WHERE owner = 6)) NOT LIKE 'event-forms/%.webp' THEN RAISE EXCEPTION 'Own unused file was not removed'; END IF;
END;
$$;
SELECT pg_temp.fails($q$SELECT public.list_event_registrants('e0110000-0000-4000-8000-0000000000e1')$q$, 'FORBIDDEN');
SELECT pg_temp.fails($q$SELECT public.check_in_pass('e0110000-0000-4000-8000-0000000000e1', NULL, NULL, 'K99900006')$q$, 'FORBIDDEN');
SELECT pg_temp.fails($q$SELECT public.set_registration_status(ARRAY['e0110000-0000-4000-8000-000000000006']::uuid[], 'attended')$q$, 'FORBIDDEN');
SELECT pg_temp.fails($q$SELECT public.get_event_evaluation('e0110000-0000-4000-8000-0000000000e1')$q$, 'FORBIDDEN');
SELECT pg_temp.fails($q$SELECT count(*) FROM internal.event_evaluation_answers$q$, 'permission denied');
SELECT pg_temp.fails($q$SELECT public.event_form_sweep_candidates(5)$q$, 'permission denied');
SELECT pg_temp.fails($q$SELECT public.register_for_event('e0110000-0000-4000-8000-0000000000e2', 'e0110000-0000-4000-8000-000000000006')$q$, 'EVENT_DOES_NOT_REQUIRE_REGISTRATION');
SELECT public.register_for_event('e0110000-0000-4000-8000-0000000000e1', 'e0110000-0000-4000-8000-000000000006', '{"team-name": "Owls", "agree": {"Coding": "Ready", "Design": "Ready"}}');

-- Answered questions stay: they may be hidden or reworded, not removed or turned into something else.
SELECT pg_temp.actor('e0110000-0000-4000-8000-000000000003');
SELECT pg_temp.fails($q$SELECT public.save_event_form('e0110000-0000-4000-8000-0000000000e1', 'registration', '[{"id": "team-name", "type": "short", "label": "Team"}]', true)$q$, 'QUESTION_HAS_ANSWERS');
SELECT public.save_event_form('e0110000-0000-4000-8000-0000000000e1', 'registration', (
  SELECT jsonb_agg(CASE WHEN question->>'id' = 'agree' THEN question || '{"archived": true}' ELSE question END)
  FROM public.event_forms, jsonb_array_elements(questions) AS question WHERE event_id = 'e0110000-0000-4000-8000-0000000000e1' AND kind = 'registration'), true);
SELECT public.save_event_form('e0110000-0000-4000-8000-0000000000e1', 'evaluation', '[
  {"id": "overall", "type": "rating", "label": "Overall", "required": true},
  {"id": "comment", "type": "paragraph", "label": "What should we improve?"}
]', true);

-- Registration works the list and the door.
SELECT pg_temp.actor('e0110000-0000-4000-8000-000000000002');
DO $$
DECLARE
  v_event constant uuid := 'e0110000-0000-4000-8000-0000000000e1';
  v_list jsonb;
  v_scan jsonb;
  v_ticket uuid;
  v_other uuid;
BEGIN
  v_list := public.list_event_registrants(v_event, NULL, NULL, 'name');
  IF (v_list->>'total')::integer <> 2 OR v_list->'rows'->0->>'full_name' <> 'Events Fixture 5'
     OR v_list->'rows'->0->'answers'->>'shirt' <> 'M' OR v_list->'rows'->0 ? 'place' OR v_list->'counts' <> '{"going": 2, "attended": 0, "walk_in": 0, "cancelled": 0}' THEN
    RAISE EXCEPTION 'Unexpected registrants: %', v_list;
  END IF;
  v_ticket := (v_list->'rows'->0->>'id')::uuid;
  v_other := (v_list->'rows'->1->>'id')::uuid;
  IF (public.list_event_registrants(v_event, 'K99900006')->>'total')::integer <> 1 THEN RAISE EXCEPTION 'Search by student number failed'; END IF;

  -- A ticket opens its own event only.
  v_scan := public.check_in_pass('e0110000-0000-4000-8000-0000000000e2', v_ticket);
  IF v_scan->>'outcome' <> 'wrong_event' OR v_scan->>'ticket_event' <> 'Fixture Workshop' THEN RAISE EXCEPTION 'A ticket for another event was accepted: %', v_scan; END IF;
  IF EXISTS (SELECT 1 FROM public.event_registrations WHERE event_id = 'e0110000-0000-4000-8000-0000000000e2') THEN RAISE EXCEPTION 'A refused ticket left a record'; END IF;
  v_scan := public.check_in_pass(v_event, v_ticket);
  IF v_scan->>'outcome' <> 'in' OR NOT (v_scan->>'registered')::boolean OR (v_scan->>'attended')::integer <> 1 THEN RAISE EXCEPTION 'Ticket was not let in: %', v_scan; END IF;
  IF public.check_in_pass(v_event, v_ticket)->>'outcome' <> 'already' THEN RAISE EXCEPTION 'A ticket was used twice'; END IF;

  -- The attendance pass and a typed student number.
  v_scan := public.check_in_pass(v_event, NULL, 'CCIS-PASS-e0110000-0000-4000-8000-0000000000a7');
  IF v_scan->>'outcome' <> 'in' OR (v_scan->>'registered')::boolean THEN RAISE EXCEPTION 'A pass was not let in as a walk-in: %', v_scan; END IF;
  IF public.check_in_pass(v_event, NULL, NULL, ' k99900008 ')->>'outcome' <> 'in' THEN RAISE EXCEPTION 'A student number was not let in'; END IF;
  IF public.check_in_pass(v_event, NULL, NULL, 'K99900000')->>'outcome' <> 'not_verified' THEN RAISE EXCEPTION 'An unverified student was let in'; END IF;
  IF public.check_in_pass(v_event, NULL, 'CCIS-PASS-nobody')->>'outcome' <> 'not_found' THEN RAISE EXCEPTION 'A made-up pass was let in'; END IF;
  IF public.check_in_pass(v_event)->>'outcome' <> 'not_found' THEN RAISE EXCEPTION 'An empty scan was let in'; END IF;

  -- Cancelling, being refused at the door, and coming back.
  IF public.set_registration_status(ARRAY[v_other], 'cancelled') <> 1 THEN RAISE EXCEPTION 'Was not cancelled'; END IF;
  IF public.set_registration_status(ARRAY[v_other], 'attended') <> 0 THEN RAISE EXCEPTION 'A cancelled registration attended'; END IF;
  IF public.check_in_pass(v_event, v_other)->>'outcome' <> 'cancelled' THEN RAISE EXCEPTION 'A cancelled ticket was let in'; END IF;
  IF public.set_registration_status(ARRAY[v_other], 'confirmed') <> 1 THEN RAISE EXCEPTION 'Was not restored'; END IF;
  IF public.set_registration_status(ARRAY[v_other], 'attended') <> 1 THEN RAISE EXCEPTION 'Was not marked as attended'; END IF;
  IF (SELECT attended_at FROM public.event_registrations WHERE id = v_other) IS NULL THEN RAISE EXCEPTION 'No attendance time was kept'; END IF;
  v_list := public.list_event_registrants(v_event, NULL, 'walk_in');
  IF (v_list->>'total')::integer <> 2 OR v_list->'counts' <> '{"going": 0, "attended": 4, "walk_in": 2, "cancelled": 0}' THEN RAISE EXCEPTION 'Unexpected walk-ins: %', v_list; END IF;
END;
$$;
SELECT pg_temp.fails($q$SELECT public.get_event_evaluation('e0110000-0000-4000-8000-0000000000e1')$q$, 'FORBIDDEN');

-- A full event refuses a student coming back.
SELECT pg_temp.actor('e0110000-0000-4000-8000-000000000001');
UPDATE public.events SET registration_cap = 4 WHERE id = 'e0110000-0000-4000-8000-0000000000e1';
SELECT pg_temp.actor('e0110000-0000-4000-8000-000000000009');
SELECT pg_temp.fails($q$SELECT public.register_for_event('e0110000-0000-4000-8000-0000000000e1', 'e0110000-0000-4000-8000-000000000009', '{"team-name": "Late"}')$q$, 'EVENT_FULL');
SELECT pg_temp.fails($q$SELECT public.submit_event_evaluation('e0110000-0000-4000-8000-0000000000e1', '{"overall": 5}')$q$, 'ATTENDEES_ONLY');
SELECT pg_temp.actor('e0110000-0000-4000-8000-000000000002');
SELECT public.check_in_pass('e0110000-0000-4000-8000-0000000000e1', NULL, NULL, 'K99900009');

-- Attendees answer once each, and the fifth answer opens the results.
DO $$
DECLARE
  v_student integer;
  v_seen jsonb;
BEGIN
  FOR v_student IN 5..9 LOOP
    PERFORM pg_temp.actor(('e0110000-0000-4000-8000-00000000000' || v_student)::uuid);
    IF public.list_my_evaluations()->0->>'title' <> 'Fixture Workshop' THEN RAISE EXCEPTION 'Student % was not asked', v_student; END IF;
    PERFORM public.submit_event_evaluation('e0110000-0000-4000-8000-0000000000e1',
      jsonb_build_object('overall', v_student - 4, 'comment', CASE WHEN v_student = 7 THEN 'More snacks' END));
    IF public.list_my_evaluations() <> '[]' THEN RAISE EXCEPTION 'Student % is asked twice', v_student; END IF;
    IF (SELECT count(*) FROM public.event_evaluation_receipts) <> 1 THEN RAISE EXCEPTION 'Student % sees who answered', v_student; END IF;
    IF v_student IN (8, 9) THEN
      PERFORM pg_temp.actor('e0110000-0000-4000-8000-000000000003');
      v_seen := public.get_event_evaluation('e0110000-0000-4000-8000-0000000000e1');
      IF v_student = 8 AND (v_seen->'results' <> 'null' OR v_seen->>'answered' <> '4') THEN RAISE EXCEPTION 'Results show before five answers: %', v_seen; END IF;
      IF v_student = 9 AND (v_seen->'results'->'overall' <> '[1, 2, 3, 4, 5]' OR v_seen->'results'->'comment' <> '["More snacks"]') THEN
        RAISE EXCEPTION 'Unexpected results: %', v_seen;
      END IF;
      IF v_seen::text LIKE '%Fixture%' OR v_seen::text LIKE '%e0110000%' THEN RAISE EXCEPTION 'Results name a student'; END IF;
    END IF;
  END LOOP;
END;
$$;
SELECT pg_temp.actor('e0110000-0000-4000-8000-000000000005');
SELECT pg_temp.fails($q$SELECT public.submit_event_evaluation('e0110000-0000-4000-8000-0000000000e1', '{"overall": 5}')$q$, 'ALREADY_ANSWERED');

-- A closed form is out of a student's sight.
SELECT pg_temp.actor('e0110000-0000-4000-8000-000000000003');
SELECT public.save_event_form('e0110000-0000-4000-8000-0000000000e1', 'evaluation', (SELECT questions FROM public.event_forms WHERE kind = 'evaluation'), false);
SELECT pg_temp.actor('e0110000-0000-4000-8000-000000000005');
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.event_forms WHERE kind = 'evaluation') THEN RAISE EXCEPTION 'A student reads a closed form'; END IF;
END;
$$;

SET LOCAL ROLE anon;
SELECT pg_temp.fails($q$SELECT count(*) FROM public.event_forms$q$, 'permission denied');
SELECT pg_temp.fails($q$SELECT public.list_my_evaluations()$q$, 'permission denied');

-- Behind the scenes: emails, the audit log, and the clean-up of stored files.
RESET ROLE;
DO $$
BEGIN
  IF (SELECT count(*) FROM internal.email_outbox WHERE source_id::text LIKE 'e0110000%') <> 1 THEN RAISE EXCEPTION 'Subscribers were emailed without being asked to be'; END IF;
  IF (SELECT array_agg(DISTINCT action ORDER BY action) FROM internal.admin_audit_entries WHERE target_id = 'e0110000-0000-4000-8000-0000000000e1')
     <> ARRAY['event.attendance_marked', 'event.created', 'event.form_saved', 'event.registration_cancelled', 'event.registration_restored', 'event.updated'] THEN
    RAISE EXCEPTION 'The audit log misses an action';
  END IF;
  UPDATE public.event_form_files SET created_at = now() - interval '2 days';
  IF EXISTS (SELECT 1 FROM public.event_form_sweep_candidates()) THEN RAISE EXCEPTION 'A sent file would be cleaned up'; END IF;
  DELETE FROM public.events WHERE id = 'e0110000-0000-4000-8000-0000000000e1';
  IF (SELECT count(*) FROM public.event_form_sweep_candidates()) <> 1 THEN RAISE EXCEPTION 'A deleted event''s file is not cleaned up'; END IF;
  IF public.event_form_forget_files(ARRAY(SELECT id FROM public.event_form_sweep_candidates())) <> 1 THEN RAISE EXCEPTION 'The file was not forgotten'; END IF;
  IF EXISTS (SELECT 1 FROM internal.event_evaluation_answers WHERE event_id = 'e0110000-0000-4000-8000-0000000000e1') THEN RAISE EXCEPTION 'Answers outlived their event'; END IF;
END;
$$;

ROLLBACK;
