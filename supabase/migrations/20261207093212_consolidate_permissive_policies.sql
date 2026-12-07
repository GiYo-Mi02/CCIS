-- ============================================================================================
-- One permissive policy per table, role and action; get_user_role() no longer callable by anon.
--
-- Fixes the Supabase lints "Multiple Permissive Policies" (concerns, conversations, events,
-- media_assets, photobooth_gallery) and "Public Can Execute SECURITY DEFINER Function"
-- (public.get_user_role). Who may do what does NOT change; every rule below is the union (OR)
-- of the policies it replaces, which is exactly how Postgres combined them before.
--
-- * concerns, conversations: two identical SELECT policies each (an older copy without the
--   (SELECT ...) wrapper). The older copy is dropped.
-- * photobooth_gallery: a whole duplicate set (gallery_* next to photobooth_*), identical rules.
--   The gallery_* set is dropped.
-- * events INSERT / UPDATE / DELETE: the content team and the registration team had separate
--   policies; now one per action for devcom_head, comm_content and comm_registration.
-- * media_assets DELETE: creator OR DevCom Head, one policy instead of two.
-- * media_assets SELECT: split by role so signed-out visitors (who may read public assets only)
--   never call get_user_role(); then EXECUTE on get_user_role() is revoked from anon/PUBLIC.
--   For a visitor it always returned NULL anyway, and no visitor-callable code uses it.
--
-- Rollback (as a new forward migration): recreate the dropped policies from
-- 20260825044618_production_release_readiness_fixes.sql (events_content_*),
-- 20260828055012_optimize_scaling_egress_and_rls.sql (the others) and
-- 20260830091121_allow_media_asset_owner_cleanup.sql (media_assets_creator_delete), drop the
-- policies created here, and GRANT EXECUTE ON FUNCTION public.get_user_role() TO anon.
-- ============================================================================================

BEGIN;

-- concerns / conversations: exact duplicates
DROP POLICY IF EXISTS concerns_owner_read ON public.concerns;
DROP POLICY IF EXISTS conversations_owner_read ON public.conversations;

-- photobooth_gallery: the gallery_* set duplicates the photobooth_* set rule for rule
DROP POLICY IF EXISTS gallery_public_featured_read ON public.photobooth_gallery;
DROP POLICY IF EXISTS gallery_authenticated_scoped_read ON public.photobooth_gallery;
DROP POLICY IF EXISTS gallery_scoped_insert ON public.photobooth_gallery;
DROP POLICY IF EXISTS gallery_staff_update ON public.photobooth_gallery;
DROP POLICY IF EXISTS gallery_staff_delete ON public.photobooth_gallery;

-- events: content and registration staff, one policy per action
DROP POLICY IF EXISTS events_content_insert ON public.events;
DROP POLICY IF EXISTS events_registration_insert ON public.events;
DROP POLICY IF EXISTS events_content_update ON public.events;
DROP POLICY IF EXISTS events_registration_update ON public.events;
DROP POLICY IF EXISTS events_content_delete ON public.events;
DROP POLICY IF EXISTS events_registration_delete ON public.events;
DROP POLICY IF EXISTS events_staff_insert ON public.events;
DROP POLICY IF EXISTS events_staff_update ON public.events;
DROP POLICY IF EXISTS events_staff_delete ON public.events;

CREATE POLICY events_staff_insert ON public.events
FOR INSERT TO authenticated
WITH CHECK ((SELECT public.get_user_role()) = ANY (ARRAY['devcom_head', 'comm_content', 'comm_registration']));

CREATE POLICY events_staff_update ON public.events
FOR UPDATE TO authenticated
USING ((SELECT public.get_user_role()) = ANY (ARRAY['devcom_head', 'comm_content', 'comm_registration']))
WITH CHECK ((SELECT public.get_user_role()) = ANY (ARRAY['devcom_head', 'comm_content', 'comm_registration']));

CREATE POLICY events_staff_delete ON public.events
FOR DELETE TO authenticated
USING ((SELECT public.get_user_role()) = ANY (ARRAY['devcom_head', 'comm_content', 'comm_registration']));

-- media_assets DELETE: the uploader, or the DevCom Head
DROP POLICY IF EXISTS media_assets_creator_delete ON public.media_assets;
DROP POLICY IF EXISTS media_assets_staff_delete ON public.media_assets;
DROP POLICY IF EXISTS media_assets_creator_or_head_delete ON public.media_assets;
CREATE POLICY media_assets_creator_or_head_delete ON public.media_assets
FOR DELETE TO authenticated
USING (
  created_by = (SELECT auth.uid())
  OR (SELECT public.get_user_role()) = 'devcom_head'
);

-- media_assets SELECT: visitors see public assets; signed-in staff also see private ones
DROP POLICY IF EXISTS media_assets_read ON public.media_assets;
DROP POLICY IF EXISTS media_assets_public_read ON public.media_assets;
CREATE POLICY media_assets_public_read ON public.media_assets
FOR SELECT TO anon
USING (is_public);
CREATE POLICY media_assets_read ON public.media_assets
FOR SELECT TO authenticated
USING (
  is_public
  OR (SELECT public.get_user_role()) = ANY (ARRAY['devcom_head', 'officer', 'comm_content', 'comm_registration', 'comm_photobooth'])
);

-- get_user_role(): signed-in callers and policies only
REVOKE EXECUTE ON FUNCTION public.get_user_role() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_user_role() TO authenticated, service_role;

COMMIT;
