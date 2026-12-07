-- Students Showcase: an explicit visitor policy on showcase_likes.
-- DEVELOPMENT ONLY until the owner approves the showcase for production.
--
-- Visitors (anon) hold SELECT on showcase_likes because get_showcase_feed runs with the
-- caller's rights and its liked_by_me check reads the table. Until now that privilege had
-- no policy behind it, so visitors already saw no rows, but supabase/tests/live_schema_parity.sql
-- requires every API privilege to be backed by a policy, so that a permissive policy
-- added later cannot silently widen it. This policy states the rule outright: visitors
-- never see a like. Behaviour does not change.
--
-- The SELECT grant is restated on purpose. On a database where
-- 20261205021751_harden_public_table_grants ran after 20261207055844_showcase_likes
-- (the dev project), that migration removed the policy-less anon grant, and the
-- feed would fail for visitors. Where the grant is present (production) this is a no-op.
--
-- Rollback (as a new forward migration):
--   DROP POLICY IF EXISTS showcase_likes_no_visitor_read ON public.showcase_likes;
--   (keep the grant: get_showcase_feed needs it while it reads showcase_likes)

DROP POLICY IF EXISTS showcase_likes_no_visitor_read ON public.showcase_likes;
CREATE POLICY showcase_likes_no_visitor_read ON public.showcase_likes
FOR SELECT TO anon
USING (false);

GRANT SELECT ON public.showcase_likes TO anon, authenticated;
