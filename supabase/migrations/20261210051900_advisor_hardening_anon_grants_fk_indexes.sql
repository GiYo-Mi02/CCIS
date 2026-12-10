-- Supabase advisor hardening. Forward-only; every statement is idempotent.
--
-- Rollback (nothing here changes application behavior):
--   GRANT EXECUTE ON FUNCTION public.touch_home_hero_moment(), public.touch_site_season_settings() TO anon, authenticated;
--   GRANT INSERT, UPDATE ON public.messages TO anon;
--   DROP INDEX IF EXISTS public.concern_replies_concern_id_idx, public.home_hero_moments_updated_by_idx,
--     public.site_season_settings_updated_by_idx;

BEGIN;

-- Trigger functions run with the table owner's rights; API roles never call them.
REVOKE ALL ON FUNCTION public.touch_home_hero_moment() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.touch_site_season_settings() FROM PUBLIC, anon, authenticated;

-- Anonymous visitors have no messages policy (RLS already denies them); drop the unused grants.
REVOKE INSERT, UPDATE ON public.messages FROM anon;

-- Anonymous visitors never need MAINTAIN (VACUUM, ANALYZE, REINDEX, ...) on any table.
DO $$
DECLARE
  r record;
BEGIN
  IF current_setting('server_version_num')::int >= 170000 THEN
    FOR r IN
      SELECT c.oid::regclass AS rel
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname IN ('public', 'internal') AND c.relkind IN ('r', 'p')
        AND has_table_privilege('anon', c.oid, 'MAINTAIN')
    LOOP
      EXECUTE format('REVOKE MAINTAIN ON %s FROM anon', r.rel);
    END LOOP;
  END IF;
END;
$$;

-- Foreign keys without a covering index (deletes of the parent row scan the child table).
CREATE INDEX IF NOT EXISTS concern_replies_concern_id_idx ON public.concern_replies (concern_id);
CREATE INDEX IF NOT EXISTS home_hero_moments_updated_by_idx ON public.home_hero_moments (updated_by);
CREATE INDEX IF NOT EXISTS site_season_settings_updated_by_idx ON public.site_season_settings (updated_by);

COMMIT;
