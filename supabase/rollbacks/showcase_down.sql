-- Students Showcase: undo script (manual, emergency use only).
--
-- Removes everything these migrations created, and nothing else:
--   20261207033845_students_showcase
--   20261207051424_showcase_author_profile
--   20261207055844_showcase_likes
--   20261207070109_showcase_likes_anon_policy
--   20261207073516_showcase_like_count_trigger
--   20261207084753_showcase_like_notifications
--
-- WHAT IT DELETES: every showcase post, photo record, like and notification "seen" time. Photo FILES live on
-- Cloudflare R2 and are NOT touched; list them before running this if they must be removed.
-- Nothing outside the showcase is changed: profiles, auth users, other tables, grants and
-- policies of other tables stay exactly as they are.
--
-- HOW TO RUN (needs explicit approval for production; take a backup first):
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -v confirm=drop-showcase --file supabase/rollbacks/showcase_down.sql
-- Then mark the migrations as reverted, so a later `supabase db push` can apply them again:
--   npx supabase@2.115.0 migration repair --status reverted 20261207033845 20261207051424 20261207055844 20261207070109 20261207073516 20261207084753
--   (leave out a version the database never had: see supabase_migrations.schema_migrations)
-- And turn the feature flags off (SHOWCASE_ENABLED, VITE_ENABLE_SHOWCASE) and redeploy,
-- before or together with this script, so no page calls the removed functions.
--
-- Tested: tests replay every migration on a local cluster, run this script, and check
-- that the schema equals the one built without the showcase migrations
-- (scripts/test-showcase-rollback.ps1).

\set ON_ERROR_STOP on

\if :{?confirm}
\else
  \echo 'Refusing: pass -v confirm=drop-showcase to remove the Students Showcase.'
  \quit
\endif

SELECT (:'confirm' = 'drop-showcase') AS confirmed \gset
\if :confirmed
\else
  \echo 'Refusing: -v confirm must be exactly drop-showcase.'
  \quit
\endif

BEGIN;
SET LOCAL lock_timeout = '10s';

-- What is about to be removed, for the operator's log.
SELECT
  (SELECT count(*) FROM public.showcase_posts) AS posts,
  (SELECT count(*) FROM public.showcase_media) AS photo_records,
  (SELECT count(*) FROM public.showcase_likes) AS likes;

-- Public functions (the app's entry points) first, so nothing can write mid-way.
DROP FUNCTION IF EXISTS public.mark_showcase_notifications_seen();
DROP FUNCTION IF EXISTS public.get_showcase_notifications(integer);
DROP FUNCTION IF EXISTS public.get_showcase_notification_count();
DROP FUNCTION IF EXISTS public.toggle_showcase_like(uuid, boolean);
DROP FUNCTION IF EXISTS public.get_showcase_author_details(uuid);
DROP FUNCTION IF EXISTS public.get_showcase_feed(timestamptz, uuid, text, integer, uuid, text);
DROP FUNCTION IF EXISTS public.get_showcase_feed(timestamptz, uuid, text, integer);
DROP FUNCTION IF EXISTS public.showcase_forget_media(uuid[]);
DROP FUNCTION IF EXISTS public.showcase_sweep_candidates(integer);
DROP FUNCTION IF EXISTS public.review_showcase_post(uuid, text, text);
DROP FUNCTION IF EXISTS public.delete_own_showcase_post(uuid);
DROP FUNCTION IF EXISTS public.update_own_showcase_post(uuid, text, text, text, text[], text, jsonb, uuid[], text[]);
DROP FUNCTION IF EXISTS public.submit_showcase_post(text, text, text, text[], text, jsonb, uuid[], text[]);
DROP FUNCTION IF EXISTS public.discard_showcase_media(uuid);
DROP FUNCTION IF EXISTS public.register_showcase_media(text, text, integer, integer, integer, integer);

-- Tables (their indexes, policies and the touch trigger go with them).
DROP TABLE IF EXISTS public.showcase_notification_reads;
DROP TABLE IF EXISTS public.showcase_likes;
DROP TABLE IF EXISTS public.showcase_media;
DROP TABLE IF EXISTS public.showcase_posts;

-- Private helpers.
DROP FUNCTION IF EXISTS internal.showcase_like_count();
DROP FUNCTION IF EXISTS internal.touch_showcase_post();
DROP FUNCTION IF EXISTS internal.showcase_attach_media(uuid, uuid[], text[]);
DROP FUNCTION IF EXISTS internal.showcase_clean_links(jsonb);
DROP FUNCTION IF EXISTS internal.showcase_clean_tags(text[]);
DROP FUNCTION IF EXISTS internal.showcase_assert_author();
DROP FUNCTION IF EXISTS internal.showcase_avatar(text);
DROP FUNCTION IF EXISTS internal.showcase_year(integer);

-- Rate-limit counters the showcase recorded (shared table; only showcase operations).
DELETE FROM internal.rate_limits
WHERE operation IN ('showcase_media_upload', 'showcase_submit', 'showcase_like');

-- Nothing named showcase may remain.
DO $check$
DECLARE v_left text;
BEGIN
  SELECT string_agg(kind || ' ' || name, ', ') INTO v_left FROM (
    SELECT 'table' AS kind, n.nspname || '.' || c.relname AS name
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname IN ('public', 'internal') AND c.relname LIKE '%showcase%'
    UNION ALL
    SELECT 'function', n.nspname || '.' || p.proname
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname IN ('public', 'internal') AND p.proname LIKE '%showcase%'
  ) leftovers;
  IF v_left IS NOT NULL THEN
    RAISE EXCEPTION 'showcase objects remain, nothing was changed: %', v_left;
  END IF;
END;
$check$;

COMMIT;
\echo 'Students Showcase removed. Next: migration repair --status reverted (see the header).'
