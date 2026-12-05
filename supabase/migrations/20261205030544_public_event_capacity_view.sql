-- Public event capacity without exposing registrations.
--
-- Problem: public.events_with_slots counts rows of event_registrations, but it was a
-- security_invoker view. Signed-out visitors may not read registrations, so:
--   * with the old over-broad table grants they silently saw ZERO registrations (every
--     event looked empty) and signed-in students saw only their own row, so the capacity
--     numbers were wrong for everyone except staff;
--   * once table privileges follow the policies (20261205021751) the page fails outright
--     with "permission denied for table event_registrations".
--
-- Fix (the approach recommended in the 2026-08-25 audit): the view runs with its owner's
-- rights so the counts are correct for every caller, and it exposes ONLY event fields and
-- two aggregate numbers. It never returns a registration row, profile, or identity.
-- This is a deliberate exception to "views should be security_invoker": the view exists
-- precisely to aggregate rows the caller is not allowed to read.
--
-- Rollback: ALTER VIEW public.events_with_slots SET (security_invoker = true);

ALTER VIEW public.events_with_slots SET (security_invoker = false);

REVOKE ALL ON public.events_with_slots FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.events_with_slots TO anon, authenticated;

COMMENT ON VIEW public.events_with_slots IS
  'Public event list with live capacity. Owner-rights view: exposes only event columns plus registered_count and slots_left, never registration rows.';
