-- Students Showcase: approved students post their projects (thesis, PBL, capstone and others)
-- with up to four photos; an officer approves each post before the public sees it.
--
-- DEVELOPMENT ONLY. Do not apply this migration to production until the owner releases the
-- showcase (see the Students Showcase plan). The page itself is hidden behind
-- VITE_ENABLE_SHOWCASE.
--
-- Photos live in Cloudflare R2, not in Supabase Storage: this database only keeps their keys
-- (posts/{uuid}/main.webp and posts/{uuid}/thumb.webp). The upload endpoint
-- (api/showcase/media.ts) writes the files and then records them with register_showcase_media()
-- using the student's own token.
--
-- Clients never write these tables directly. Every write is an RPC that checks the caller:
--   register_showcase_media, discard_showcase_media, submit_showcase_post,
--   update_own_showcase_post, delete_own_showcase_post, review_showcase_post.
-- The daily clean-up (api/showcase/sweep.ts) uses two service-role-only functions.
--
-- Rollback (the page disappears when VITE_ENABLE_SHOWCASE is unset):
--   DROP FUNCTION IF EXISTS public.get_showcase_feed(timestamptz, uuid, text, integer);
--   DROP FUNCTION IF EXISTS public.register_showcase_media(text, text, integer, integer, integer, integer);
--   DROP FUNCTION IF EXISTS public.discard_showcase_media(uuid);
--   DROP FUNCTION IF EXISTS public.submit_showcase_post(text, text, text, text[], text, jsonb, uuid[], text[]);
--   DROP FUNCTION IF EXISTS public.update_own_showcase_post(uuid, text, text, text, text[], text, jsonb, uuid[], text[]);
--   DROP FUNCTION IF EXISTS public.delete_own_showcase_post(uuid);
--   DROP FUNCTION IF EXISTS public.review_showcase_post(uuid, text, text);
--   DROP FUNCTION IF EXISTS public.showcase_sweep_candidates(integer);
--   DROP FUNCTION IF EXISTS public.showcase_forget_media(uuid[]);
--   DROP FUNCTION IF EXISTS internal.showcase_assert_author();
--   DROP FUNCTION IF EXISTS internal.showcase_clean_tags(text[]);
--   DROP FUNCTION IF EXISTS internal.showcase_clean_links(jsonb);
--   DROP FUNCTION IF EXISTS internal.showcase_attach_media(uuid, uuid[], text[]);
--   DROP TABLE IF EXISTS public.showcase_media;
--   DROP TABLE IF EXISTS public.showcase_posts;
-- R2 objects are kept until their deletion is approved separately.

BEGIN;

-- ---------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.showcase_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  -- Copied from the profile when the post is submitted: signed-out visitors cannot read profiles.
  author_name text NOT NULL CHECK (char_length(author_name) BETWEEN 1 AND 255),
  author_program text CHECK (author_program IS NULL OR char_length(author_program) <= 120),
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 120),
  body text NOT NULL CHECK (char_length(body) BETWEEN 10 AND 4000),
  project_type text NOT NULL CHECK (project_type IN ('thesis', 'pbl', 'capstone', 'other')),
  tags text[] NOT NULL DEFAULT '{}' CHECK (cardinality(tags) <= 5),
  team_members text CHECK (team_members IS NULL OR char_length(team_members) <= 500),
  links jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(links) = 'array' AND jsonb_array_length(links) <= 3),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'hidden')),
  rejection_reason text CHECK (rejection_reason IS NULL OR char_length(rejection_reason) <= 500),
  reviewed_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT showcase_posts_approved_has_date CHECK (status <> 'approved' OR published_at IS NOT NULL),
  CONSTRAINT showcase_posts_rejected_has_reason CHECK (status <> 'rejected' OR rejection_reason IS NOT NULL)
);

COMMENT ON TABLE public.showcase_posts IS
  'Students Showcase posts. Public only once approved; written only through the showcase RPCs.';

-- The feed reads approved posts newest first and pages by (published_at, id).
CREATE INDEX IF NOT EXISTS showcase_posts_feed_idx
  ON public.showcase_posts (published_at DESC, id DESC) WHERE status = 'approved';
CREATE INDEX IF NOT EXISTS showcase_posts_profile_idx
  ON public.showcase_posts (profile_id, created_at DESC);
CREATE INDEX IF NOT EXISTS showcase_posts_review_queue_idx
  ON public.showcase_posts (created_at) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS showcase_posts_reviewed_by_idx
  ON public.showcase_posts (reviewed_by) WHERE reviewed_by IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.showcase_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Both links survive a deleted account or post as NULL, so the daily clean-up can still find
  -- the row and remove its files from R2.
  profile_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  post_id uuid REFERENCES public.showcase_posts (id) ON DELETE SET NULL,
  position smallint CHECK (position BETWEEN 0 AND 3),
  object_key text NOT NULL UNIQUE
    CHECK (object_key ~ '^posts/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/main\.webp$'),
  thumb_key text NOT NULL UNIQUE
    CHECK (thumb_key ~ '^posts/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/thumb\.webp$'),
  width integer NOT NULL CHECK (width BETWEEN 1 AND 4096),
  height integer NOT NULL CHECK (height BETWEEN 1 AND 4096),
  bytes integer NOT NULL CHECK (bytes BETWEEN 1 AND 614400),
  thumb_bytes integer NOT NULL CHECK (thumb_bytes BETWEEN 1 AND 204800),
  alt_text text CHECK (alt_text IS NULL OR char_length(alt_text) <= 200),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT showcase_media_same_folder CHECK (split_part(object_key, '/', 2) = split_part(thumb_key, '/', 2)),
  -- An attached photo has a slot. (A deleted post only clears post_id, so a detached photo may
  -- keep a stale position; it is ignored and reset when the photo is attached again.)
  CONSTRAINT showcase_media_attached_has_position CHECK (post_id IS NULL OR position IS NOT NULL),
  CONSTRAINT showcase_media_one_per_slot UNIQUE (post_id, position)
);

COMMENT ON TABLE public.showcase_media IS
  'Photos of Students Showcase posts. Files are in Cloudflare R2; rows keep their keys.';

CREATE INDEX IF NOT EXISTS showcase_media_post_idx ON public.showcase_media (post_id, position) WHERE post_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS showcase_media_profile_idx ON public.showcase_media (profile_id, created_at DESC);
CREATE INDEX IF NOT EXISTS showcase_media_unattached_idx ON public.showcase_media (created_at) WHERE post_id IS NULL;

-- updated_at is set by the database.
CREATE OR REPLACE FUNCTION internal.touch_showcase_post()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION internal.touch_showcase_post() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS showcase_posts_touch ON public.showcase_posts;
CREATE TRIGGER showcase_posts_touch
BEFORE UPDATE ON public.showcase_posts
FOR EACH ROW EXECUTE FUNCTION internal.touch_showcase_post();

-- ---------------------------------------------------------------------------------------------
-- Row-level security: read only. No client role may INSERT, UPDATE or DELETE directly.
-- ---------------------------------------------------------------------------------------------

ALTER TABLE public.showcase_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.showcase_posts FORCE ROW LEVEL SECURITY;
ALTER TABLE public.showcase_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.showcase_media FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.showcase_posts, public.showcase_media FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.showcase_posts, public.showcase_media TO anon, authenticated;
GRANT ALL ON public.showcase_posts, public.showcase_media TO service_role;

-- Anonymous policies never call get_user_role (security contract).
DROP POLICY IF EXISTS showcase_posts_anon_read ON public.showcase_posts;
CREATE POLICY showcase_posts_anon_read ON public.showcase_posts
FOR SELECT TO anon
USING (status = 'approved');

DROP POLICY IF EXISTS showcase_posts_authenticated_read ON public.showcase_posts;
CREATE POLICY showcase_posts_authenticated_read ON public.showcase_posts
FOR SELECT TO authenticated
USING (
  status = 'approved'
  OR profile_id = (SELECT auth.uid())
  OR (SELECT public.get_user_role()) IN ('devcom_head', 'officer')
);

DROP POLICY IF EXISTS showcase_media_anon_read ON public.showcase_media;
CREATE POLICY showcase_media_anon_read ON public.showcase_media
FOR SELECT TO anon
USING (post_id IN (SELECT post.id FROM public.showcase_posts AS post WHERE post.status = 'approved'));

DROP POLICY IF EXISTS showcase_media_authenticated_read ON public.showcase_media;
CREATE POLICY showcase_media_authenticated_read ON public.showcase_media
FOR SELECT TO authenticated
USING (
  profile_id = (SELECT auth.uid())
  OR (SELECT public.get_user_role()) IN ('devcom_head', 'officer')
  OR post_id IN (SELECT post.id FROM public.showcase_posts AS post WHERE post.status = 'approved')
);

-- ---------------------------------------------------------------------------------------------
-- Internal helpers (not callable by API roles)
-- ---------------------------------------------------------------------------------------------

-- The caller's profile, when it may post: signed in, approved, not banned.
CREATE OR REPLACE FUNCTION internal.showcase_assert_author()
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT * INTO v_profile FROM public.profiles WHERE id = auth.uid();
  IF NOT FOUND OR v_profile.status <> 'approved' THEN
    RAISE EXCEPTION 'APPROVED_PROFILE_REQUIRED';
  END IF;
  IF v_profile.banned AND (v_profile.banned_until IS NULL OR v_profile.banned_until > now()) THEN
    RAISE EXCEPTION 'ACCOUNT_BANNED';
  END IF;
  RETURN v_profile;
END;
$$;

-- Tags: trimmed, lower case, without '#', 1-30 characters, no duplicates, at most five.
CREATE OR REPLACE FUNCTION internal.showcase_clean_tags(p_tags text[])
RETURNS text[]
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_clean text[];
BEGIN
  SELECT COALESCE(array_agg(tag ORDER BY first_seen), '{}')
  INTO v_clean
  FROM (
    SELECT tag, min(ordinality) AS first_seen
    FROM (
      SELECT lower(btrim(ltrim(btrim(raw), '#'))) AS tag, ordinality
      FROM unnest(COALESCE(p_tags, '{}')) WITH ORDINALITY AS t(raw, ordinality)
    ) AS cleaned
    WHERE tag <> ''
    GROUP BY tag
  ) AS distinct_tags;

  IF cardinality(v_clean) > 5 THEN RAISE EXCEPTION 'SHOWCASE_TOO_MANY_TAGS'; END IF;
  IF EXISTS (SELECT 1 FROM unnest(v_clean) AS tag WHERE char_length(tag) > 30 OR tag !~ '^[a-z0-9][a-z0-9 ._+-]*$') THEN
    RAISE EXCEPTION 'SHOWCASE_INVALID_TAG';
  END IF;
  RETURN v_clean;
END;
$$;

-- Links: at most three {label, url} objects; https only; labels optional.
CREATE OR REPLACE FUNCTION internal.showcase_clean_links(p_links jsonb)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_item jsonb;
  v_url text;
  v_label text;
  v_clean jsonb := '[]'::jsonb;
BEGIN
  IF p_links IS NULL OR p_links = 'null'::jsonb THEN RETURN '[]'::jsonb; END IF;
  IF jsonb_typeof(p_links) <> 'array' OR jsonb_array_length(p_links) > 3 THEN
    RAISE EXCEPTION 'SHOWCASE_INVALID_LINKS';
  END IF;
  FOR v_item IN SELECT value FROM jsonb_array_elements(p_links) LOOP
    IF jsonb_typeof(v_item) <> 'object' THEN RAISE EXCEPTION 'SHOWCASE_INVALID_LINKS'; END IF;
    v_url := btrim(COALESCE(v_item ->> 'url', ''));
    v_label := NULLIF(btrim(COALESCE(v_item ->> 'label', '')), '');
    IF v_url !~ '^https://[^\s/$.?#][^\s]*$' OR char_length(v_url) > 300 THEN
      RAISE EXCEPTION 'SHOWCASE_INVALID_LINKS';
    END IF;
    IF v_label IS NOT NULL AND char_length(v_label) > 60 THEN RAISE EXCEPTION 'SHOWCASE_INVALID_LINKS'; END IF;
    v_clean := v_clean || jsonb_build_array(jsonb_build_object('url', v_url, 'label', v_label));
  END LOOP;
  RETURN v_clean;
END;
$$;

-- Attaches the caller's own, not yet attached photos to a post in the given order, replacing
-- whatever the post had (photos taken off the post are detached; the daily clean-up removes them).
CREATE OR REPLACE FUNCTION internal.showcase_attach_media(p_post_id uuid, p_media_ids uuid[], p_alts text[])
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_ids uuid[] := COALESCE(p_media_ids, '{}');
  v_usable integer;
BEGIN
  IF cardinality(v_ids) > 4 THEN RAISE EXCEPTION 'SHOWCASE_TOO_MANY_PHOTOS'; END IF;
  IF cardinality(v_ids) <> (SELECT count(DISTINCT id) FROM unnest(v_ids) AS id) THEN
    RAISE EXCEPTION 'SHOWCASE_MEDIA_INVALID';
  END IF;
  IF cardinality(COALESCE(p_alts, '{}')) > cardinality(v_ids)
     OR EXISTS (SELECT 1 FROM unnest(COALESCE(p_alts, '{}')) AS alt WHERE char_length(alt) > 200) THEN
    RAISE EXCEPTION 'SHOWCASE_MEDIA_INVALID';
  END IF;

  -- Every photo must belong to the caller and be free, or already be on this same post.
  SELECT count(*) INTO v_usable
  FROM public.showcase_media
  WHERE id = ANY (v_ids)
    AND profile_id = auth.uid()
    AND (post_id IS NULL OR post_id = p_post_id);
  IF v_usable <> cardinality(v_ids) THEN RAISE EXCEPTION 'SHOWCASE_MEDIA_INVALID'; END IF;

  -- Free the slots first so the (post_id, position) uniqueness never trips mid-way.
  UPDATE public.showcase_media SET post_id = NULL, position = NULL WHERE post_id = p_post_id;

  UPDATE public.showcase_media AS media
  SET post_id = p_post_id,
      position = (picked.ordinality - 1)::smallint,
      alt_text = NULLIF(btrim(COALESCE(p_alts[picked.ordinality], '')), '')
  FROM unnest(v_ids) WITH ORDINALITY AS picked(id, ordinality)
  WHERE media.id = picked.id;
END;
$$;

REVOKE ALL ON FUNCTION internal.showcase_assert_author() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION internal.showcase_clean_tags(text[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION internal.showcase_clean_links(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION internal.showcase_attach_media(uuid, uuid[], text[]) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Student RPCs
-- ---------------------------------------------------------------------------------------------

-- Records a photo the upload endpoint has just stored in R2. At most 20 a day per student.
CREATE OR REPLACE FUNCTION public.register_showcase_media(
  p_object_key text,
  p_thumb_key text,
  p_width integer,
  p_height integer,
  p_bytes integer,
  p_thumb_bytes integer
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id uuid;
BEGIN
  PERFORM internal.showcase_assert_author();
  PERFORM internal.enforce_rate_limit('showcase_media_upload', auth.uid()::text, 20, 86400);

  INSERT INTO public.showcase_media (profile_id, object_key, thumb_key, width, height, bytes, thumb_bytes)
  VALUES (auth.uid(), p_object_key, p_thumb_key, p_width, p_height, p_bytes, p_thumb_bytes)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

-- Removes one of the caller's photos that is not on a post (taken out in the composer) and
-- returns its keys so the endpoint can delete the files from R2.
CREATE OR REPLACE FUNCTION public.discard_showcase_media(p_media_id uuid)
RETURNS TABLE (object_key text, thumb_key text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  RETURN QUERY
  DELETE FROM public.showcase_media AS media
  WHERE media.id = p_media_id
    AND media.profile_id = auth.uid()
    AND media.post_id IS NULL
  RETURNING media.object_key, media.thumb_key;
END;
$$;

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
    profile_id, author_name, author_program, title, body, project_type, tags, team_members, links
  ) VALUES (
    auth.uid(),
    COALESCE(NULLIF(btrim(v_profile.full_name), ''), 'CCIS Student'),
    NULLIF(btrim(COALESCE(v_profile.program, '')), ''),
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

-- Edits the caller's own pending or rejected post; it goes back to the review queue.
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
  v_status text;
BEGIN
  PERFORM internal.showcase_assert_author();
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
      status = 'pending',
      rejection_reason = NULL,
      reviewed_by = NULL,
      reviewed_at = NULL
  WHERE id = p_post_id;

  PERFORM internal.showcase_attach_media(p_post_id, p_media_ids, p_media_alts);
  RETURN p_post_id;
END;
$$;

-- Owners delete their own posts; the DevCom Head and officers may delete any post. The photos
-- are detached and removed from R2 by the daily clean-up.
CREATE OR REPLACE FUNCTION public.delete_own_showcase_post(p_post_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rows integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  DELETE FROM public.showcase_posts
  WHERE id = p_post_id
    AND (profile_id = auth.uid() OR public.get_user_role() IN ('devcom_head', 'officer'));
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows = 1;
END;
$$;

-- ---------------------------------------------------------------------------------------------
-- Staff RPC
-- ---------------------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.review_showcase_post(p_post_id uuid, p_decision text, p_reason text DEFAULT NULL)
RETURNS public.showcase_posts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_reason text := NULLIF(btrim(COALESCE(p_reason, '')), '');
  v_post public.showcase_posts%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF public.get_user_role() NOT IN ('devcom_head', 'officer') THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  IF p_decision NOT IN ('approved', 'rejected', 'hidden') THEN RAISE EXCEPTION 'SHOWCASE_INVALID_DECISION'; END IF;
  IF p_decision = 'rejected' AND v_reason IS NULL THEN RAISE EXCEPTION 'SHOWCASE_REASON_REQUIRED'; END IF;
  IF v_reason IS NOT NULL AND char_length(v_reason) > 500 THEN RAISE EXCEPTION 'SHOWCASE_REASON_TOO_LONG'; END IF;

  UPDATE public.showcase_posts
  SET status = p_decision,
      rejection_reason = CASE WHEN p_decision = 'approved' THEN NULL ELSE v_reason END,
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      published_at = CASE WHEN p_decision = 'approved' THEN COALESCE(published_at, now()) ELSE published_at END
  WHERE id = p_post_id
  RETURNING * INTO v_post;
  IF NOT FOUND THEN RAISE EXCEPTION 'SHOWCASE_POST_NOT_FOUND'; END IF;
  RETURN v_post;
END;
$$;

-- ---------------------------------------------------------------------------------------------
-- Public feed: approved posts only, newest first, paged by (published_at, id). It runs with the
-- caller's rights, so RLS still applies; it returns an excerpt and small photos only.
-- ---------------------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_showcase_feed(
  p_before_published_at timestamptz DEFAULT NULL,
  p_before_id uuid DEFAULT NULL,
  p_project_type text DEFAULT NULL,
  p_limit integer DEFAULT 10
)
RETURNS TABLE (
  id uuid,
  author_name text,
  author_program text,
  title text,
  excerpt text,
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
    post.author_name,
    post.author_program,
    post.title,
    CASE WHEN char_length(post.body) > 280 THEN left(post.body, 279) || '…' ELSE post.body END,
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
    AND (
      p_before_published_at IS NULL
      OR (post.published_at, post.id) < (p_before_published_at, COALESCE(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid))
    )
  ORDER BY post.published_at DESC, post.id DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 10), 1), 12);
$$;

-- ---------------------------------------------------------------------------------------------
-- Daily clean-up (service role only; called by api/showcase/sweep.ts)
-- ---------------------------------------------------------------------------------------------

-- Deletes rejected posts reviewed more than 30 days ago, then lists photos that are on no post
-- and older than 24 hours.
CREATE OR REPLACE FUNCTION public.showcase_sweep_candidates(p_limit integer DEFAULT 200)
RETURNS TABLE (id uuid, object_key text, thumb_key text)
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  DELETE FROM public.showcase_posts AS post
  WHERE post.status = 'rejected' AND post.reviewed_at < now() - interval '30 days';

  RETURN QUERY
  SELECT media.id, media.object_key, media.thumb_key
  FROM public.showcase_media AS media
  WHERE media.post_id IS NULL AND media.created_at < now() - interval '24 hours'
  ORDER BY media.created_at
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 200), 1), 1000);
END;
$$;

-- Forgets photos whose files the sweep has removed from R2 (only if still unattached).
CREATE OR REPLACE FUNCTION public.showcase_forget_media(p_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_rows integer;
BEGIN
  DELETE FROM public.showcase_media WHERE id = ANY (COALESCE(p_ids, '{}')) AND post_id IS NULL;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows;
END;
$$;

-- ---------------------------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------------------------

REVOKE ALL ON FUNCTION public.register_showcase_media(text, text, integer, integer, integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.discard_showcase_media(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.submit_showcase_post(text, text, text, text[], text, jsonb, uuid[], text[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.update_own_showcase_post(uuid, text, text, text, text[], text, jsonb, uuid[], text[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delete_own_showcase_post(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.review_showcase_post(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_showcase_feed(timestamptz, uuid, text, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.showcase_sweep_candidates(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.showcase_forget_media(uuid[]) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.register_showcase_media(text, text, integer, integer, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.discard_showcase_media(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_showcase_post(text, text, text, text[], text, jsonb, uuid[], text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_own_showcase_post(uuid, text, text, text, text[], text, jsonb, uuid[], text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_own_showcase_post(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.review_showcase_post(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_showcase_feed(timestamptz, uuid, text, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.showcase_sweep_candidates(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.showcase_forget_media(uuid[]) TO service_role;

COMMIT;
