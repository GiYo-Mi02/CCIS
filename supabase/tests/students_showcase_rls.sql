\set ON_ERROR_STOP on

-- Students Showcase: signed-out visitors see only approved posts; students write only through
-- the RPCs, only their own posts and photos, within the pending, photo and upload limits; only
-- the DevCom Head and officers review; the clean-up functions are service-role only.

BEGIN;

-- The counts below assume the showcase holds only this test's posts. On a shared database
-- (the dev project) start from an empty showcase; the whole file is rolled back at the end,
-- so nothing real is removed.
DELETE FROM public.showcase_posts;
DELETE FROM public.showcase_media;

INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) VALUES
  ('00000000-0000-0000-0000-000000000000', '42000000-0000-0000-0000-000000000001',
   'authenticated', 'authenticated', 'showcase-head-test@umak.edu.ph', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '42000000-0000-0000-0000-000000000002',
   'authenticated', 'authenticated', 'showcase-officer-test@umak.edu.ph', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '42000000-0000-0000-0000-000000000003',
   'authenticated', 'authenticated', 'showcase-student-a-test@umak.edu.ph', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '42000000-0000-0000-0000-000000000004',
   'authenticated', 'authenticated', 'showcase-student-b-test@umak.edu.ph', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '42000000-0000-0000-0000-000000000005',
   'authenticated', 'authenticated', 'showcase-pending-test@umak.edu.ph', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '42000000-0000-0000-0000-000000000006',
   'authenticated', 'authenticated', 'showcase-content-test@umak.edu.ph', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '42000000-0000-0000-0000-000000000007',
   'authenticated', 'authenticated', 'showcase-banned-test@umak.edu.ph', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '42000000-0000-0000-0000-000000000008',
   'authenticated', 'authenticated', 'showcase-student-c-test@umak.edu.ph', '', now(), '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '42000000-0000-0000-0000-000000000009',
   'authenticated', 'authenticated', 'showcase-student-d-test@umak.edu.ph', '', now(), '{}', '{}', now(), now());

UPDATE public.profiles SET role = 'devcom_head', status = 'approved' WHERE id = '42000000-0000-0000-0000-000000000001';
UPDATE public.profiles SET role = 'officer', status = 'approved' WHERE id = '42000000-0000-0000-0000-000000000002';
UPDATE public.profiles SET role = 'student', status = 'approved', full_name = 'Ana Student', program = 'BSCS'
  WHERE id = '42000000-0000-0000-0000-000000000003';
UPDATE public.profiles SET role = 'student', status = 'approved', full_name = 'Ben Student'
  WHERE id = '42000000-0000-0000-0000-000000000004';
UPDATE public.profiles SET role = 'student', status = 'pending' WHERE id = '42000000-0000-0000-0000-000000000005';
UPDATE public.profiles SET role = 'comm_content', status = 'approved' WHERE id = '42000000-0000-0000-0000-000000000006';
UPDATE public.profiles SET role = 'student', status = 'approved', banned = true, banned_until = NULL
  WHERE id = '42000000-0000-0000-0000-000000000007';
-- C has a Google profile photo; D's avatar points somewhere else and must not be copied.
UPDATE public.profiles SET role = 'student', status = 'approved', full_name = 'Cara Student', program = 'BSIT',
  year_level = 3, avatar_url = 'https://lh3.googleusercontent.com/a/cara-photo=s96-c'
  WHERE id = '42000000-0000-0000-0000-000000000008';
UPDATE public.profiles SET role = 'student', status = 'approved', full_name = 'Dan Student',
  avatar_url = 'https://tracker.example/pixel.gif'
  WHERE id = '42000000-0000-0000-0000-000000000009';

-- Ids shared between the blocks below live in transaction-local settings (showcase.*).

-- -------------------------------------------------------------------------------------------
-- Who may upload, and no direct writes
-- -------------------------------------------------------------------------------------------
DO $uploads$
DECLARE
  v_id uuid;
  v_folder text;
  v_rows integer;
BEGIN
  SET LOCAL ROLE authenticated;

  -- A student whose profile is not approved yet cannot upload.
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000005')::text, true);
  BEGIN
    v_folder := gen_random_uuid()::text;
    PERFORM public.register_showcase_media('posts/' || v_folder || '/main.webp', 'posts/' || v_folder || '/thumb.webp', 1600, 900, 200000, 30000);
    RAISE EXCEPTION 'an unapproved student registered a photo';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%APPROVED_PROFILE_REQUIRED%' THEN RAISE; END IF;
  END;

  -- A banned student cannot upload.
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000007')::text, true);
  BEGIN
    v_folder := gen_random_uuid()::text;
    PERFORM public.register_showcase_media('posts/' || v_folder || '/main.webp', 'posts/' || v_folder || '/thumb.webp', 1600, 900, 200000, 30000);
    RAISE EXCEPTION 'a banned student registered a photo';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%ACCOUNT_BANNED%' THEN RAISE; END IF;
  END;

  -- Student A registers four photos.
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000003')::text, true);
  FOR i IN 1..4 LOOP
    v_folder := gen_random_uuid()::text;
    v_id := public.register_showcase_media('posts/' || v_folder || '/main.webp', 'posts/' || v_folder || '/thumb.webp', 1600, 900, 200000, 30000);
    PERFORM set_config('showcase.a_photo_' || i, v_id::text, true);
  END LOOP;

  -- Keys must have the server's shape, and the photo and its small version share a folder.
  BEGIN
    PERFORM public.register_showcase_media('../evil/main.webp', 'posts/' || gen_random_uuid() || '/thumb.webp', 10, 10, 10, 10);
    RAISE EXCEPTION 'a malformed object key was accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    PERFORM public.register_showcase_media('posts/' || gen_random_uuid() || '/main.webp', 'posts/' || gen_random_uuid() || '/thumb.webp', 10, 10, 10, 10);
    RAISE EXCEPTION 'a photo and small version from different folders were accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  -- Oversized photos are refused.
  BEGIN
    v_folder := gen_random_uuid()::text;
    PERFORM public.register_showcase_media('posts/' || v_folder || '/main.webp', 'posts/' || v_folder || '/thumb.webp', 1600, 900, 5000000, 30000);
    RAISE EXCEPTION 'an oversized photo was accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  -- No direct writes on either table.
  BEGIN
    INSERT INTO public.showcase_posts (profile_id, author_name, title, body, project_type, status, published_at)
    VALUES (auth.uid(), 'x', 'Direct post', 'Trying to skip the review queue', 'pbl', 'approved', now());
    RAISE EXCEPTION 'a student inserted a post directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    UPDATE public.showcase_media SET width = 1 WHERE profile_id = auth.uid();
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows <> 0 THEN RAISE EXCEPTION 'a student updated media directly'; END IF;
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    DELETE FROM public.showcase_media WHERE profile_id = auth.uid();
    RAISE EXCEPTION 'a student deleted media directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$uploads$;

RESET ROLE;

-- -------------------------------------------------------------------------------------------
-- Submitting, and keeping other people's photos and pending posts private
-- -------------------------------------------------------------------------------------------
DO $submit$
DECLARE
  v_post uuid;
  v_status text;
  v_tags text[];
  v_count integer;
BEGIN
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000003')::text, true);

  -- Bad links and too many tags are refused.
  BEGIN
    PERFORM public.submit_showcase_post('Thesis', 'A long enough description.', 'thesis', '{}', NULL,
      '[{"url": "http://not-https.example"}]'::jsonb, '{}', '{}');
    RAISE EXCEPTION 'a non-https link was accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%SHOWCASE_INVALID_LINKS%' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.submit_showcase_post('Thesis', 'A long enough description.', 'thesis',
      ARRAY['a', 'b', 'c', 'd', 'e', 'f'], NULL, '[]'::jsonb, '{}', '{}');
    RAISE EXCEPTION 'six tags were accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%SHOWCASE_TOO_MANY_TAGS%' THEN RAISE; END IF;
  END;
  -- A fifth photo is refused.
  BEGIN
    PERFORM public.submit_showcase_post('Thesis', 'A long enough description.', 'thesis', '{}', NULL, '[]'::jsonb,
      ARRAY[current_setting('showcase.a_photo_1')::uuid, current_setting('showcase.a_photo_2')::uuid,
            current_setting('showcase.a_photo_3')::uuid, current_setting('showcase.a_photo_4')::uuid,
            gen_random_uuid()], '{}');
    RAISE EXCEPTION 'five photos were accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%SHOWCASE_TOO_MANY_PHOTOS%' THEN RAISE; END IF;
  END;

  -- A valid post with four photos; tags are cleaned and the author is copied from the profile.
  v_post := public.submit_showcase_post(
    '  Campus Navigator  ', 'An indoor map of the campus built for our PBL. ' || repeat('More detail. ', 40), 'pbl',
    ARRAY['#React', 'react', ' Maps '], 'Ana, Ben', '[{"url": "https://github.com/example/navigator", "label": "Code"}]'::jsonb,
    ARRAY[current_setting('showcase.a_photo_1')::uuid, current_setting('showcase.a_photo_2')::uuid,
          current_setting('showcase.a_photo_3')::uuid, current_setting('showcase.a_photo_4')::uuid],
    ARRAY['Home screen', 'Floor map']);
  PERFORM set_config('showcase.a_post', v_post::text, true);

  SELECT status, tags INTO v_status, v_tags FROM public.showcase_posts WHERE id = v_post;
  IF v_status <> 'pending' THEN RAISE EXCEPTION 'a new post should be pending, got %', v_status; END IF;
  IF v_tags <> ARRAY['react', 'maps'] THEN RAISE EXCEPTION 'tags were not cleaned: %', v_tags; END IF;
  IF (SELECT title FROM public.showcase_posts WHERE id = v_post) <> 'Campus Navigator' THEN
    RAISE EXCEPTION 'the title was not trimmed';
  END IF;
  IF (SELECT author_name || '/' || author_program FROM public.showcase_posts WHERE id = v_post) <> 'Ana Student/BSCS' THEN
    RAISE EXCEPTION 'the author was not copied from the profile';
  END IF;
  SELECT count(*) INTO v_count FROM public.showcase_media WHERE post_id = v_post;
  IF v_count <> 4 THEN RAISE EXCEPTION 'expected 4 attached photos, got %', v_count; END IF;
  IF (SELECT alt_text FROM public.showcase_media WHERE post_id = v_post AND position = 1) <> 'Floor map' THEN
    RAISE EXCEPTION 'alt text was not stored in order';
  END IF;

  -- Student A cannot discard a photo that is on a post.
  IF EXISTS (SELECT 1 FROM public.discard_showcase_media(current_setting('showcase.a_photo_1')::uuid)) THEN
    RAISE EXCEPTION 'an attached photo was discarded';
  END IF;

  -- Student B sees neither A's pending post nor its photos, and cannot use A's photos.
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000004')::text, true);
  IF EXISTS (SELECT 1 FROM public.showcase_posts WHERE id = v_post) THEN
    RAISE EXCEPTION 'another student can read a pending post';
  END IF;
  IF EXISTS (SELECT 1 FROM public.showcase_media WHERE post_id = v_post) THEN
    RAISE EXCEPTION 'another student can read the photos of a pending post';
  END IF;
  BEGIN
    PERFORM public.submit_showcase_post('Stolen', 'Using photos that are not mine.', 'other', '{}', NULL, '[]'::jsonb,
      ARRAY[current_setting('showcase.a_photo_1')::uuid], '{}');
    RAISE EXCEPTION 'a student attached someone else''s photo';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%SHOWCASE_MEDIA_INVALID%' THEN RAISE; END IF;
  END;
  IF public.delete_own_showcase_post(v_post) THEN RAISE EXCEPTION 'a student deleted someone else''s post'; END IF;
  BEGIN
    PERFORM public.update_own_showcase_post(v_post, 'Hijack', 'Editing a post that is not mine.', 'other');
    RAISE EXCEPTION 'a student edited someone else''s post';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%SHOWCASE_POST_NOT_FOUND%' THEN RAISE; END IF;
  END;
END;
$submit$;

RESET ROLE;

-- Signed-out visitors see nothing yet.
SET LOCAL ROLE anon;
SET LOCAL request.jwt.claims = '{"role":"anon"}';
DO $anon_before$
BEGIN
  IF EXISTS (SELECT 1 FROM public.showcase_posts) THEN RAISE EXCEPTION 'anon can read a pending post'; END IF;
  IF EXISTS (SELECT 1 FROM public.showcase_media) THEN RAISE EXCEPTION 'anon can read unapproved photos'; END IF;
  IF EXISTS (SELECT 1 FROM public.get_showcase_feed()) THEN RAISE EXCEPTION 'the feed shows a pending post'; END IF;
  BEGIN
    PERFORM public.submit_showcase_post('Anon', 'Anonymous visitors cannot post.', 'other');
    RAISE EXCEPTION 'anon called submit_showcase_post';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$anon_before$;
RESET ROLE;

-- -------------------------------------------------------------------------------------------
-- Review: only the DevCom Head and officers; reject needs a reason; editing re-queues
-- -------------------------------------------------------------------------------------------
DO $review$
DECLARE
  v_post uuid := current_setting('showcase.a_post')::uuid;
  v_row public.showcase_posts%ROWTYPE;
  v_actor uuid;
BEGIN
  SET LOCAL ROLE authenticated;

  -- A student and the Content Committee cannot review.
  FOREACH v_actor IN ARRAY ARRAY['42000000-0000-0000-0000-000000000003', '42000000-0000-0000-0000-000000000006']::uuid[] LOOP
    PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', v_actor)::text, true);
    BEGIN
      PERFORM public.review_showcase_post(v_post, 'approved');
      RAISE EXCEPTION 'a non-reviewer approved a post';
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM NOT LIKE '%UNAUTHORIZED%' THEN RAISE; END IF;
    END;
  END LOOP;

  -- The officer sees the pending post, and a rejection needs a reason.
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000002')::text, true);
  IF NOT EXISTS (SELECT 1 FROM public.showcase_posts WHERE id = v_post AND status = 'pending') THEN
    RAISE EXCEPTION 'an officer cannot see the review queue';
  END IF;
  BEGIN
    PERFORM public.review_showcase_post(v_post, 'rejected', '   ');
    RAISE EXCEPTION 'a rejection without a reason was accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%SHOWCASE_REASON_REQUIRED%' THEN RAISE; END IF;
  END;
  v_row := public.review_showcase_post(v_post, 'rejected', 'Please add a photo caption.');
  IF v_row.status <> 'rejected' OR v_row.reviewed_by <> '42000000-0000-0000-0000-000000000002' THEN
    RAISE EXCEPTION 'the rejection was not recorded';
  END IF;

  -- The author edits the rejected post: it goes back to pending and the reason is cleared.
  -- Dropping two photos detaches them.
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000003')::text, true);
  PERFORM public.update_own_showcase_post(v_post, 'Campus Navigator', 'An indoor map of the campus, now with captions.', 'pbl',
    ARRAY['react'], NULL, '[]'::jsonb,
    ARRAY[current_setting('showcase.a_photo_2')::uuid, current_setting('showcase.a_photo_1')::uuid],
    ARRAY['Floor map', 'Home screen']);
  SELECT * INTO v_row FROM public.showcase_posts WHERE id = v_post;
  IF v_row.status <> 'pending' OR v_row.rejection_reason IS NOT NULL OR v_row.reviewed_by IS NOT NULL THEN
    RAISE EXCEPTION 'an edited post did not return to the queue';
  END IF;
  IF (SELECT position FROM public.showcase_media WHERE id = current_setting('showcase.a_photo_2')::uuid) <> 0 THEN
    RAISE EXCEPTION 'photos were not reordered';
  END IF;
  IF (SELECT count(*) FROM public.showcase_media WHERE post_id = v_post) <> 2
     OR (SELECT post_id FROM public.showcase_media WHERE id = current_setting('showcase.a_photo_4')::uuid) IS NOT NULL THEN
    RAISE EXCEPTION 'removed photos were not detached';
  END IF;

  -- The DevCom Head approves it.
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000001')::text, true);
  v_row := public.review_showcase_post(v_post, 'approved');
  IF v_row.status <> 'approved' OR v_row.published_at IS NULL THEN RAISE EXCEPTION 'the approval was not recorded'; END IF;

  -- Approved posts are locked for their author.
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000003')::text, true);
  BEGIN
    PERFORM public.update_own_showcase_post(v_post, 'Changed', 'Changing an approved post.', 'pbl');
    RAISE EXCEPTION 'an approved post was edited by its author';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%SHOWCASE_POST_LOCKED%' THEN RAISE; END IF;
  END;

  -- The two detached photos can now be discarded by their owner, and only by their owner.
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000004')::text, true);
  IF EXISTS (SELECT 1 FROM public.discard_showcase_media(current_setting('showcase.a_photo_3')::uuid)) THEN
    RAISE EXCEPTION 'a student discarded someone else''s photo';
  END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000003')::text, true);
  IF NOT EXISTS (SELECT 1 FROM public.discard_showcase_media(current_setting('showcase.a_photo_3')::uuid)) THEN
    RAISE EXCEPTION 'an owner could not discard a detached photo';
  END IF;
END;
$review$;

RESET ROLE;

-- Signed-out visitors now see the approved post, with its two photos, as an excerpt.
SET LOCAL ROLE anon;
SET LOCAL request.jwt.claims = '{"role":"anon"}';
DO $anon_after$
DECLARE
  v_feed record;
BEGIN
  SELECT * INTO v_feed FROM public.get_showcase_feed() LIMIT 1;
  IF v_feed.id IS DISTINCT FROM current_setting('showcase.a_post')::uuid THEN
    RAISE EXCEPTION 'the approved post is not in the feed';
  END IF;
  IF v_feed.photo_count <> 2 OR jsonb_array_length(v_feed.photos) <> 2 THEN
    RAISE EXCEPTION 'the feed should show two photos, got %', v_feed.photo_count;
  END IF;
  IF v_feed.photos -> 0 ->> 'alt' <> 'Floor map' OR (v_feed.photos -> 0) ? 'object_key' THEN
    RAISE EXCEPTION 'the feed photos are wrong or include the full-size key';
  END IF;
  IF char_length(v_feed.excerpt) > 280 THEN RAISE EXCEPTION 'the feed excerpt is too long'; END IF;
  IF (SELECT count(*) FROM public.showcase_media) <> 2 THEN
    RAISE EXCEPTION 'anon should read exactly the approved post''s photos';
  END IF;
END;
$anon_after$;
RESET ROLE;

-- -------------------------------------------------------------------------------------------
-- Limits: three pending posts at once; twenty uploads a day
-- -------------------------------------------------------------------------------------------
DO $limits$
DECLARE
  v_folder text;
BEGIN
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000004')::text, true);

  FOR i IN 1..3 LOOP
    PERFORM public.submit_showcase_post('Post number ' || i, 'A text-only project post.', 'other');
  END LOOP;
  BEGIN
    PERFORM public.submit_showcase_post('Post number 4', 'One pending post too many.', 'other');
    RAISE EXCEPTION 'a fourth pending post was accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%SHOWCASE_PENDING_LIMIT%' THEN RAISE; END IF;
  END;

  FOR i IN 1..20 LOOP
    -- Both the legacy call and the reservation-based endpoint share one quota.
    v_folder := CASE WHEN i % 2 = 0 THEN public.reserve_showcase_upload() ELSE gen_random_uuid() END::text;
    PERFORM public.register_showcase_media('posts/' || v_folder || '/main.webp', 'posts/' || v_folder || '/thumb.webp', 800, 600, 90000, 20000);
  END LOOP;
  BEGIN
    PERFORM public.reserve_showcase_upload();
    RAISE EXCEPTION 'over-quota processing was reserved';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%RATE_LIMITED%' THEN RAISE; END IF;
  END;
  BEGIN
    v_folder := gen_random_uuid()::text;
    PERFORM public.register_showcase_media('posts/' || v_folder || '/main.webp', 'posts/' || v_folder || '/thumb.webp', 800, 600, 90000, 20000);
    RAISE EXCEPTION 'a 21st upload in a day was accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%RATE_LIMITED%' THEN RAISE; END IF;
  END;
END;
$limits$;

RESET ROLE;

-- -------------------------------------------------------------------------------------------
-- Feed paging and deletion
-- -------------------------------------------------------------------------------------------
DO $paging$
DECLARE
  v_first record;
  v_second record;
  v_b_post uuid;
BEGIN
  SET LOCAL ROLE authenticated;
  -- The officer approves one of B's posts, so the feed holds two.
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000002')::text, true);
  SELECT id INTO v_b_post FROM public.showcase_posts
  WHERE profile_id = '42000000-0000-0000-0000-000000000004' ORDER BY created_at LIMIT 1;
  PERFORM public.review_showcase_post(v_b_post, 'approved');

  SELECT * INTO v_first FROM public.get_showcase_feed(NULL, NULL, NULL, 1);
  SELECT * INTO v_second FROM public.get_showcase_feed(v_first.published_at, v_first.id, NULL, 1);
  IF v_second.id IS NULL OR v_second.id = v_first.id THEN RAISE EXCEPTION 'feed paging did not move to the next post'; END IF;
  IF EXISTS (SELECT 1 FROM public.get_showcase_feed(v_second.published_at, v_second.id, NULL, 1)) THEN
    RAISE EXCEPTION 'feed paging returned a post past the end';
  END IF;
  IF (SELECT count(*) FROM public.get_showcase_feed(NULL, NULL, 'pbl', 12)) <> 1 THEN
    RAISE EXCEPTION 'the type filter did not narrow the feed';
  END IF;
  IF (SELECT count(*) FROM public.get_showcase_feed(NULL, NULL, NULL, 500)) > 12 THEN
    RAISE EXCEPTION 'the feed page size is not capped';
  END IF;

  -- An officer may delete any post; its photos are detached for the clean-up.
  IF NOT public.delete_own_showcase_post(current_setting('showcase.a_post')::uuid) THEN
    RAISE EXCEPTION 'an officer could not delete a post';
  END IF;

  -- The clean-up functions are not available to signed-in users.
  BEGIN
    PERFORM public.showcase_sweep_candidates(10);
    RAISE EXCEPTION 'a signed-in user called the clean-up';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.showcase_forget_media(ARRAY[gen_random_uuid()]);
    RAISE EXCEPTION 'a signed-in user called showcase_forget_media';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$paging$;

RESET ROLE;

-- -------------------------------------------------------------------------------------------
-- The author's profile on posts, author and tag filters, author details for reviewers
-- -------------------------------------------------------------------------------------------
DO $author$
DECLARE
  v_c_post uuid;
  v_d_post uuid;
  v_c_draft uuid;
  v_row record;
  v_count integer;
BEGIN
  SET LOCAL ROLE authenticated;

  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000008')::text, true);
  v_c_post := public.submit_showcase_post('Campus air monitor', 'Sensors in every lab report the air quality live.', 'pbl', ARRAY['IoT', 'sensors']);
  v_c_draft := public.submit_showcase_post('Second idea', 'A draft that will be edited before review.', 'other');

  SELECT author_avatar_url, author_year_level, author_program INTO v_row FROM public.showcase_posts WHERE id = v_c_post;
  IF v_row.author_avatar_url IS DISTINCT FROM 'https://lh3.googleusercontent.com/a/cara-photo=s96-c'
     OR v_row.author_year_level IS DISTINCT FROM 3::smallint OR v_row.author_program IS DISTINCT FROM 'BSIT' THEN
    RAISE EXCEPTION 'the author profile was not copied onto the post: %', v_row;
  END IF;

  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000009')::text, true);
  v_d_post := public.submit_showcase_post('Long write-up', repeat('A long description of the project. ', 12), 'thesis');
  IF (SELECT author_avatar_url FROM public.showcase_posts WHERE id = v_d_post) IS NOT NULL THEN
    RAISE EXCEPTION 'a non-Google avatar was copied onto a post';
  END IF;


  -- Students may not read author details; the officer may.
  BEGIN
    PERFORM * FROM public.get_showcase_author_details(v_c_post);
    RAISE EXCEPTION 'a student read author details';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%UNAUTHORIZED%' THEN RAISE; END IF;
  END;

  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000002')::text, true);
  SELECT * INTO v_row FROM public.get_showcase_author_details(v_c_post);
  IF v_row.email IS DISTINCT FROM 'showcase-student-c-test@umak.edu.ph' OR v_row.year_level IS DISTINCT FROM 3
     OR v_row.pending_posts <> 2 OR v_row.published_posts <> 0 THEN
    RAISE EXCEPTION 'the officer got the wrong author details: %', v_row;
  END IF;
  PERFORM public.review_showcase_post(v_c_post, 'approved', NULL);
  PERFORM public.review_showcase_post(v_d_post, 'approved', NULL);
  IF (SELECT published_posts FROM public.get_showcase_author_details(v_c_post)) <> 1 THEN
    RAISE EXCEPTION 'the published count did not follow the review';
  END IF;

  -- An edit refreshes the copy of the profile.
  RESET ROLE;
  UPDATE public.profiles SET year_level = 4, avatar_url = 'javascript:alert(1)' WHERE id = '42000000-0000-0000-0000-000000000008';
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000008')::text, true);
  PERFORM public.update_own_showcase_post(v_c_draft, 'Second idea, edited', 'A draft that was edited before review.', 'other');
  SELECT author_avatar_url, author_year_level INTO v_row FROM public.showcase_posts WHERE id = v_c_draft;
  IF v_row.author_avatar_url IS NOT NULL OR v_row.author_year_level IS DISTINCT FROM 4::smallint THEN
    RAISE EXCEPTION 'an edit did not refresh the author profile: %', v_row;
  END IF;

  -- Signed-out visitors: author and tag filters, has_more, and no author details.
  RESET ROLE;
  SET LOCAL ROLE anon;
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  SELECT count(*) INTO v_count FROM public.get_showcase_feed(p_author => '42000000-0000-0000-0000-000000000008');
  IF v_count <> 1 THEN RAISE EXCEPTION 'the author filter returned % posts', v_count; END IF;
  SELECT * INTO v_row FROM public.get_showcase_feed(p_author => '42000000-0000-0000-0000-000000000008');
  IF v_row.author_id <> '42000000-0000-0000-0000-000000000008' OR v_row.author_avatar_url IS NULL
     OR v_row.author_year_level <> 3 OR v_row.has_more THEN
    RAISE EXCEPTION 'the feed returned the wrong author fields: %', v_row;
  END IF;
  SELECT count(*) INTO v_count FROM public.get_showcase_feed(p_tag => ' #IoT ');
  IF v_count <> 1 THEN RAISE EXCEPTION 'the tag filter returned % posts', v_count; END IF;
  IF NOT (SELECT has_more FROM public.get_showcase_feed(p_author => '42000000-0000-0000-0000-000000000009')) THEN
    RAISE EXCEPTION 'a long post did not report that there is more to read';
  END IF;
  BEGIN
    PERFORM * FROM public.get_showcase_author_details(v_c_post);
    RAISE EXCEPTION 'a signed-out visitor read author details';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$author$;

RESET ROLE;

-- -------------------------------------------------------------------------------------------
-- Likes
-- -------------------------------------------------------------------------------------------
DO $likes_visitor_policy$
BEGIN
  -- Visitors' SELECT on showcase_likes is backed by an explicit policy that matches nothing.
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'showcase_likes'
      AND policyname = 'showcase_likes_no_visitor_read'
      AND roles = ARRAY['anon']::name[] AND cmd = 'SELECT' AND qual = 'false'
  ) THEN
    RAISE EXCEPTION 'showcase_likes needs its explicit no-rows policy for visitors';
  END IF;
END;
$likes_visitor_policy$;

DO $likes$
DECLARE
  v_post uuid;
  v_draft uuid;
  v_other uuid;
  v_updated timestamptz;
  v_row record;
  v_count integer;
BEGIN
  SELECT id, updated_at INTO v_post, v_updated FROM public.showcase_posts WHERE title = 'Campus air monitor';
  SELECT id INTO v_draft FROM public.showcase_posts WHERE title = 'Second idea, edited';
  SELECT id INTO v_other FROM public.showcase_posts WHERE title = 'Long write-up';
  IF v_post IS NULL OR v_draft IS NULL OR v_other IS NULL THEN RAISE EXCEPTION 'the like test posts are missing'; END IF;

  SET LOCAL ROLE authenticated;

  -- Pending and banned profiles may not like.
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000005')::text, true);
  BEGIN
    PERFORM * FROM public.toggle_showcase_like(v_post, true);
    RAISE EXCEPTION 'a pending profile liked a post';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%APPROVED_PROFILE_REQUIRED%' THEN RAISE; END IF;
  END;
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000007')::text, true);
  BEGIN
    PERFORM * FROM public.toggle_showcase_like(v_post, true);
    RAISE EXCEPTION 'a banned profile liked a post';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%ACCOUNT_BANNED%' THEN RAISE; END IF;
  END;

  -- One like per account: a second like does not count again.
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000003')::text, true);
  SELECT * INTO v_row FROM public.toggle_showcase_like(v_post, true);
  IF NOT v_row.liked OR v_row.like_count <> 1 THEN RAISE EXCEPTION 'the first like returned %', v_row; END IF;
  SELECT * INTO v_row FROM public.toggle_showcase_like(v_post, true);
  IF v_row.like_count <> 1 THEN RAISE EXCEPTION 'a second like counted again: %', v_row; END IF;
  SELECT like_count, liked_by_me INTO v_row FROM public.get_showcase_feed(p_author => '42000000-0000-0000-0000-000000000008');
  IF v_row.like_count <> 1 OR NOT v_row.liked_by_me THEN RAISE EXCEPTION 'the feed did not show the like: %', v_row; END IF;

  -- No direct writes; pending posts cannot be liked.
  BEGIN
    INSERT INTO public.showcase_likes (post_id, profile_id) VALUES (v_other, '42000000-0000-0000-0000-000000000003');
    RAISE EXCEPTION 'a direct insert into showcase_likes worked';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM * FROM public.toggle_showcase_like(v_draft, true);
    RAISE EXCEPTION 'a pending post was liked';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%SHOWCASE_POST_NOT_FOUND%' THEN RAISE; END IF;
  END;

  -- A second account; a third sees the count but not as their own like, and sees no like rows.
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000008')::text, true);
  IF (SELECT like_count FROM public.toggle_showcase_like(v_post, true)) <> 2 THEN
    RAISE EXCEPTION 'the second account''s like was not counted';
  END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000009')::text, true);
  SELECT like_count, liked_by_me INTO v_row FROM public.get_showcase_feed(p_author => '42000000-0000-0000-0000-000000000008');
  IF v_row.like_count <> 2 OR v_row.liked_by_me THEN RAISE EXCEPTION 'another account saw the wrong like state: %', v_row; END IF;
  SELECT count(*) INTO v_count FROM public.showcase_likes;
  IF v_count <> 0 THEN RAISE EXCEPTION 'an account could read other people''s likes (% rows)', v_count; END IF;

  -- Unliking lowers the count once.
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000003')::text, true);
  SELECT count(*) INTO v_count FROM public.showcase_likes;
  IF v_count <> 1 THEN RAISE EXCEPTION 'an account did not see exactly its own like (% rows)', v_count; END IF;
  SELECT * INTO v_row FROM public.toggle_showcase_like(v_post, false);
  IF v_row.liked OR v_row.like_count <> 1 THEN RAISE EXCEPTION 'unliking returned %', v_row; END IF;
  IF (SELECT like_count FROM public.toggle_showcase_like(v_post, false)) <> 1 THEN
    RAISE EXCEPTION 'a second unlike lowered the count again';
  END IF;

  -- Hidden posts cannot be liked.
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000002')::text, true);
  PERFORM public.review_showcase_post(v_other, 'hidden', NULL);
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000003')::text, true);
  BEGIN
    PERFORM * FROM public.toggle_showcase_like(v_other, true);
    RAISE EXCEPTION 'a hidden post was liked';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%SHOWCASE_POST_NOT_FOUND%' THEN RAISE; END IF;
  END;
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000002')::text, true);
  PERFORM public.review_showcase_post(v_other, 'approved', NULL);

  -- Signed-out visitors see the count, never a like of their own, and cannot like.
  RESET ROLE;
  SET LOCAL ROLE anon;
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  SELECT like_count, liked_by_me INTO v_row FROM public.get_showcase_feed(p_author => '42000000-0000-0000-0000-000000000008');
  IF v_row.like_count <> 1 OR v_row.liked_by_me THEN RAISE EXCEPTION 'a signed-out visitor saw the wrong like state: %', v_row; END IF;
  IF (SELECT count(*) FROM public.showcase_likes) <> 0 THEN RAISE EXCEPTION 'a signed-out visitor read likes'; END IF;
  BEGIN
    PERFORM * FROM public.toggle_showcase_like(v_post, true);
    RAISE EXCEPTION 'a signed-out visitor liked a post';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Deleting an account that liked a post lowers that post's count (the like row goes by cascade).
  RESET ROLE;
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000009')::text, true);
  IF (SELECT like_count FROM public.toggle_showcase_like(v_post, true)) <> 2 THEN
    RAISE EXCEPTION 'the like before the account deletion was not counted';
  END IF;
  RESET ROLE;
  DELETE FROM auth.users WHERE id = '42000000-0000-0000-0000-000000000009';
  SELECT like_count INTO v_count FROM public.showcase_posts WHERE id = v_post;
  IF v_count <> 1 THEN RAISE EXCEPTION 'deleting a liker''s account left the count at %', v_count; END IF;

  -- Likes are not edits; a deleted post takes its likes with it.
  RESET ROLE;
  IF (SELECT updated_at FROM public.showcase_posts WHERE id = v_post) IS DISTINCT FROM v_updated THEN
    RAISE EXCEPTION 'a like changed the post''s updated_at';
  END IF;
  DELETE FROM public.showcase_posts WHERE id = v_post;
  IF EXISTS (SELECT 1 FROM public.showcase_likes WHERE post_id = v_post) THEN
    RAISE EXCEPTION 'a deleted post kept its likes';
  END IF;
END;
$likes$;

RESET ROLE;

-- -------------------------------------------------------------------------------------------
-- Like notifications: only the post's author learns who liked it
-- -------------------------------------------------------------------------------------------
DO $notifications$
DECLARE
  v_post uuid;
  v_count integer;
  v_names text;
  v_unread text;
BEGIN
  SET LOCAL ROLE authenticated;
  -- Cara (…08) posts; the officer approves it.
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000008')::text, true);
  v_post := public.submit_showcase_post('Notified project', 'A project to check like notifications.', 'pbl');
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000002')::text, true);
  PERFORM public.review_showcase_post(v_post, 'approved', NULL);

  -- Ana and Ben like it; Cara likes her own post, which is never reported.
  FOREACH v_names IN ARRAY ARRAY['42000000-0000-0000-0000-000000000003', '42000000-0000-0000-0000-000000000004', '42000000-0000-0000-0000-000000000008'] LOOP
    PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', v_names)::text, true);
    PERFORM * FROM public.toggle_showcase_like(v_post, true);
  END LOOP;

  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000008')::text, true);
  IF public.get_showcase_notification_count() <> 2 THEN
    RAISE EXCEPTION 'the author''s badge count is %, expected 2', public.get_showcase_notification_count();
  END IF;
  SELECT string_agg(actor_name, ',' ORDER BY actor_name), string_agg(unread::text, ',')
  INTO v_names, v_unread
  FROM public.get_showcase_notifications(30) WHERE post_id = v_post;
  IF v_names IS DISTINCT FROM 'Ana Student,Ben Student' OR v_unread IS DISTINCT FROM 'true,true' THEN
    RAISE EXCEPTION 'the author saw the wrong notifications: % / %', v_names, v_unread;
  END IF;
  -- Ben's profile photo points outside Google (set below) and must come back empty.
  RESET ROLE;
  UPDATE public.profiles SET avatar_url = 'https://tracker.example/pixel.gif' WHERE id = '42000000-0000-0000-0000-000000000004';
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000008')::text, true);
  IF EXISTS (
    SELECT 1 FROM public.get_showcase_notifications(30)
    WHERE post_id = v_post AND (post_title <> 'Notified project' OR actor_avatar_url IS NOT NULL)
  ) THEN
    RAISE EXCEPTION 'a notification carried the wrong title or a non-Google photo address';
  END IF;

  -- The likers see nothing about Cara's post; nor can anyone read the seen-times table.
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000003')::text, true);
  IF EXISTS (SELECT 1 FROM public.get_showcase_notifications(30) WHERE post_id = v_post) THEN
    RAISE EXCEPTION 'a liker saw notifications for someone else''s post';
  END IF;
  BEGIN
    PERFORM 1 FROM public.showcase_notification_reads;
    RAISE EXCEPTION 'showcase_notification_reads was readable';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- Opening the bell clears the badge. (now() is fixed inside this test's transaction, so the
  -- earlier likes are moved an hour back and the seen time a minute back.)
  RESET ROLE;
  UPDATE public.showcase_likes SET created_at = now() - interval '1 hour' WHERE post_id = v_post;
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000008')::text, true);
  PERFORM public.mark_showcase_notifications_seen();
  PERFORM public.mark_showcase_notifications_seen();
  RESET ROLE;
  UPDATE public.showcase_notification_reads SET seen_at = now() - interval '1 minute'
  WHERE profile_id = '42000000-0000-0000-0000-000000000008';
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000008')::text, true);
  IF public.get_showcase_notification_count() <> 0
     OR EXISTS (SELECT 1 FROM public.get_showcase_notifications(30) WHERE unread) THEN
    RAISE EXCEPTION 'opening the notifications did not clear them';
  END IF;

  -- An unlike removes its notification; liking again makes it new.
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000003')::text, true);
  PERFORM * FROM public.toggle_showcase_like(v_post, false);
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000008')::text, true);
  SELECT count(*) INTO v_count FROM public.get_showcase_notifications(30) WHERE post_id = v_post;
  IF v_count <> 1 THEN RAISE EXCEPTION 'after an unlike the author still had % notifications', v_count; END IF;
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000003')::text, true);
  PERFORM * FROM public.toggle_showcase_like(v_post, true);
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000008')::text, true);
  SELECT string_agg(actor_name, ',') INTO v_names FROM public.get_showcase_notifications(30) WHERE unread;
  IF public.get_showcase_notification_count() <> 1 OR v_names IS DISTINCT FROM 'Ana Student' THEN
    RAISE EXCEPTION 'a new like after opening was not reported as new: %', v_names;
  END IF;

  -- A hidden post reports nothing.
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000002')::text, true);
  PERFORM public.review_showcase_post(v_post, 'hidden', NULL);
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '42000000-0000-0000-0000-000000000008')::text, true);
  IF public.get_showcase_notification_count() <> 0 OR EXISTS (SELECT 1 FROM public.get_showcase_notifications(30)) THEN
    RAISE EXCEPTION 'a hidden post still reported likes';
  END IF;

  -- Signed-out visitors cannot call any of it.
  RESET ROLE;
  SET LOCAL ROLE anon;
  PERFORM set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  BEGIN
    PERFORM public.get_showcase_notification_count();
    RAISE EXCEPTION 'a signed-out visitor read a notification count';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM * FROM public.get_showcase_notifications(30);
    RAISE EXCEPTION 'a signed-out visitor read notifications';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.mark_showcase_notifications_seen();
    RAISE EXCEPTION 'a signed-out visitor marked notifications seen';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;
  DELETE FROM public.showcase_posts WHERE id = v_post;
END;
$notifications$;

RESET ROLE;

-- -------------------------------------------------------------------------------------------
-- Daily clean-up (service role)
-- -------------------------------------------------------------------------------------------
-- Age everything so the 24-hour and 30-day windows have passed.
UPDATE public.showcase_media SET created_at = now() - interval '2 days';
UPDATE public.showcase_posts SET status = 'rejected', rejection_reason = 'Old', reviewed_at = now() - interval '31 days'
WHERE id = (SELECT id FROM public.showcase_posts WHERE profile_id = '42000000-0000-0000-0000-000000000004' AND status = 'pending' ORDER BY created_at LIMIT 1);

SET LOCAL ROLE service_role;
DO $sweep$
DECLARE
  v_ids uuid[];
  v_unattached integer;
  v_forgotten integer;
BEGIN
  SELECT count(*) INTO v_unattached FROM public.showcase_media WHERE post_id IS NULL;
  SELECT array_agg(id) INTO v_ids FROM public.showcase_sweep_candidates(1000);
  IF (SELECT count(*) FROM public.showcase_posts WHERE status = 'rejected') <> 0 THEN
    RAISE EXCEPTION 'an old rejected post was not removed';
  END IF;
  -- A's two photos from the deleted post, A's fourth photo and B's twenty uploads.
  IF cardinality(v_ids) <> v_unattached OR v_unattached <> 23 THEN
    RAISE EXCEPTION 'expected 23 unattached photos for the clean-up, got % of %', cardinality(v_ids), v_unattached;
  END IF;
  IF EXISTS (SELECT 1 FROM public.showcase_media WHERE id = ANY(v_ids) AND cleanup_started_at IS NULL) THEN
    RAISE EXCEPTION 'sweeper exposed unclaimed objects';
  END IF;
  IF EXISTS (SELECT 1 FROM public.showcase_sweep_candidates(1000)) THEN
    RAISE EXCEPTION 'overlapping sweeper acquired an active cleanup claim';
  END IF;
  BEGIN
    UPDATE public.showcase_media SET post_id = (SELECT id FROM public.showcase_posts LIMIT 1), position = 0
    WHERE id = v_ids[1];
    RAISE EXCEPTION 'claimed photo could be attached';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  v_forgotten := public.showcase_forget_media(v_ids);
  IF v_forgotten <> 23 OR EXISTS (SELECT 1 FROM public.showcase_media WHERE post_id IS NULL) THEN
    RAISE EXCEPTION 'the clean-up did not forget the removed photos';
  END IF;
END;
$sweep$;
RESET ROLE;

ROLLBACK;
