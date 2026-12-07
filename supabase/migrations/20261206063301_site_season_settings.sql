-- Site season: which seasonal decorations the public site shows (snowfall and parols at
-- Christmas, petals in spring, banderitas in summer, leaves in fall). The DevCom Head picks it
-- in the admin console (Settings > Seasonal Theme); everyone can read it.
--
-- One row only (id = 1). It is seeded here and clients may only UPDATE the season column.
-- 'auto' lets the site pick the season from the date in Manila; 'off' shows no decorations.
--
-- Rollback (the frontend falls back to 'auto' when the table is missing):
--   DROP TABLE IF EXISTS public.site_season_settings;
--   DROP FUNCTION IF EXISTS public.touch_site_season_settings();

BEGIN;

CREATE TABLE IF NOT EXISTS public.site_season_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  season text NOT NULL DEFAULT 'auto'
    CHECK (season IN ('off', 'auto', 'winter', 'spring', 'summer', 'fall')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users (id) ON DELETE SET NULL
);

COMMENT ON TABLE public.site_season_settings IS
  'The seasonal decorations shown on the public site (one row).';

-- The audit columns are set by the database, not by the client.
CREATE OR REPLACE FUNCTION public.touch_site_season_settings()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := auth.uid();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.touch_site_season_settings() FROM PUBLIC;

DROP TRIGGER IF EXISTS site_season_settings_touch ON public.site_season_settings;
CREATE TRIGGER site_season_settings_touch
BEFORE UPDATE ON public.site_season_settings
FOR EACH ROW EXECUTE FUNCTION public.touch_site_season_settings();

ALTER TABLE public.site_season_settings ENABLE ROW LEVEL SECURITY;

-- Read for everyone; update of the season column only for signed-in users (RLS below narrows
-- that to the DevCom Head, like the site colour theme). No INSERT or DELETE for clients.
REVOKE ALL ON public.site_season_settings FROM anon, authenticated;
GRANT SELECT ON public.site_season_settings TO anon, authenticated;
GRANT UPDATE (season) ON public.site_season_settings TO authenticated;

DROP POLICY IF EXISTS site_season_settings_public_read ON public.site_season_settings;
CREATE POLICY site_season_settings_public_read ON public.site_season_settings
FOR SELECT TO anon, authenticated
USING (true);

DROP POLICY IF EXISTS site_season_settings_devcom_update ON public.site_season_settings;
CREATE POLICY site_season_settings_devcom_update ON public.site_season_settings
FOR UPDATE TO authenticated
USING ((SELECT public.get_user_role()) = 'devcom_head')
WITH CHECK ((SELECT public.get_user_role()) = 'devcom_head');

INSERT INTO public.site_season_settings (id, season)
VALUES (1, 'auto')
ON CONFLICT (id) DO NOTHING;

COMMIT;
