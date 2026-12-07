-- ============================================================================================
-- events_with_slots: no longer a SECURITY DEFINER (owner-rights) view.
--
-- Fixes the Supabase lint "Security Definer View" (public.events_with_slots).
--
-- Why it was owner-rights (20261205030544): the view counts event_registrations, which
-- visitors may not read, so a caller-rights view showed every event as empty or failed.
--
-- Now: a small table, public.event_registration_counts, holds the number of non-cancelled
-- registrations per event. A trigger on event_registrations keeps it exact for every insert,
-- delete and status/event change, however it happens. The view reads only events and that
-- table, both readable by everyone through RLS, so it can run with the caller's rights
-- (security_invoker = true). Its columns and numbers stay exactly the same, so the site needs
-- no change. register_for_event keeps its own locked count for the capacity check.
--
-- The trigger is ENABLE ALWAYS, so the count also follows rows written with
-- session_replication_role = replica (test fixtures, logical replication).
--
-- Rollback (as a new forward migration):
--   ALTER VIEW public.events_with_slots SET (security_invoker = false);
--   CREATE OR REPLACE VIEW public.events_with_slots AS <definition in 20260818151000>;
--   DROP TRIGGER IF EXISTS event_registrations_count ON public.event_registrations;
--   DROP FUNCTION IF EXISTS internal.track_event_registration_count();
--   DROP TABLE IF EXISTS public.event_registration_counts;
-- ============================================================================================

BEGIN;

-- No registration may change while the counts are built.
LOCK TABLE public.event_registrations IN SHARE ROW EXCLUSIVE MODE;

CREATE TABLE IF NOT EXISTS public.event_registration_counts (
  event_id uuid PRIMARY KEY REFERENCES public.events (id) ON DELETE CASCADE,
  active_count integer NOT NULL DEFAULT 0 CONSTRAINT event_registration_counts_not_negative CHECK (active_count >= 0)
);

COMMENT ON TABLE public.event_registration_counts IS
  'Non-cancelled registrations per event, kept by a trigger on event_registrations. Public: the same numbers events_with_slots shows.';

ALTER TABLE public.event_registration_counts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_registration_counts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.event_registration_counts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.event_registration_counts TO anon, authenticated;
GRANT ALL ON public.event_registration_counts TO service_role;

DROP POLICY IF EXISTS event_registration_counts_public_read ON public.event_registration_counts;
CREATE POLICY event_registration_counts_public_read ON public.event_registration_counts
FOR SELECT TO anon, authenticated
USING (true);

CREATE OR REPLACE FUNCTION internal.track_event_registration_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_was_active boolean := TG_OP IN ('UPDATE', 'DELETE') AND OLD.status <> 'cancelled';
  v_is_active boolean := TG_OP IN ('UPDATE', 'INSERT') AND NEW.status <> 'cancelled';
BEGIN
  -- An update that keeps the row active on the same event changes nothing.
  IF TG_OP = 'UPDATE' AND v_was_active AND v_is_active AND OLD.event_id = NEW.event_id THEN
    RETURN NULL;
  END IF;
  IF v_was_active THEN
    -- When the event itself is being deleted its count row is already gone; this updates nothing.
    UPDATE public.event_registration_counts AS c
    SET active_count = GREATEST(c.active_count - 1, 0)
    WHERE c.event_id = OLD.event_id;
  END IF;
  IF v_is_active THEN
    INSERT INTO public.event_registration_counts AS c (event_id, active_count)
    VALUES (NEW.event_id, 1)
    ON CONFLICT (event_id) DO UPDATE SET active_count = c.active_count + 1;
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION internal.track_event_registration_count() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS event_registrations_count ON public.event_registrations;
CREATE TRIGGER event_registrations_count
  AFTER INSERT OR DELETE OR UPDATE OF status, event_id ON public.event_registrations
  FOR EACH ROW EXECUTE FUNCTION internal.track_event_registration_count();
ALTER TABLE public.event_registrations ENABLE ALWAYS TRIGGER event_registrations_count;

-- The counts as they are now (the same rule the view used: status <> 'cancelled').
INSERT INTO public.event_registration_counts (event_id, active_count)
SELECT r.event_id, count(*)::integer
FROM public.event_registrations AS r
WHERE r.status <> 'cancelled'
GROUP BY r.event_id
ON CONFLICT (event_id) DO UPDATE SET active_count = EXCLUDED.active_count;

-- Same columns, names, types and order as before; only where the count comes from changes.
CREATE OR REPLACE VIEW public.events_with_slots
WITH (security_invoker = true) AS
SELECT
  e.id,
  e.title,
  e.description,
  e.category,
  e.event_type,
  e.event_date,
  e.event_time,
  e.location,
  e.registration_required,
  e.registration_cap,
  e.created_by,
  e.banner_url,
  e.created_at,
  COALESCE(c.active_count, 0)::bigint AS registered_count,
  CASE
    WHEN e.registration_cap IS NOT NULL THEN e.registration_cap - COALESCE(c.active_count, 0)::bigint
    ELSE NULL::bigint
  END AS slots_left
FROM public.events AS e
LEFT JOIN public.event_registration_counts AS c ON c.event_id = e.id;

ALTER VIEW public.events_with_slots SET (security_invoker = true);
REVOKE ALL ON public.events_with_slots FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.events_with_slots TO anon, authenticated;
GRANT ALL ON public.events_with_slots TO service_role;

COMMENT ON VIEW public.events_with_slots IS
  'Public event list with live capacity. Caller-rights view over events and event_registration_counts; never returns registration rows.';

COMMIT;
