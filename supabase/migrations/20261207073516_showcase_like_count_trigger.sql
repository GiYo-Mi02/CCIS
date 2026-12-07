-- Students Showcase: keep showcase_posts.like_count in step with showcase_likes.
--
-- Problem: toggle_showcase_like() adjusted the stored count itself, but a like row can also
-- disappear by cascade, when the account that liked the post is deleted. The count then
-- stayed too high for good (found by an account-deletion check on the dev project).
--
-- Fix: a row trigger on showcase_likes adjusts the count for every insert and delete, however
-- it happens. toggle_showcase_like() no longer touches the count, so nothing counts twice; it
-- still locks the post row first, so concurrent likes stay exact. Existing counts are
-- recomputed once from the like rows.
--
-- Rollback (as a new forward migration): drop the trigger and internal.showcase_like_count(),
-- and restore toggle_showcase_like() from 20261207055844_showcase_likes.sql.

CREATE OR REPLACE FUNCTION internal.showcase_like_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.showcase_posts AS post
    SET like_count = post.like_count + 1
    WHERE post.id = NEW.post_id;
  ELSIF TG_OP = 'DELETE' THEN
    -- When the post itself is being deleted the row is already gone and this updates nothing.
    UPDATE public.showcase_posts AS post
    SET like_count = GREATEST(post.like_count - 1, 0)
    WHERE post.id = OLD.post_id;
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION internal.showcase_like_count() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS showcase_likes_count ON public.showcase_likes;
CREATE TRIGGER showcase_likes_count
  AFTER INSERT OR DELETE ON public.showcase_likes
  FOR EACH ROW EXECUTE FUNCTION internal.showcase_like_count();

CREATE OR REPLACE FUNCTION public.toggle_showcase_like(p_post_id uuid, p_like boolean)
RETURNS TABLE (liked boolean, like_count integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM internal.showcase_assert_author();
  PERFORM internal.enforce_rate_limit('showcase_like', auth.uid()::text, 120, 3600);
  IF p_like IS NULL THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;

  -- Locks the post row, so concurrent likes keep the count exact.
  PERFORM 1 FROM public.showcase_posts AS post
  WHERE post.id = p_post_id AND post.status = 'approved'
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'SHOWCASE_POST_NOT_FOUND'; END IF;

  -- The showcase_likes_count trigger adjusts the count when a row really changes.
  IF p_like THEN
    INSERT INTO public.showcase_likes (post_id, profile_id)
    VALUES (p_post_id, auth.uid())
    ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM public.showcase_likes AS l
    WHERE l.post_id = p_post_id AND l.profile_id = auth.uid();
  END IF;

  RETURN QUERY
  SELECT p_like, post.like_count FROM public.showcase_posts AS post WHERE post.id = p_post_id;
END;
$$;

REVOKE ALL ON FUNCTION public.toggle_showcase_like(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.toggle_showcase_like(uuid, boolean) TO authenticated;

-- Repair counts that drifted before this fix (none in production, which has no showcase yet).
UPDATE public.showcase_posts AS post
SET like_count = counted.likes
FROM (
  SELECT p.id, count(l.post_id)::integer AS likes
  FROM public.showcase_posts AS p
  LEFT JOIN public.showcase_likes AS l ON l.post_id = p.id
  GROUP BY p.id
) AS counted
WHERE counted.id = post.id AND post.like_count <> counted.likes;
