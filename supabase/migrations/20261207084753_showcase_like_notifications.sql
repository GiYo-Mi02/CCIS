-- ============================================================================================
-- Students Showcase: like notifications ("Maria Santos liked your project").
--
-- The owner asked that a post's author be told who liked it. This changes one earlier rule:
-- the AUTHOR of a post can now see the names and photos of the accounts that liked it.
-- Everyone else still cannot (showcase_likes stays readable only row-by-row by its owner).
--
-- Notifications are not stored separately: they are the likes on the caller's approved posts,
-- read through the functions below. An unlike removes its notification by itself, a deleted
-- account's likes cascade away, and nothing has to be cleaned up.
--
-- * showcase_notification_reads: when each account last opened its notifications, so the bell
--   counts only newer likes. Clients never touch it directly (no grants, no policies).
-- * get_showcase_notification_count(): new likes since then (0-99), for the bell's badge.
-- * get_showcase_notifications(p_limit): the latest likes (at most 50) with the liker's name and
--   Google photo, the post title, and whether each is new.
-- * mark_showcase_notifications_seen(): the bell was opened.
-- Self-likes are never reported. Only signed-in accounts can call these, each for itself.
--
-- Rollback (as a new forward migration):
--   DROP FUNCTION IF EXISTS public.mark_showcase_notifications_seen();
--   DROP FUNCTION IF EXISTS public.get_showcase_notifications(integer);
--   DROP FUNCTION IF EXISTS public.get_showcase_notification_count();
--   DROP TABLE IF EXISTS public.showcase_notification_reads;
-- ============================================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.showcase_notification_reads (
  profile_id uuid PRIMARY KEY REFERENCES public.profiles (id) ON DELETE CASCADE,
  seen_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.showcase_notification_reads IS
  'When each account last opened its Students Showcase notifications. Written only by mark_showcase_notifications_seen().';

ALTER TABLE public.showcase_notification_reads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.showcase_notification_reads FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.showcase_notification_reads FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.showcase_notification_reads TO service_role;

-- Lookups go through showcase_posts_profile_idx (the caller's posts) and the likes primary key
-- (post_id, profile_id); an author has few posts, so no new index is needed.

-- ---------------------------------------------------------------------------------------------
-- Badge count
-- ---------------------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_showcase_notification_count()
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_me uuid := auth.uid();
  v_seen timestamptz;
BEGIN
  IF v_me IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  SELECT r.seen_at INTO v_seen FROM public.showcase_notification_reads AS r WHERE r.profile_id = v_me;

  RETURN (
    SELECT count(*)::integer FROM (
      SELECT 1
      FROM public.showcase_posts AS post
      JOIN public.showcase_likes AS l ON l.post_id = post.id
      WHERE post.profile_id = v_me
        AND post.status = 'approved'
        AND l.profile_id <> v_me
        AND (v_seen IS NULL OR l.created_at > v_seen)
      LIMIT 99
    ) AS recent
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_showcase_notification_count() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_showcase_notification_count() TO authenticated;

-- ---------------------------------------------------------------------------------------------
-- The list
-- ---------------------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_showcase_notifications(p_limit integer DEFAULT 30)
RETURNS TABLE (
  post_id uuid,
  post_title text,
  actor_id uuid,
  actor_name text,
  actor_avatar_url text,
  liked_at timestamptz,
  unread boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_me uuid := auth.uid();
  v_seen timestamptz;
BEGIN
  IF v_me IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  SELECT r.seen_at INTO v_seen FROM public.showcase_notification_reads AS r WHERE r.profile_id = v_me;

  RETURN QUERY
  SELECT
    post.id,
    post.title,
    l.profile_id,
    COALESCE(NULLIF(btrim(actor.full_name), ''), 'A CCIS student'),
    internal.showcase_avatar(actor.avatar_url),
    l.created_at,
    (v_seen IS NULL OR l.created_at > v_seen)
  FROM public.showcase_posts AS post
  JOIN public.showcase_likes AS l ON l.post_id = post.id
  JOIN public.profiles AS actor ON actor.id = l.profile_id
  WHERE post.profile_id = v_me
    AND post.status = 'approved'
    AND l.profile_id <> v_me
  ORDER BY l.created_at DESC, l.profile_id
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 30), 1), 50);
END;
$$;

REVOKE ALL ON FUNCTION public.get_showcase_notifications(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_showcase_notifications(integer) TO authenticated;

-- ---------------------------------------------------------------------------------------------
-- Opened
-- ---------------------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.mark_showcase_notifications_seen()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  -- Accounts without a profile have nothing to read; skip them instead of failing.
  INSERT INTO public.showcase_notification_reads (profile_id, seen_at)
  SELECT profile.id, now() FROM public.profiles AS profile WHERE profile.id = auth.uid()
  ON CONFLICT (profile_id) DO UPDATE SET seen_at = EXCLUDED.seen_at;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_showcase_notifications_seen() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_showcase_notifications_seen() TO authenticated;

COMMIT;
