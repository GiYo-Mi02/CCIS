-- Admin redesign, stage 4: announcements can be scheduled, taken down and posted without an email,
-- and a new question on the FAQ never takes a place that is already used.
--
-- Rollback (data: the schedule and take-down dates are lost, and scheduled posts become public):
--   SELECT cron.unschedule('ccis-scheduled-announcements');
--   DROP TRIGGER place_faq_last ON public.faqs;
--   DROP TRIGGER set_announcement_date ON public.announcements;
--   DROP FUNCTION internal.place_faq_last(), internal.set_announcement_date(), internal.queue_due_announcement_emails();
--   ALTER POLICY announcements_anon_read ON public.announcements USING (status = 'published');
--   ALTER POLICY announcements_authenticated_read ON public.announcements USING (
--     status = 'published' OR (SELECT public.get_user_role()) IN ('devcom_head', 'comm_content'));
--   Re-run queue_announcement_emails_fn() from 20260824121000_email_outbox_and_delivery.sql.
--   ALTER TABLE public.announcements DROP COLUMN expires_at, DROP COLUMN email_subscribers;

-- ---------------------------------------------------------------------------------------------------
-- 1. Announcements: when they appear, when they go away, and whether they are emailed
-- ---------------------------------------------------------------------------------------------------
-- The site reads published posts through these policies, so a post without a date must not vanish.
UPDATE public.announcements SET published_at = created_at WHERE status = 'published' AND published_at IS NULL;

ALTER TABLE public.announcements
  ADD COLUMN expires_at timestamptz,
  ADD COLUMN email_subscribers boolean NOT NULL DEFAULT true,
  ADD CONSTRAINT announcements_ends_after_it_starts CHECK (expires_at > published_at);
COMMENT ON COLUMN public.announcements.published_at IS 'When students start to see a published post. In the future: it is scheduled.';
COMMENT ON COLUMN public.announcements.expires_at IS 'When students stop seeing it. NULL: it stays.';
COMMENT ON COLUMN public.announcements.email_subscribers IS 'Whether subscribers are emailed when it first appears.';

-- "Publish now" uses the server's clock: a computer running a minute fast would schedule the post.
CREATE FUNCTION internal.set_announcement_date() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF NEW.status = 'published' AND NEW.published_at IS NULL THEN NEW.published_at := now(); END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER set_announcement_date BEFORE INSERT OR UPDATE ON public.announcements
FOR EACH ROW EXECUTE FUNCTION internal.set_announcement_date();

ALTER POLICY announcements_anon_read ON public.announcements
USING (status = 'published' AND published_at <= now() AND (expires_at IS NULL OR expires_at > now()));
ALTER POLICY announcements_authenticated_read ON public.announcements
USING (
  (status = 'published' AND published_at <= now() AND (expires_at IS NULL OR expires_at > now()))
  OR (SELECT public.get_user_role()) IN ('devcom_head', 'comm_content')
);

-- A scheduled post is emailed by the job below, once students can see it.
CREATE OR REPLACE FUNCTION public.queue_announcement_emails_fn() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NEW.status = 'published' AND NEW.email_subscribers AND NEW.published_at <= now()
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'published') THEN
    INSERT INTO internal.email_outbox (event_type, source_id)
    VALUES ('announcement_published', NEW.id)
    ON CONFLICT (event_type, source_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

-- The outbox keeps one row per announcement for good, so nothing is ever emailed twice. The one-day
-- window keeps an old post from being emailed because someone touched it.
CREATE FUNCTION internal.queue_due_announcement_emails() RETURNS integer
  LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  v_queued integer;
BEGIN
  INSERT INTO internal.email_outbox (event_type, source_id)
  SELECT 'announcement_published', post.id
  FROM public.announcements AS post
  WHERE post.status = 'published' AND post.email_subscribers
    AND post.published_at <= now() AND post.published_at > now() - interval '1 day'
    AND (post.expires_at IS NULL OR post.expires_at > now())
  ON CONFLICT (event_type, source_id) DO NOTHING;
  GET DIAGNOSTICS v_queued = ROW_COUNT;
  RETURN v_queued;
END;
$$;

DO $$
BEGIN
  IF to_regprocedure('cron.schedule(text,text,text)') IS NOT NULL THEN
    PERFORM cron.schedule('ccis-scheduled-announcements', '*/5 * * * *', 'SELECT internal.queue_due_announcement_emails()');
  END IF;
END;
$$;

-- ---------------------------------------------------------------------------------------------------
-- 2. FAQ: the database picks the place of a new question
-- Counting rows in the browser picked a taken place after any deletion.
-- ---------------------------------------------------------------------------------------------------
CREATE FUNCTION internal.place_faq_last() RETURNS trigger
  LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  -- The same lock swap_faq_order() takes.
  PERFORM pg_advisory_xact_lock(hashtext('faqs:display_order'));
  IF NEW.display_order > 0
     AND NOT EXISTS (SELECT 1 FROM public.faqs AS faq WHERE faq.display_order = NEW.display_order) THEN
    RETURN NEW;
  END IF;
  SELECT COALESCE(max(faq.display_order), 0) + 1 INTO NEW.display_order FROM public.faqs AS faq;
  RETURN NEW;
END;
$$;

CREATE TRIGGER place_faq_last BEFORE INSERT ON public.faqs
FOR EACH ROW EXECUTE FUNCTION internal.place_faq_last();

REVOKE ALL ON FUNCTION internal.set_announcement_date(), internal.queue_due_announcement_emails(),
  internal.place_faq_last() FROM PUBLIC, anon, authenticated;
