\set ON_ERROR_STOP on

BEGIN;

DO $live_schema_parity$
DECLARE
  v_bad TEXT;
BEGIN
  -- Realtime: live chat needs both tables published.
  IF (SELECT count(*) FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public'
        AND tablename IN ('conversations', 'messages')) <> 2 THEN
    RAISE EXCEPTION 'supabase_realtime must publish public.conversations and public.messages';
  END IF;

  -- Triggers that production relies on.
  IF (SELECT count(*) FROM pg_trigger
      WHERE NOT tgisinternal AND tgname IN (
        'trigger_populate_message_student_id', 'trigger_update_conversation_last_message_at',
        'trigger_sync_profile_role_to_auth', 'check_profile_metadata_trigger')) <> 4 THEN
    RAISE EXCEPTION 'chat/profile triggers are missing';
  END IF;

  -- Integrity constraints.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_email_key' AND contype = 'u')
     OR NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ip_bans_ip_address_key' AND contype = 'u') THEN
    RAISE EXCEPTION 'profiles.email and ip_bans.ip_address must be unique';
  END IF;

  -- No personal addresses in profile validation.
  IF (SELECT prosrc FROM pg_proc WHERE proname = 'check_profile_metadata'
      AND pronamespace = 'public'::regnamespace) ~* '(gmail|yahoo|outlook|hotmail)' THEN
    RAISE EXCEPTION 'check_profile_metadata must not hard-code personal email addresses';
  END IF;

  -- Trigger helpers are not callable by API roles.
  SELECT string_agg(p.proname, ', ') INTO v_bad
  FROM pg_proc p
  WHERE p.pronamespace = 'public'::regnamespace
    AND p.proname IN ('populate_message_student_id', 'update_conversation_last_message_at',
                      'sync_profile_role_to_auth', 'check_profile_metadata', 'rls_auto_enable')
    AND (has_function_privilege('anon', p.oid, 'EXECUTE')
         OR has_function_privilege('authenticated', p.oid, 'EXECUTE'));
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'API roles can execute trigger/platform helpers: %', v_bad;
  END IF;

  -- anon is read-only everywhere in public.
  SELECT string_agg(c.relname || ':' || priv, ', ') INTO v_bad
  FROM pg_class c
  CROSS JOIN unnest(ARRAY['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) AS priv
  WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm')
    AND has_table_privilege('anon', c.oid, priv);
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'anon holds write privileges: %', v_bad;
  END IF;

  -- Nobody on the API needs TRUNCATE / REFERENCES / TRIGGER.
  SELECT string_agg(r.rolname || ' ' || c.relname || ':' || priv, ', ') INTO v_bad
  FROM pg_class c
  CROSS JOIN unnest(ARRAY['TRUNCATE', 'REFERENCES', 'TRIGGER']) AS priv
  CROSS JOIN (SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')) AS r
  WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')
    AND has_table_privilege(r.rolname, c.oid, priv);
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'API roles hold TRUNCATE/REFERENCES/TRIGGER: %', v_bad;
  END IF;

  -- Every table privilege must be backed by a policy (otherwise it is dead weight
  -- that would silently become exposure if a permissive policy were added later).
  SELECT string_agg(r.rolname || ' ' || c.relname || ':' || cmd, ', ') INTO v_bad
  FROM pg_class c
  CROSS JOIN unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']) AS cmd
  CROSS JOIN (SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')) AS r
  WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')
    AND has_table_privilege(r.rolname, c.oid, cmd)
    AND NOT EXISTS (
      SELECT 1 FROM pg_policies p
      WHERE p.schemaname = 'public' AND p.tablename = c.relname
        AND (p.cmd = cmd OR p.cmd = 'ALL')
        AND (p.roles && ARRAY[r.rolname, 'public']::name[])
    );
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'table privileges without a matching policy: %', v_bad;
  END IF;
END;
$live_schema_parity$;

DO $event_capacity$
DECLARE
  v_event UUID := gen_random_uuid();
  v_registered BIGINT;
  v_slots BIGINT;
BEGIN
  -- Fixtures only: skip FK checks and triggers inside this rolled-back transaction.
  SET LOCAL session_replication_role = replica;
  INSERT INTO public.events (id, title, event_date, registration_required, registration_cap)
  VALUES (v_event, 'capacity fixture', current_date, true, 5);
  INSERT INTO public.event_registrations (event_id, profile_id, status)
  VALUES (v_event, gen_random_uuid(), 'confirmed'),
         (v_event, gen_random_uuid(), 'pending'),
         (v_event, gen_random_uuid(), 'cancelled');

  -- A signed-out visitor must see correct capacity (2 active registrations of 5)...
  SET LOCAL ROLE anon;
  SELECT registered_count, slots_left INTO v_registered, v_slots
  FROM public.events_with_slots WHERE id = v_event;
  RESET ROLE;
  IF v_registered IS DISTINCT FROM 2 OR v_slots IS DISTINCT FROM 3 THEN
    RAISE EXCEPTION 'public capacity is wrong: registered=%, slots_left=%', v_registered, v_slots;
  END IF;

  -- ...a signed-in user must see the same numbers...
  SET LOCAL ROLE authenticated;
  SELECT registered_count, slots_left INTO v_registered, v_slots
  FROM public.events_with_slots WHERE id = v_event;
  RESET ROLE;
  IF v_registered IS DISTINCT FROM 2 OR v_slots IS DISTINCT FROM 3 THEN
    RAISE EXCEPTION 'capacity differs for signed-in users: registered=%, slots_left=%', v_registered, v_slots;
  END IF;

  -- ...but the view must not become a way to read registrations or identities.
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'events_with_slots'
      AND column_name IN ('profile_id', 'attendance_token', 'recipient_email', 'status')
  ) THEN
    RAISE EXCEPTION 'events_with_slots must not expose registration or identity columns';
  END IF;

  -- And visitors still cannot read registrations directly.
  SET LOCAL ROLE anon;
  BEGIN
    PERFORM 1 FROM public.event_registrations LIMIT 1;
    RESET ROLE;
    RAISE EXCEPTION 'anon can read event_registrations';
  EXCEPTION WHEN insufficient_privilege THEN
    RESET ROLE;
  END;
END;
$event_capacity$;

ROLLBACK;
