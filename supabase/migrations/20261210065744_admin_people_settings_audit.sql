-- Admin redesign, stage 2: resigned officers, committee members, the account list and the audit log.
--
-- Rollback (forward-only; run as a new migration):
--   * DROP TRIGGER the audit_* triggers created in section 4, then their functions in internal;
--   * DROP FUNCTION public.list_accounts(...), public.list_admin_audit(...);
--   * DROP TABLE public.committee_members (this removes the member lists typed in by staff);
--   * restore the two officers read policies to USING (true), drop the officers trigger and its
--     function, then drop officers.is_active (this forgets who was marked as resigned).
-- Audit entries already written stay readable: the old list_admin_audit_entries is untouched.

-- ---------------------------------------------------------------------------------------------------
-- 1. Officers: keep a resigned officer's record, but only the DevCom Head can still read it
-- ---------------------------------------------------------------------------------------------------
ALTER TABLE public.officers ADD COLUMN is_active boolean NOT NULL DEFAULT true;
COMMENT ON COLUMN public.officers.is_active IS 'false once the officer resigned: hidden from the public site, kept for the record.';

ALTER POLICY officers_anon_read ON public.officers USING (is_active);
ALTER POLICY officers_authenticated_read ON public.officers
  USING (is_active OR (SELECT public.get_user_role()) = 'devcom_head');

-- The place in the list is unique per term and organization. Counting rows in the browser picked a
-- taken place after any deletion, so the database picks it: a new or moved officer goes last.
CREATE FUNCTION internal.place_officer_last() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (NEW.term, NEW.organization) IS NOT DISTINCT FROM (OLD.term, OLD.organization) THEN RETURN NEW; END IF;
  ELSIF NEW.display_order > 0 THEN
    RETURN NEW;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('officers:display_order'));
  SELECT COALESCE(max(officer.display_order), 0) + 1 INTO NEW.display_order
  FROM public.officers AS officer
  WHERE officer.term = NEW.term AND officer.organization = NEW.organization AND officer.id <> NEW.id;
  RETURN NEW;
END;
$$;

CREATE TRIGGER place_officer_last BEFORE INSERT OR UPDATE OF term, organization ON public.officers
FOR EACH ROW EXECUTE FUNCTION internal.place_officer_last();

-- ---------------------------------------------------------------------------------------------------
-- 2. Committee members: names and roles shown on the public About page
-- ---------------------------------------------------------------------------------------------------
-- Lets a member's sub-team be checked against their committee by a foreign key.
ALTER TABLE public.committee_subteams ADD CONSTRAINT committee_subteams_id_committee_key UNIQUE (id, committee_id);

CREATE TABLE public.committee_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  committee_id uuid NOT NULL REFERENCES public.committees(id) ON DELETE CASCADE,
  subteam_id uuid,
  full_name text NOT NULL CHECK (char_length(btrim(full_name)) BETWEEN 1 AND 120),
  role text NOT NULL DEFAULT 'Member' CHECK (char_length(btrim(role)) BETWEEN 1 AND 80),
  display_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (subteam_id, committee_id) REFERENCES public.committee_subteams(id, committee_id)
    ON DELETE SET NULL (subteam_id)
);
COMMENT ON TABLE public.committee_members IS 'Who works in each committee. Public: names and roles only, no contact details.';

CREATE UNIQUE INDEX committee_members_name_idx ON public.committee_members (committee_id, lower(btrim(full_name)));
CREATE INDEX committee_members_subteam_idx ON public.committee_members (subteam_id, committee_id);

ALTER TABLE public.committee_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.committee_members FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.committee_members FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.committee_members TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.committee_members TO authenticated;

CREATE POLICY committee_members_public_read ON public.committee_members FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY committee_members_devcom_insert ON public.committee_members FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.get_user_role()) = 'devcom_head');
CREATE POLICY committee_members_devcom_update ON public.committee_members FOR UPDATE TO authenticated
  USING ((SELECT public.get_user_role()) = 'devcom_head') WITH CHECK ((SELECT public.get_user_role()) = 'devcom_head');
CREATE POLICY committee_members_devcom_delete ON public.committee_members FOR DELETE TO authenticated
  USING ((SELECT public.get_user_role()) = 'devcom_head');

-- ---------------------------------------------------------------------------------------------------
-- 3. The account list
-- The DevCom Head may already read every profile; this keeps contact numbers, addresses and the
-- attendance credential out of the list, and adds the filter options in the same request.
-- ---------------------------------------------------------------------------------------------------
CREATE FUNCTION public.list_accounts(
  p_search text DEFAULT NULL, p_role text DEFAULT NULL, p_state text DEFAULT NULL, p_program text DEFAULT NULL,
  p_year integer DEFAULT NULL, p_section text DEFAULT NULL, p_sort text DEFAULT 'name',
  p_limit integer DEFAULT 25, p_offset integer DEFAULT 0
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_search text := lower(btrim(COALESCE(p_search, '')));
  v_result jsonb;
BEGIN
  IF public.get_user_role() <> 'devcom_head' THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  IF p_sort IS NULL OR p_sort NOT IN ('name', 'newest', 'section', 'number')
     OR (p_state IS NOT NULL AND p_state NOT IN ('verified', 'waiting', 'incomplete', 'returned', 'banned'))
     OR p_limit IS NULL OR p_limit < 1 OR p_limit > 100 OR p_offset IS NULL OR p_offset < 0
     OR length(v_search) > 100 THEN
    RAISE EXCEPTION 'INVALID_REQUEST' USING ERRCODE = '22023';
  END IF;

  WITH accounts AS MATERIALIZED (
    SELECT profile.id, profile.email, profile.full_name, profile.avatar_url, profile.student_number, profile.year_level,
      NULLIF(btrim(profile.program), '') AS program, NULLIF(btrim(profile.section), '') AS section,
      profile.role, profile.position, profile.status, profile.profile_complete, profile.banned_until,
      profile.rejection_reason, profile.approved_by, profile.approved_at, profile.created_at,
      (profile.banned AND (profile.banned_until IS NULL OR profile.banned_until > now())) AS banned
    FROM public.profiles AS profile
  ), filtered AS MATERIALIZED (
    SELECT * FROM accounts
    WHERE (p_role IS NULL OR role = p_role OR (p_role = 'staff' AND role <> 'student'))
      AND (p_state IS NULL OR CASE p_state
        WHEN 'verified' THEN status = 'approved'
        WHEN 'waiting' THEN status = 'pending' AND profile_complete
        WHEN 'incomplete' THEN status = 'pending' AND NOT profile_complete
        WHEN 'returned' THEN status = 'rejected'
        ELSE banned END)
      AND (p_program IS NULL OR program = p_program)
      AND (p_year IS NULL OR year_level = p_year)
      AND (p_section IS NULL OR section = p_section)
      AND (v_search = '' OR strpos(lower(concat_ws(' ', full_name, email, student_number)), v_search) > 0)
  ), page AS (
    SELECT filtered.*, row_number() OVER (ORDER BY
      CASE WHEN p_sort = 'newest' THEN created_at END DESC NULLS LAST,
      CASE WHEN p_sort = 'section' THEN lower(COALESCE(program, '~')) END,
      CASE WHEN p_sort = 'section' THEN COALESCE(year_level, 99) END,
      CASE WHEN p_sort = 'section' THEN lower(COALESCE(section, '~')) END,
      CASE WHEN p_sort = 'number' THEN COALESCE(lower(student_number), '~') END,
      lower(COALESCE(NULLIF(btrim(full_name), ''), email)), id) AS row_no
    FROM filtered
    ORDER BY row_no
    LIMIT p_limit OFFSET p_offset
  )
  SELECT jsonb_build_object(
    'rows', COALESCE((
      SELECT jsonb_agg(to_jsonb(page) - 'row_no' - 'approved_by' || jsonb_build_object('approved_by_name', approver.full_name) ORDER BY page.row_no)
      FROM page LEFT JOIN public.profiles AS approver ON approver.id = page.approved_by
    ), '[]'::jsonb),
    'total', (SELECT count(*) FROM filtered),
    'programs', COALESCE((SELECT jsonb_agg(DISTINCT program ORDER BY program) FROM accounts WHERE program IS NOT NULL), '[]'::jsonb),
    'sections', COALESCE((
      SELECT jsonb_agg(DISTINCT section ORDER BY section) FROM accounts
      WHERE section IS NOT NULL AND (p_program IS NULL OR program = p_program) AND (p_year IS NULL OR year_level = p_year)
    ), '[]'::jsonb)
  ) INTO v_result;
  RETURN v_result;
END;
$$;

-- ---------------------------------------------------------------------------------------------------
-- 4. The audit log also records changes to the website's content and settings
-- Ticket scans are left out on purpose: every entry locks the chain, and the door queue must not wait.
-- ---------------------------------------------------------------------------------------------------

-- Arguments: the kind of thing, and the column that names it.
CREATE FUNCTION internal.audit_content_change() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_role text;
  v_old jsonb := CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END;
  v_new jsonb := CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END;
  v_row jsonb := COALESCE(v_new, v_old);
  v_verb text;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NULL; END IF;
  v_role := public.get_user_role();
  IF v_role IN ('', 'student') THEN RETURN NULL; END IF;

  IF TG_OP = 'UPDATE' THEN
    -- Moving an item up or down rewrites its neighbours too, so a new place alone is not recorded.
    IF v_old - ARRAY['display_order', 'updated_at'] = v_new - ARRAY['display_order', 'updated_at'] THEN RETURN NULL; END IF;
    v_verb := CASE
      WHEN v_old->>'is_active' = 'true' AND v_new->>'is_active' = 'false' AND TG_ARGV[0] = 'officer' THEN 'resigned'
      WHEN v_old->>'is_active' = 'false' AND v_new->>'is_active' = 'true' AND TG_ARGV[0] = 'officer' THEN 'restored'
      WHEN v_old->>'status' = 'draft' AND v_new->>'status' = 'published' THEN 'published'
      ELSE 'updated' END;
  ELSE
    v_verb := CASE TG_OP WHEN 'INSERT' THEN 'created' ELSE 'deleted' END;
  END IF;

  PERFORM internal.append_admin_audit(auth.uid(), v_role, TG_ARGV[0] || '.' || v_verb, (v_row->>'id')::uuid,
    jsonb_build_object('name', left(v_row->>TG_ARGV[1], 120)));
  RETURN NULL;
END;
$$;

CREATE TRIGGER audit_event_change AFTER INSERT OR UPDATE OR DELETE ON public.events
FOR EACH ROW EXECUTE FUNCTION internal.audit_content_change('event', 'title');
CREATE TRIGGER audit_announcement_change AFTER INSERT OR UPDATE OR DELETE ON public.announcements
FOR EACH ROW EXECUTE FUNCTION internal.audit_content_change('announcement', 'title');
CREATE TRIGGER audit_officer_change AFTER INSERT OR UPDATE OR DELETE ON public.officers
FOR EACH ROW EXECUTE FUNCTION internal.audit_content_change('officer', 'name');
CREATE TRIGGER audit_committee_change AFTER INSERT OR UPDATE OR DELETE ON public.committees
FOR EACH ROW EXECUTE FUNCTION internal.audit_content_change('committee', 'name');
CREATE TRIGGER audit_faq_change AFTER INSERT OR UPDATE OR DELETE ON public.faqs
FOR EACH ROW EXECUTE FUNCTION internal.audit_content_change('faq', 'question');
CREATE TRIGGER audit_hero_change AFTER INSERT OR UPDATE OR DELETE ON public.home_hero_moments
FOR EACH ROW EXECUTE FUNCTION internal.audit_content_change('hero', 'title');

-- Pasting thirty names is one action, so members are recorded once per statement and committee.
CREATE FUNCTION internal.audit_committee_members() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_role text;
  v_committee record;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NULL; END IF;
  v_role := public.get_user_role();
  IF v_role IN ('', 'student') THEN RETURN NULL; END IF;
  -- The join leaves out members that go away together with their committee.
  FOR v_committee IN
    SELECT committee.id, committee.name, count(*)::integer AS members
    FROM changed JOIN public.committees AS committee ON committee.id = changed.committee_id
    GROUP BY committee.id, committee.name ORDER BY committee.id
  LOOP
    PERFORM internal.append_admin_audit(auth.uid(), v_role,
      CASE TG_OP WHEN 'INSERT' THEN 'committee.members_added' ELSE 'committee.members_removed' END,
      v_committee.id, jsonb_build_object('name', left(v_committee.name, 120), 'count', v_committee.members));
  END LOOP;
  RETURN NULL;
END;
$$;

CREATE TRIGGER audit_members_added AFTER INSERT ON public.committee_members
REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION internal.audit_committee_members();
CREATE TRIGGER audit_members_removed AFTER DELETE ON public.committee_members
REFERENCING OLD TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION internal.audit_committee_members();

CREATE FUNCTION internal.audit_site_setting() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.get_user_role() <> 'devcom_head' THEN RETURN NULL; END IF;
  IF TG_TABLE_NAME = 'theme_settings' THEN
    PERFORM internal.append_admin_audit(auth.uid(), 'devcom_head', 'settings.theme_changed', NEW.id,
      jsonb_build_object('name', left(NEW.preset_name, 120)));
  ELSE
    -- One row with a number for an id, so the entry points at the person who changed it.
    PERFORM internal.append_admin_audit(auth.uid(), 'devcom_head', 'settings.season_changed', auth.uid(),
      jsonb_build_object('from', OLD.season, 'to', NEW.season));
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER audit_theme_change AFTER UPDATE OF is_active ON public.theme_settings
FOR EACH ROW WHEN (NEW.is_active AND NOT OLD.is_active) EXECUTE FUNCTION internal.audit_site_setting();
CREATE TRIGGER audit_season_change AFTER UPDATE OF season ON public.site_season_settings
FOR EACH ROW WHEN (NEW.season IS DISTINCT FROM OLD.season) EXECUTE FUNCTION internal.audit_site_setting();

REVOKE ALL ON FUNCTION internal.place_officer_last(), internal.audit_content_change(),
  internal.audit_committee_members(), internal.audit_site_setting() FROM PUBLIC, anon, authenticated;

-- One page of the log with names instead of ids. p_kinds holds the part of the action before the dot.
CREATE FUNCTION public.list_admin_audit(
  p_page integer DEFAULT 1, p_kinds text[] DEFAULT NULL, p_actor uuid DEFAULT NULL,
  p_from timestamptz DEFAULT NULL, p_until timestamptz DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_result jsonb;
BEGIN
  IF public.get_user_role() <> 'devcom_head' THEN
    RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  IF p_page IS NULL OR p_page < 1 OR p_page > 100000 OR cardinality(p_kinds) > 10 THEN
    RAISE EXCEPTION 'INVALID_REQUEST' USING ERRCODE = '22023';
  END IF;

  WITH filtered AS MATERIALIZED (
    SELECT entry.* FROM internal.admin_audit_entries AS entry
    WHERE (p_kinds IS NULL OR split_part(entry.action, '.', 1) = ANY (p_kinds))
      AND (p_actor IS NULL OR entry.actor_id = p_actor)
      AND (p_from IS NULL OR entry.occurred_at >= p_from)
      AND (p_until IS NULL OR entry.occurred_at < p_until)
  ), page AS (
    SELECT * FROM filtered ORDER BY sequence DESC LIMIT 20 OFFSET (p_page - 1) * 20
  )
  SELECT jsonb_build_object(
    'rows', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'sequence', page.sequence, 'occurred_at', page.occurred_at, 'actor_id', page.actor_id,
        'actor_name', actor.full_name, 'actor_role', page.actor_role, 'action', page.action, 'target_id', page.target_id,
        'target_name', COALESCE(page.details->>'name', target.full_name, owner.full_name, post.title),
        'details', page.details, 'previous_hash', encode(page.previous_hash, 'hex'), 'entry_hash', encode(page.entry_hash, 'hex')
      ) ORDER BY page.sequence DESC)
      FROM page
      LEFT JOIN public.profiles AS actor ON actor.id = page.actor_id
      LEFT JOIN public.profiles AS target ON target.id = page.target_id
      LEFT JOIN public.conversations AS conversation ON conversation.id = page.target_id
      LEFT JOIN public.profiles AS owner ON owner.id = conversation.profile_id
      LEFT JOIN public.showcase_posts AS post ON post.id = page.target_id
    ), '[]'::jsonb),
    'total', (SELECT count(*) FROM filtered),
    'people', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', person.id, 'name', person.name) ORDER BY person.name)
      FROM (
        SELECT DISTINCT entry.actor_id AS id, COALESCE(NULLIF(btrim(profile.full_name), ''), 'Removed account') AS name
        FROM internal.admin_audit_entries AS entry
        LEFT JOIN public.profiles AS profile ON profile.id = entry.actor_id
      ) AS person
    ), '[]'::jsonb)
  ) INTO v_result;
  RETURN v_result;
END;
$$;

-- The college's mascot is the Heron, so the two color sets named after a tiger get plain names.
UPDATE public.theme_settings SET preset_name = 'Sportsfest Red' WHERE preset_name = 'Sportsfest Tiger Blood';
UPDATE public.theme_settings SET preset_name = 'Cyber Blue' WHERE preset_name = 'Cyber Tiger Tech';

DO $grants$
DECLARE
  v_signature text;
BEGIN
  FOREACH v_signature IN ARRAY ARRAY[
    'public.list_accounts(text, text, text, text, integer, text, text, integer, integer)',
    'public.list_admin_audit(integer, text[], uuid, timestamptz, timestamptz)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', v_signature);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', v_signature);
  END LOOP;
END;
$grants$;

NOTIFY pgrst, 'reload schema';
