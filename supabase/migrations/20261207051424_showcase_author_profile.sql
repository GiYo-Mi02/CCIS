-- ============================================================================================
-- Students Showcase: the uploader's profile on each post, author and tag filters, and author
-- details for reviewers.
--
-- DEVELOPMENT ONLY until the owner approves the showcase's release. Do not push this migration
-- to production before then (it depends on 20261207033845_students_showcase.sql).
--
-- * showcase_posts gains author_avatar_url (Google profile photos only; anything else is stored
--   as NULL and the page shows initials) and author_year_level, copied from the profile when a
--   post is submitted or edited, like author_name: signed-out visitors cannot read profiles.
-- * get_showcase_feed() also returns the author's id, photo and year, whether the post is longer
--   than its excerpt, and filters by author and by tag.
-- * get_showcase_author_details(): the author's profile and post counts, for the DevCom Head and
--   officers only (officers cannot read profiles directly).
--
-- Rollback (as a new forward migration):
--   DROP FUNCTION IF EXISTS public.get_showcase_author_details(uuid);
--   DROP FUNCTION IF EXISTS public.get_showcase_feed(timestamptz, uuid, text, integer, uuid, text);
--   -- recreate get_showcase_feed(timestamptz, uuid, text, integer) from 20261207033845, and
--   -- submit_showcase_post / update_own_showcase_post from the same file, then:
--   ALTER TABLE public.showcase_posts DROP COLUMN IF EXISTS author_avatar_url, DROP COLUMN IF EXISTS author_year_level;
-- ============================================================================================

BEGIN;

ALTER TABLE public.showcase_posts
  ADD COLUMN IF NOT EXISTS author_avatar_url text
    CONSTRAINT showcase_posts_author_avatar_google
    CHECK (author_avatar_url IS NULL OR (char_length(author_avatar_url) <= 600
      AND author_avatar_url ~ '^https://lh3\.googleusercontent\.com/[^\s"<>]+$')),
  ADD COLUMN IF NOT EXISTS author_year_level smallint
    CONSTRAINT showcase_posts_author_year_range
    CHECK (author_year_level IS NULL OR author_year_level BETWEEN 1 AND 5);

-- Only Google profile photos are copied: they are the only avatars the site's Content Security
-- Policy loads, and students can change profiles.avatar_url themselves.
CREATE OR REPLACE FUNCTION internal.showcase_avatar(p_url text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN char_length(btrim(COALESCE(p_url, ''))) <= 600
      AND btrim(COALESCE(p_url, '')) ~ '^https://lh3\.googleusercontent\.com/[^\s"<>]+$' THEN btrim(p_url)
  END;
$$;

CREATE OR REPLACE FUNCTION internal.showcase_year(p_year integer)
RETURNS smallint
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE WHEN p_year BETWEEN 1 AND 5 THEN p_year::smallint END;
$$;

REVOKE ALL ON FUNCTION internal.showcase_avatar(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION internal.showcase_year(integer) FROM PUBLIC, anon, authenticated;

UPDATE public.showcase_posts AS post
SET author_avatar_url = internal.showcase_avatar(profile.avatar_url),
    author_year_level = internal.showcase_year(profile.year_level)
FROM public.profiles AS profile
WHERE profile.id = post.profile_id;

-- ---------------------------------------------------------------------------------------------
-- Submitting and editing copy the author's profile (same signatures as before)
-- ---------------------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.submit_showcase_post(
  p_title text,
  p_body text,
  p_project_type text,
  p_tags text[] DEFAULT '{}',
  p_team_members text DEFAULT NULL,
  p_links jsonb DEFAULT '[]'::jsonb,
  p_media_ids uuid[] DEFAULT '{}',
  p_media_alts text[] DEFAULT '{}'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_post_id uuid;
BEGIN
  v_profile := internal.showcase_assert_author();
  PERFORM internal.enforce_rate_limit('showcase_submit', auth.uid()::text, 10, 3600);

  -- Serialise this author's submissions so two at once cannot both pass the pending limit.
  PERFORM pg_advisory_xact_lock(hashtextextended('showcase_submit:' || auth.uid()::text, 0));
  IF (SELECT count(*) FROM public.showcase_posts WHERE profile_id = auth.uid() AND status = 'pending') >= 3 THEN
    RAISE EXCEPTION 'SHOWCASE_PENDING_LIMIT';
  END IF;

  INSERT INTO public.showcase_posts (
    profile_id, author_name, author_program, author_avatar_url, author_year_level,
    title, body, project_type, tags, team_members, links
  ) VALUES (
    auth.uid(),
    COALESCE(NULLIF(btrim(v_profile.full_name), ''), 'CCIS Student'),
    NULLIF(btrim(COALESCE(v_profile.program, '')), ''),
    internal.showcase_avatar(v_profile.avatar_url),
    internal.showcase_year(v_profile.year_level),
    btrim(COALESCE(p_title, '')),
    btrim(COALESCE(p_body, '')),
    p_project_type,
    internal.showcase_clean_tags(p_tags),
    NULLIF(btrim(COALESCE(p_team_members, '')), ''),
    internal.showcase_clean_links(p_links)
  )
  RETURNING id INTO v_post_id;

  PERFORM internal.showcase_attach_media(v_post_id, p_media_ids, p_media_alts);
  RETURN v_post_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_own_showcase_post(
  p_post_id uuid,
  p_title text,
  p_body text,
  p_project_type text,
  p_tags text[] DEFAULT '{}',
  p_team_members text DEFAULT NULL,
  p_links jsonb DEFAULT '[]'::jsonb,
  p_media_ids uuid[] DEFAULT '{}',
  p_media_alts text[] DEFAULT '{}'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_status text;
BEGIN
  v_profile := internal.showcase_assert_author();
  PERFORM internal.enforce_rate_limit('showcase_submit', auth.uid()::text, 10, 3600);

  SELECT status INTO v_status
  FROM public.showcase_posts
  WHERE id = p_post_id AND profile_id = auth.uid()
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'SHOWCASE_POST_NOT_FOUND'; END IF;
  IF v_status NOT IN ('pending', 'rejected') THEN RAISE EXCEPTION 'SHOWCASE_POST_LOCKED'; END IF;

  UPDATE public.showcase_posts
  SET title = btrim(COALESCE(p_title, '')),
      body = btrim(COALESCE(p_body, '')),
      project_type = p_project_type,
      tags = internal.showcase_clean_tags(p_tags),
      team_members = NULLIF(btrim(COALESCE(p_team_members, '')), ''),
      links = internal.showcase_clean_links(p_links),
      -- An edit refreshes the copy of the profile (a new photo, program or year).
      author_name = COALESCE(NULLIF(btrim(v_profile.full_name), ''), 'CCIS Student'),
      author_program = NULLIF(btrim(COALESCE(v_profile.program, '')), ''),
      author_avatar_url = internal.showcase_avatar(v_profile.avatar_url),
      author_year_level = internal.showcase_year(v_profile.year_level),
      status = 'pending',
      rejection_reason = NULL,
      reviewed_by = NULL,
      reviewed_at = NULL
  WHERE id = p_post_id;

  PERFORM internal.showcase_attach_media(p_post_id, p_media_ids, p_media_alts);
  RETURN p_post_id;
END;
$$;

-- ---------------------------------------------------------------------------------------------
-- The feed: author fields, whether there is more to read, author and tag filters
-- ---------------------------------------------------------------------------------------------

DROP FUNCTION IF EXISTS public.get_showcase_feed(timestamptz, uuid, text, integer);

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
  photos jsonb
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
    COALESCE(media.photos, '[]'::jsonb)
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

-- One student's projects, newest first (the author view).
CREATE INDEX IF NOT EXISTS showcase_posts_author_feed_idx
  ON public.showcase_posts (profile_id, published_at DESC, id DESC) WHERE status = 'approved';

-- ---------------------------------------------------------------------------------------------
-- Author details for reviewers
-- ---------------------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_showcase_author_details(p_post_id uuid)
RETURNS TABLE (
  author_id uuid,
  full_name text,
  email text,
  student_number text,
  program text,
  year_level integer,
  section text,
  avatar_url text,
  profile_status text,
  published_posts integer,
  pending_posts integer,
  rejected_posts integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF public.get_user_role() NOT IN ('devcom_head', 'officer') THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;

  RETURN QUERY
  SELECT
    profile.id,
    profile.full_name,
    profile.email,
    profile.student_number,
    profile.program,
    profile.year_level::integer,
    profile.section,
    internal.showcase_avatar(profile.avatar_url),
    profile.status,
    (SELECT count(*)::integer FROM public.showcase_posts AS p WHERE p.profile_id = profile.id AND p.status = 'approved'),
    (SELECT count(*)::integer FROM public.showcase_posts AS p WHERE p.profile_id = profile.id AND p.status = 'pending'),
    (SELECT count(*)::integer FROM public.showcase_posts AS p WHERE p.profile_id = profile.id AND p.status = 'rejected')
  FROM public.showcase_posts AS post
  JOIN public.profiles AS profile ON profile.id = post.profile_id
  WHERE post.id = p_post_id;
END;
$$;

REVOKE ALL ON FUNCTION public.get_showcase_author_details(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_showcase_author_details(uuid) TO authenticated;

COMMIT;
