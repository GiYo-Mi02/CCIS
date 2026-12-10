-- Committee member photos and the switch that shows or hides them.
--
-- The photo files live in the private Cloudflare R2 bucket under committee-photos/ and are served
-- through the site's own /committee-photos route (api/committee-photos/photo.ts), so they never
-- count against Supabase egress. This migration only stores which file belongs to which member.
--
-- Rollback (forward-only otherwise; nothing here changes existing rows):
--   DROP TRIGGER audit_feature_flag_change ON public.site_feature_flags;
--   DROP FUNCTION internal.audit_feature_flag();
--   DROP TABLE public.site_feature_flags;
--   ALTER TABLE public.committee_members DROP COLUMN photo_key;
-- Files already uploaded to R2 under committee-photos/ are not touched by a rollback.

-- ---------------------------------------------------------------------------------------------------
-- 1. Which file is a member's photo
-- ---------------------------------------------------------------------------------------------------
-- The key must sit in the member's own folder, so a row can never point at somebody else's file.
ALTER TABLE public.committee_members
  ADD COLUMN photo_key text,
  ADD CONSTRAINT committee_members_photo_key_check
    CHECK (photo_key IS NULL OR photo_key ~ ('^committee-photos/' || id::text || '/[0-9a-f]{16}\.webp$'));
COMMENT ON COLUMN public.committee_members.photo_key IS 'R2 object key of the member''s photo (public, shown on the Committees page); NULL when there is none.';

-- ---------------------------------------------------------------------------------------------------
-- 2. A switch for features that can be turned off without a deploy
-- ---------------------------------------------------------------------------------------------------
CREATE TABLE public.site_feature_flags (
  key text PRIMARY KEY CHECK (key IN ('committee_photos')),
  enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);
COMMENT ON TABLE public.site_feature_flags IS 'On/off switches for the public site. Anyone may read; only the DevCom Head may change.';
CREATE INDEX site_feature_flags_updated_by_idx ON public.site_feature_flags (updated_by);

ALTER TABLE public.site_feature_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_feature_flags FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.site_feature_flags FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.site_feature_flags TO anon, authenticated;
GRANT UPDATE (enabled) ON public.site_feature_flags TO authenticated;

CREATE POLICY site_feature_flags_public_read ON public.site_feature_flags FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY site_feature_flags_devcom_update ON public.site_feature_flags FOR UPDATE TO authenticated
  USING ((SELECT public.get_user_role()) = 'devcom_head')
  WITH CHECK ((SELECT public.get_user_role()) = 'devcom_head');

INSERT INTO public.site_feature_flags (key, enabled) VALUES ('committee_photos', true);

CREATE FUNCTION internal.touch_feature_flag() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$$;
CREATE TRIGGER site_feature_flags_touch BEFORE UPDATE ON public.site_feature_flags
FOR EACH ROW EXECUTE FUNCTION internal.touch_feature_flag();

-- Turning photos on or off goes in the audit log, like the season and theme.
CREATE FUNCTION internal.audit_feature_flag() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR public.get_user_role() <> 'devcom_head' THEN RETURN NULL; END IF;
  PERFORM internal.append_admin_audit(auth.uid(), 'devcom_head', 'settings.feature_changed', auth.uid(),
    jsonb_build_object('feature', NEW.key, 'enabled', NEW.enabled));
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION internal.touch_feature_flag(), internal.audit_feature_flag() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER audit_feature_flag_change AFTER UPDATE OF enabled ON public.site_feature_flags
FOR EACH ROW WHEN (NEW.enabled IS DISTINCT FROM OLD.enabled) EXECUTE FUNCTION internal.audit_feature_flag();
