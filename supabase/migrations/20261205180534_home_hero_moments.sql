-- Home hero moments: the four event photographs on the home page hero, each with the story of
-- the moment it was taken. Content staff (DevCom Head, Content Committee) edit them in the admin
-- console; everyone can read them.
--
-- The four slots are fixed: rows are seeded here and clients may only UPDATE the editable
-- columns. There is no client INSERT or DELETE, so the hero can never lose a photograph.
--
-- Rollback (only after the frontend no longer reads this table; it falls back to the
-- built-in photographs when the table is missing):
--   DROP TABLE IF EXISTS public.home_hero_moments;
--   DROP FUNCTION IF EXISTS public.touch_home_hero_moment();

BEGIN;

CREATE TABLE IF NOT EXISTS public.home_hero_moments (
  slot smallint PRIMARY KEY CHECK (slot BETWEEN 1 AND 4),
  -- A stable UUID per slot, used as the entity id of uploaded media assets.
  id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  -- The short label shown on the photograph's tag.
  event_name text NOT NULL CHECK (char_length(btrim(event_name)) BETWEEN 1 AND 60),
  taken_on date,
  location text CHECK (location IS NULL OR char_length(location) <= 120),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 1200),
  photo_credit text CHECK (photo_credit IS NULL OR char_length(photo_credit) <= 120),
  -- Only the site's own photographs or images uploaded through the media pipeline into
  -- banners/home-moments are accepted, never an arbitrary external URL.
  image_url text NOT NULL CHECK (
    char_length(image_url) <= 600
    AND image_url ~ '^(/images/moments/[a-z0-9.-]+\.webp|https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/banners/home-moments/[A-Za-z0-9/._-]+\.webp)$'
  ),
  image_thumb_url text NOT NULL CHECK (
    char_length(image_thumb_url) <= 600
    AND image_thumb_url ~ '^(/images/home/[a-z0-9.-]+\.webp|https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/banners/home-moments/[A-Za-z0-9/._-]+\.webp)$'
  ),
  image_alt text NOT NULL CHECK (char_length(btrim(image_alt)) BETWEEN 1 AND 300),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users (id) ON DELETE SET NULL
);

COMMENT ON TABLE public.home_hero_moments IS
  'The four event photographs on the public home hero and the story of each moment.';

-- Keep the audit columns honest: they are set by the database, not by the client.
CREATE OR REPLACE FUNCTION public.touch_home_hero_moment()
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

REVOKE ALL ON FUNCTION public.touch_home_hero_moment() FROM PUBLIC;

DROP TRIGGER IF EXISTS home_hero_moments_touch ON public.home_hero_moments;
CREATE TRIGGER home_hero_moments_touch
BEFORE UPDATE ON public.home_hero_moments
FOR EACH ROW EXECUTE FUNCTION public.touch_home_hero_moment();

ALTER TABLE public.home_hero_moments ENABLE ROW LEVEL SECURITY;

-- Table privileges: read for everyone, update of the content columns only for signed-in users
-- (RLS below narrows that to content staff). No INSERT or DELETE for clients.
REVOKE ALL ON public.home_hero_moments FROM anon, authenticated;
GRANT SELECT ON public.home_hero_moments TO anon, authenticated;
GRANT UPDATE (
  title, event_name, taken_on, location, description, photo_credit,
  image_url, image_thumb_url, image_alt
) ON public.home_hero_moments TO authenticated;

DROP POLICY IF EXISTS home_hero_moments_public_read ON public.home_hero_moments;
CREATE POLICY home_hero_moments_public_read ON public.home_hero_moments
FOR SELECT TO anon, authenticated
USING (true);

DROP POLICY IF EXISTS home_hero_moments_content_update ON public.home_hero_moments;
CREATE POLICY home_hero_moments_content_update ON public.home_hero_moments
FOR UPDATE TO authenticated
USING ((SELECT public.get_user_role()) IN ('devcom_head', 'comm_content'))
WITH CHECK ((SELECT public.get_user_role()) IN ('devcom_head', 'comm_content'));

-- The four photographs the site ships with. Dates and places are left for staff to fill in.
INSERT INTO public.home_hero_moments (
  slot, title, event_name, description, photo_credit, image_url, image_thumb_url, image_alt
) VALUES
  (1,
   'InfoTechnOlympics 2026: The Tech Odyssey',
   'InfoTechnOlympics 2026',
   'Competitors and faculty gather in the computer laboratory during InfoTechnOlympics 2026: The Tech Odyssey.',
   'Misael Christian Gaddi',
   '/images/moments/moment-1.3b8010f5.webp',
   '/images/home/moment-1-sm.eacb84b6.webp',
   'Students and two faculty members posing in a computer laboratory during InfoTechnOlympics 2026'),
  (2,
   'Linux Administration category awardees',
   'InfoTechnOlympics 2026',
   'Linux Administration competitors hold up their certificates beside the category judges on the InfoTechnOlympics 2026 stage.',
   'Steven Brylle Mendoza',
   '/images/moments/moment-2.a5288252.webp',
   '/images/home/moment-2-sm.e36d4752.webp',
   'Students holding certificates on a stage under a Linux Administration category judges screen'),
  (3,
   'UMak C.A.R.E.S',
   'UMak C.A.R.E.S',
   'Students fill the auditorium for UMak C.A.R.E.S, the Campus Awareness Response Educational Service.',
   NULL,
   '/images/moments/moment-3.3cc7a6a8.webp',
   '/images/home/moment-3-sm.042cf989.webp',
   'A full auditorium of students in university uniforms seated for UMak C.A.R.E.S'),
  (4,
   'UMak C.A.R.E.S group photo',
   'UMak C.A.R.E.S',
   'Students and speakers gather for a group photo at UMak C.A.R.E.S.',
   NULL,
   '/images/moments/moment-4.28f48c56.webp',
   '/images/home/moment-4-sm.9836f6a9.webp',
   'Hundreds of students and three speakers posing for a group photo in an auditorium')
ON CONFLICT (slot) DO NOTHING;

COMMIT;
