-- ============================================================================================
-- Students Showcase: likes.
--
-- DEVELOPMENT ONLY until the owner approves the showcase's release. Do not push this migration
-- to production before then (it depends on 20261207051424_showcase_author_profile.sql).
--
-- * showcase_likes: one row per (post, account). Clients never write it directly; a signed-in
--   user can read only their own rows, so nobody can see who liked a post.
-- * showcase_posts.like_count: a stored count kept by toggle_showcase_like(), so the feed never
--   counts rows. A change to like_count alone no longer moves updated_at (the review lists
--   sort by it).
-- * toggle_showcase_like(): like or unlike an approved post; approved, unbanned profiles only;
--   idempotent; at most 120 changes an hour per account.
-- * get_showcase_feed(): also returns like_count and liked_by_me.
--
-- Rollback (as a new forward migration):
--   DROP FUNCTION IF EXISTS public.toggle_showcase_like(uuid, boolean);
--   DROP FUNCTION IF EXISTS public.get_showcase_feed(timestamptz, uuid, text, integer, uuid, text);
--   -- recreate get_showcase_feed(...) and internal.touch_showcase_post() from
--   -- 20261207051424_showcase_author_profile.sql / 20261207033845_students_showcase.sql, then:
--   DROP TABLE IF EXISTS public.showcase_likes;
--   ALTER TABLE public.showcase_posts DROP COLUMN IF EXISTS like_count;
-- ============================================================================================

BEGIN;

ALTER TABLE public.showcase_posts
  ADD COLUMN IF NOT EXISTS like_count integer NOT NULL DEFAULT 0
    CONSTRAINT showcase_posts_like_count_positive CHECK (like_count >= 0);

CREATE TABLE IF NOT EXISTS public.showcase_likes (
  post_id uuid NOT NULL REFERENCES public.showcase_posts (id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, profile_id)
);

COMMENT ON TABLE public.showcase_likes IS
  'Students Showcase likes, one per account and post. Written only by toggle_showcase_like().';

-- A deleted account removes its likes; this index serves that cascade.
CREATE INDEX IF NOT EXISTS showcase_likes_profile_idx ON public.showcase_likes (profile_id);

ALTER TABLE public.showcase_likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.showcase_likes FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.showcase_likes FROM PUBLIC, anon, authenticated;
-- SELECT for both roles because get_showcase_feed (SECURITY INVOKER) reads it; anon has no
-- policy and so sees no rows, a signed-in user sees only their own.
GRANT SELECT ON public.showcase_likes TO anon, authenticated;
GRANT ALL ON public.showcase_likes TO service_role;

DROP POLICY IF EXISTS showcase_likes_own_read ON public.showcase_likes;
CREATE POLICY showcase_likes_own_read ON public.showcase_likes
FOR SELECT TO authenticated
USING (profile_id = (SELECT auth.uid()));

-- A like alone does not count as an edit of the post.
CREATE OR REPLACE FUNCTION internal.touch_showcase_post()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.like_count IS DISTINCT FROM OLD.like_count
     AND (to_jsonb(NEW) - 'like_count' - 'updated_at') = (to_jsonb(OLD) - 'like_count' - 'updated_at') THEN
    NEW.updated_at := OLD.updated_at;
    RETURN NEW;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION internal.touch_showcase_post() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Like or unlike
-- ---------------------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.toggle_showcase_like(p_post_id uuid, p_like boolean)
RETURNS TABLE (liked boolean, like_count integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_changed integer;
BEGIN
  PERFORM internal.showcase_assert_author();
  PERFORM internal.enforce_rate_limit('showcase_like', auth.uid()::text, 120, 3600);
  IF p_like IS NULL THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;

  -- Locks the post row, so concurrent likes keep the count exact.
  PERFORM 1 FROM public.showcase_posts AS post
  WHERE post.id = p_post_id AND post.status = 'approved'
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'SHOWCASE_POST_NOT_FOUND'; END IF;

  IF p_like THEN
    INSERT INTO public.showcase_likes (post_id, profile_id)
    VALUES (p_post_id, auth.uid())
    ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM public.showcase_likes AS l
    WHERE l.post_id = p_post_id AND l.profile_id = auth.uid();
  END IF;
  GET DIAGNOSTICS v_changed = ROW_COUNT;

  IF v_changed > 0 THEN
    UPDATE public.showcase_posts AS post
    SET like_count = GREATEST(post.like_count + CASE WHEN p_like THEN 1 ELSE -1 END, 0)
    WHERE post.id = p_post_id;
  END IF;

  RETURN QUERY
  SELECT p_like, post.like_count FROM public.showcase_posts AS post WHERE post.id = p_post_id;
END;
$$;

REVOKE ALL ON FUNCTION public.toggle_showcase_like(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.toggle_showcase_like(uuid, boolean) TO authenticated;

-- ---------------------------------------------------------------------------------------------
-- The feed: like count and whether the caller liked each post
-- ---------------------------------------------------------------------------------------------

DROP FUNCTION IF EXISTS public.get_showcase_feed(timestamptz, uuid, text, integer, uuid, text);

CREATE FUNCTION public.get_showcase_feed(
  p_before_published_at timestamptz DEFAULT NULL,
  p_before_id uuid DEFAULT NULL,
  p_project_type text DEFAULT NULL,
  p_limit integer DEFAULT 10,
  p_author uuid DEFAULT NULL,
  p_tag text DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  author_id uuid,
  author_name text,
  author_program text,
  author_avatar_url text,
  author_year_level smallint,
  title text,
  excerpt text,
  has_more boolean,
  project_type text,
  tags text[],
  published_at timestamptz,
  photo_count integer,
  photos jsonb,
  like_count integer,
  liked_by_me boolean
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT
    post.id,
    post.profile_id,
    post.author_name,
    post.author_program,
    post.author_avatar_url,
    post.author_year_level,
    post.title,
    CASE WHEN char_length(post.body) > 280 THEN left(post.body, 279) || '…' ELSE post.body END,
    char_length(post.body) > 280,
    post.project_type,
    post.tags,
    post.published_at,
    COALESCE(media.photo_count, 0),
    COALESCE(media.photos, '[]'::jsonb),
    post.like_count,
    EXISTS (
      SELECT 1 FROM public.showcase_likes AS l
      WHERE l.post_id = post.id AND l.profile_id = (SELECT auth.uid())
    )
  FROM public.showcase_posts AS post
  LEFT JOIN LATERAL (
    SELECT
      count(*)::integer AS photo_count,
      jsonb_agg(
        jsonb_build_object('thumb_key', m.thumb_key, 'width', m.width, 'height', m.height, 'alt', m.alt_text)
        ORDER BY m.position
      ) AS photos
    FROM public.showcase_media AS m
    WHERE m.post_id = post.id
  ) AS media ON true
  WHERE post.status = 'approved'
    AND (p_project_type IS NULL OR post.project_type = p_project_type)
    AND (p_author IS NULL OR post.profile_id = p_author)
    AND (NULLIF(btrim(p_tag), '') IS NULL OR lower(btrim(ltrim(btrim(p_tag), '#'))) = ANY (post.tags))
    AND (
      p_before_published_at IS NULL
      OR (post.published_at, post.id) < (p_before_published_at, COALESCE(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid))
    )
  ORDER BY post.published_at DESC, post.id DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 10), 1), 12);
$$;

REVOKE ALL ON FUNCTION public.get_showcase_feed(timestamptz, uuid, text, integer, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_showcase_feed(timestamptz, uuid, text, integer, uuid, text) TO anon, authenticated;

COMMIT;
