BEGIN;

CREATE TABLE internal.site_activity (
  browser_id uuid PRIMARY KEY,
  account_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  seen_at timestamptz NOT NULL
);

CREATE INDEX site_activity_seen_idx ON internal.site_activity (seen_at);
CREATE INDEX site_activity_account_idx ON internal.site_activity (account_id) WHERE account_id IS NOT NULL;
ALTER TABLE internal.site_activity ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.record_site_activity(p_browser_id uuid, p_account_id uuid, p_new_ip_key text DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := clock_timestamp();
  v_retry integer;
BEGIN
  IF p_new_ip_key IS NOT NULL THEN
    v_retry := internal.consume_rate_limit('site_activity_browser', p_new_ip_key, 1200, 60);
    IF v_retry > 0 THEN RETURN v_retry; END IF;
  END IF;

  INSERT INTO internal.site_activity AS activity (browser_id, account_id, seen_at)
  VALUES (p_browser_id, p_account_id, v_now)
  ON CONFLICT (browser_id) DO UPDATE
  SET account_id = EXCLUDED.account_id, seen_at = EXCLUDED.seen_at
  WHERE activity.seen_at < EXCLUDED.seen_at
    AND (activity.account_id IS DISTINCT FROM EXCLUDED.account_id
         OR activity.seen_at <= EXCLUDED.seen_at - interval '50 seconds');
  RETURN 0;
END;
$$;

CREATE FUNCTION internal.prune_site_activity()
RETURNS void
LANGUAGE sql
SET search_path = ''
AS $$
  DELETE FROM internal.site_activity WHERE seen_at < now() - interval '15 minutes';
  DELETE FROM internal.rate_limits
  WHERE operation = 'site_activity_browser' AND updated_at < now() - interval '15 minutes';
$$;

DO $$
BEGIN
  IF to_regprocedure('cron.schedule(text,text,text)') IS NOT NULL THEN
    PERFORM cron.schedule('ccis-site-activity-prune', '*/10 * * * *', 'SELECT internal.prune_site_activity()');
  END IF;
END;
$$;

CREATE FUNCTION public.get_admin_activity_summary(p_include_showcase boolean DEFAULT false, p_include_active boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := public.get_user_role();
  v_messages bigint;
  v_showcase bigint;
  v_verification bigint;
  v_active bigint;
BEGIN
  IF v_role IS NULL OR v_role NOT IN ('devcom_head', 'officer', 'comm_registration', 'comm_content', 'comm_photobooth') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  IF v_role IN ('devcom_head', 'officer') THEN
    SELECT count(DISTINCT conversation_id) INTO v_messages
    FROM public.messages WHERE sender_role = 'student' AND NOT read_by_admin;
    IF p_include_showcase THEN
      SELECT count(*) INTO v_showcase FROM public.showcase_posts WHERE status = 'pending';
    END IF;
  END IF;

  IF v_role IN ('devcom_head', 'comm_registration') THEN
    SELECT count(*) INTO v_verification FROM public.profiles WHERE status = 'pending' AND profile_complete;
  END IF;

  IF p_include_active THEN
    SELECT count(DISTINCT account_id) + count(*) FILTER (WHERE account_id IS NULL) INTO v_active
    FROM internal.site_activity WHERE seen_at >= statement_timestamp() - interval '2 minutes';
  END IF;

  RETURN jsonb_build_object('messages', v_messages, 'showcase', v_showcase, 'verification', v_verification, 'active', v_active);
END;
$$;

CREATE TABLE internal.admin_audit_entries (
  sequence bigint PRIMARY KEY CHECK (sequence > 0),
  occurred_at timestamptz NOT NULL,
  actor_id uuid NOT NULL,
  actor_role text NOT NULL,
  action text NOT NULL,
  target_id uuid NOT NULL,
  details jsonb NOT NULL,
  previous_hash bytea NOT NULL CHECK (octet_length(previous_hash) = 32),
  entry_hash bytea NOT NULL CHECK (octet_length(entry_hash) = 32)
);

CREATE INDEX admin_audit_actor_idx ON internal.admin_audit_entries (actor_id, sequence DESC);
CREATE INDEX admin_audit_action_idx ON internal.admin_audit_entries (action, sequence DESC);
CREATE INDEX admin_audit_date_idx ON internal.admin_audit_entries (occurred_at);
CREATE UNIQUE INDEX admin_audit_delete_once_idx ON internal.admin_audit_entries (target_id) WHERE action = 'account.deleted';
ALTER TABLE internal.admin_audit_entries ENABLE ROW LEVEL SECURITY;

CREATE TABLE internal.admin_audit_head (
  singleton boolean PRIMARY KEY CHECK (singleton),
  sequence bigint NOT NULL CHECK (sequence >= 0),
  entry_hash bytea NOT NULL CHECK (octet_length(entry_hash) = 32)
);

ALTER TABLE internal.admin_audit_head ENABLE ROW LEVEL SECURITY;
INSERT INTO internal.admin_audit_head VALUES (true, 0, decode(repeat('00', 32), 'hex'));

CREATE FUNCTION internal.admin_audit_digest(p_entry internal.admin_audit_entries)
RETURNS bytea
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT extensions.digest(convert_to(jsonb_build_array(
    1, p_entry.sequence, to_char(p_entry.occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    p_entry.actor_id, p_entry.actor_role, p_entry.action, p_entry.target_id, p_entry.details,
    encode(p_entry.previous_hash, 'hex')
  )::text, 'UTF8'), 'sha256');
$$;

CREATE FUNCTION internal.append_admin_audit(
  p_actor uuid, p_role text, p_action text, p_target uuid, p_details jsonb
)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_head internal.admin_audit_head;
  v_entry internal.admin_audit_entries;
BEGIN
  SELECT * INTO STRICT v_head FROM internal.admin_audit_head WHERE singleton FOR UPDATE;
  IF p_action = 'account.deleted' AND EXISTS (
    SELECT 1 FROM internal.admin_audit_entries WHERE action = p_action AND target_id = p_target
  ) THEN RETURN; END IF;

  v_entry.sequence := v_head.sequence + 1;
  v_entry.occurred_at := clock_timestamp();
  v_entry.actor_id := p_actor;
  v_entry.actor_role := p_role;
  v_entry.action := p_action;
  v_entry.target_id := p_target;
  v_entry.details := p_details;
  v_entry.previous_hash := v_head.entry_hash;
  v_entry.entry_hash := internal.admin_audit_digest(v_entry);

  INSERT INTO internal.admin_audit_entries SELECT v_entry.*;
  UPDATE internal.admin_audit_head
    SET sequence = v_entry.sequence, entry_hash = v_entry.entry_hash WHERE singleton;
END;
$$;

CREATE FUNCTION internal.audit_profile_admin_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := public.get_user_role();
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL THEN RETURN NULL; END IF;

  IF v_role IN ('devcom_head', 'comm_registration') AND OLD.status IS DISTINCT FROM NEW.status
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

CREATE TRIGGER audit_profile_admin_change
AFTER UPDATE OF status, profile_complete, role, position, banned, banned_until ON public.profiles
FOR EACH ROW
WHEN ((OLD.status, OLD.profile_complete, OLD.role, OLD.position, OLD.banned, OLD.banned_until)
   IS DISTINCT FROM (NEW.status, NEW.profile_complete, NEW.role, NEW.position, NEW.banned, NEW.banned_until))
EXECUTE FUNCTION internal.audit_profile_admin_change();

CREATE FUNCTION internal.audit_showcase_decision()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := public.get_user_role();
BEGIN
  IF v_role IN ('devcom_head', 'officer') AND NEW.reviewed_by = auth.uid()
     AND NEW.status IN ('approved', 'rejected', 'hidden') THEN
    PERFORM internal.append_admin_audit(auth.uid(), v_role, 'showcase.' || NEW.status, NEW.id,
      jsonb_build_object('from', OLD.status, 'to', NEW.status));
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER audit_showcase_decision
AFTER UPDATE OF status, reviewed_at, reviewed_by ON public.showcase_posts FOR EACH ROW
WHEN ((OLD.status, OLD.reviewed_at, OLD.reviewed_by) IS DISTINCT FROM (NEW.status, NEW.reviewed_at, NEW.reviewed_by))
EXECUTE FUNCTION internal.audit_showcase_decision();

CREATE FUNCTION internal.audit_concern_reply()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := public.get_user_role();
BEGIN
  IF v_role IN ('devcom_head', 'officer') AND NEW.sender_id = auth.uid() THEN
    PERFORM internal.append_admin_audit(auth.uid(), v_role, 'concern.replied', NEW.conversation_id,
      jsonb_build_object('message_id', NEW.id));
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER audit_concern_reply
AFTER INSERT ON public.messages FOR EACH ROW WHEN (NEW.sender_role = 'admin')
EXECUTE FUNCTION internal.audit_concern_reply();

CREATE OR REPLACE FUNCTION public.mark_messages_read_by_admin(p_message_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := public.get_user_role();
  v_conversation record;
  v_total integer := 0;
BEGIN
  IF v_role IS NULL OR v_role NOT IN ('devcom_head', 'officer') THEN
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

CREATE FUNCTION public.finish_audited_account_deletion(p_target uuid, p_actor uuid, p_lock_id text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_deletion public.account_deletion_tombstones;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_actor AND role = 'devcom_head') THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_deletion FROM public.account_deletion_tombstones WHERE user_id = p_target FOR UPDATE;
  IF NOT FOUND OR p_lock_id IS NULL OR v_deletion.lock_id IS DISTINCT FROM p_lock_id
     OR NOT (v_deletion.storage_deleted AND v_deletion.public_data_deleted AND v_deletion.auth_deleted) THEN
    RAISE EXCEPTION 'DELETION_INCOMPLETE';
  END IF;

  PERFORM internal.append_admin_audit(p_actor, 'devcom_head', 'account.deleted', p_target, '{}'::jsonb);
  UPDATE public.account_deletion_tombstones SET lock_id = NULL, lock_expires_at = NULL WHERE user_id = p_target;
END;
$$;

CREATE FUNCTION public.list_admin_audit_entries(
  p_before bigint DEFAULT NULL, p_from timestamptz DEFAULT NULL, p_until timestamptz DEFAULT NULL,
  p_action text DEFAULT NULL, p_actor uuid DEFAULT NULL
)
RETURNS TABLE (
  sequence bigint, occurred_at timestamptz, actor_id uuid, actor_role text,
  action text, target_id uuid, details jsonb, previous_hash text, entry_hash text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF public.get_user_role() IS DISTINCT FROM 'devcom_head' THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY SELECT e.sequence, e.occurred_at, e.actor_id, e.actor_role, e.action, e.target_id, e.details,
    encode(e.previous_hash, 'hex'), encode(e.entry_hash, 'hex')
  FROM internal.admin_audit_entries AS e
  WHERE (p_before IS NULL OR e.sequence < p_before)
    AND (p_from IS NULL OR e.occurred_at >= p_from) AND (p_until IS NULL OR e.occurred_at < p_until)
    AND (p_action IS NULL OR e.action = p_action) AND (p_actor IS NULL OR e.actor_id = p_actor)
  ORDER BY e.sequence DESC LIMIT 26;
END;
$$;

CREATE FUNCTION public.verify_admin_audit_chain()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_head internal.admin_audit_head;
  v_count bigint;
  v_last_hash bytea;
  v_broken bigint;
BEGIN
  IF public.get_user_role() IS DISTINCT FROM 'devcom_head' THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_head FROM internal.admin_audit_head WHERE singleton;
  WITH ordered AS (
    SELECT e.sequence, e.previous_hash, e.entry_hash, internal.admin_audit_digest(e) AS expected_hash,
      lag(e.entry_hash, 1, decode(repeat('00', 32), 'hex')) OVER (ORDER BY e.sequence) AS prior_hash,
      row_number() OVER (ORDER BY e.sequence) AS expected_sequence
    FROM internal.admin_audit_entries AS e
  )
  SELECT count(*), min(sequence) FILTER (
    WHERE sequence <> expected_sequence OR previous_hash <> prior_hash OR entry_hash <> expected_hash
  ) INTO v_count, v_broken FROM ordered;
  SELECT e.entry_hash INTO v_last_hash FROM internal.admin_audit_entries AS e ORDER BY e.sequence DESC LIMIT 1;
  RETURN jsonb_build_object(
    'valid', v_broken IS NULL AND v_head.sequence IS NOT DISTINCT FROM v_count
      AND v_head.entry_hash IS NOT DISTINCT FROM coalesce(v_last_hash, decode(repeat('00', 32), 'hex')),
    'checked', v_count, 'broken_at', v_broken, 'checked_at', statement_timestamp()
  );
END;
$$;

REVOKE ALL ON internal.site_activity, internal.admin_audit_entries, internal.admin_audit_head FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.prune_site_activity(), internal.admin_audit_digest(internal.admin_audit_entries),
  internal.append_admin_audit(uuid,text,text,uuid,jsonb), internal.audit_profile_admin_change(),
  internal.audit_showcase_decision(), internal.audit_concern_reply() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.record_site_activity(uuid,uuid,text), public.finish_audited_account_deletion(uuid,uuid,text),
  public.get_admin_activity_summary(boolean,boolean), public.list_admin_audit_entries(bigint,timestamptz,timestamptz,text,uuid),
  public.verify_admin_audit_chain() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_site_activity(uuid,uuid,text), public.finish_audited_account_deletion(uuid,uuid,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.get_admin_activity_summary(boolean,boolean),
  public.list_admin_audit_entries(bigint,timestamptz,timestamptz,text,uuid), public.verify_admin_audit_chain() TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
