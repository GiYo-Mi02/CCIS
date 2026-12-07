-- Restore schema objects that exist in the original production project but were
-- never captured in the migration files (they came from the older numbered SQL
-- scripts under supabase/legacy). A project built only from migrations lacked them.
--
-- Found by comparing the production catalog against a project built from migrations
-- on 2026-12-05. Definitions mirror production, with one deliberate change: the
-- legacy check_profile_metadata() hard-coded two personal email addresses that were
-- auto-promoted to devcom_head. Admin access is already governed by the private
-- allowlist (internal.admin_bypass_emails / internal.is_allowed_identity), so the
-- restored function uses that allowlist instead of source-code addresses.
--
-- Forward-only and idempotent. Rollback notes are at the end of the file.

-- 1. Realtime: live chat needs these two tables in the publication.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    CREATE PUBLICATION supabase_realtime;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'conversations'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.conversations;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
  END IF;
END;
$$;

-- 2. Integrity: one profile per email, one ban per IP address.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_email_key'
                 AND conrelid = 'public.profiles'::regclass) THEN
    ALTER TABLE public.profiles ADD CONSTRAINT profiles_email_key UNIQUE (email);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ip_bans_ip_address_key'
                 AND conrelid = 'public.ip_bans'::regclass) THEN
    ALTER TABLE public.ip_bans ADD CONSTRAINT ip_bans_ip_address_key UNIQUE (ip_address);
  END IF;
END;
$$;

-- 3. Chat bookkeeping triggers (identical to production).
CREATE OR REPLACE FUNCTION public.populate_message_student_id()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  SELECT profile_id INTO NEW.student_id
  FROM public.conversations
  WHERE id = NEW.conversation_id;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_conversation_last_message_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  UPDATE public.conversations
  SET last_message_at = NEW.created_at
  WHERE id = NEW.conversation_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_populate_message_student_id ON public.messages;
CREATE TRIGGER trigger_populate_message_student_id
  BEFORE INSERT ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.populate_message_student_id();

DROP TRIGGER IF EXISTS trigger_update_conversation_last_message_at ON public.messages;
CREATE TRIGGER trigger_update_conversation_last_message_at
  AFTER INSERT ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.update_conversation_last_message_at();

-- 4. Keep the role claim in the auth record in sync (identical to production).
CREATE OR REPLACE FUNCTION public.sync_profile_role_to_auth()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE auth.users
  SET raw_app_meta_data =
    coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', NEW.role)
  WHERE id = NEW.id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_sync_profile_role_to_auth ON public.profiles;
CREATE TRIGGER trigger_sync_profile_role_to_auth
  AFTER INSERT OR UPDATE OF role ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.sync_profile_role_to_auth();

-- 5. Profile validation. Same rules as production (institutional email, name length,
--    section format) but the email rule uses the private allowlist, and no address
--    is hard-coded. SECURITY DEFINER so it can read the private allowlist.
CREATE OR REPLACE FUNCTION public.check_profile_metadata()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.email IS NULL OR NOT internal.is_allowed_identity(NEW.email) THEN
    RAISE EXCEPTION 'Unsupported email. Only @umak.edu.ph accounts are acceptable.';
  END IF;

  IF NEW.full_name IS NOT NULL AND length(NEW.full_name) > 255 THEN
    RAISE EXCEPTION 'Full name must not exceed 255 characters.';
  END IF;

  IF NEW.section IS NOT NULL AND NEW.section !~ '^[A-Z0-9-]+$' THEN
    RAISE EXCEPTION 'Invalid section format. It must contain only uppercase letters, numbers, and hyphens, with no spaces (e.g., ACSAD, A-APPDEV).';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS check_profile_metadata_trigger ON public.profiles;
CREATE TRIGGER check_profile_metadata_trigger
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.check_profile_metadata();

-- Trigger functions are never called directly: nobody needs EXECUTE on them
-- (production leaves three of them callable by signed-out visitors).
REVOKE ALL ON FUNCTION public.populate_message_student_id() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_conversation_last_message_at() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_profile_role_to_auth() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.check_profile_metadata() FROM PUBLIC, anon, authenticated;

-- Rollback (manual):
--   DROP TRIGGER check_profile_metadata_trigger ON public.profiles;
--   DROP TRIGGER trigger_sync_profile_role_to_auth ON public.profiles;
--   DROP TRIGGER trigger_populate_message_student_id ON public.messages;
--   DROP TRIGGER trigger_update_conversation_last_message_at ON public.messages;
--   DROP FUNCTION public.check_profile_metadata(), public.sync_profile_role_to_auth(),
--     public.populate_message_student_id(), public.update_conversation_last_message_at();
--   ALTER TABLE public.profiles DROP CONSTRAINT profiles_email_key;
--   ALTER TABLE public.ip_bans DROP CONSTRAINT ip_bans_ip_address_key;
--   ALTER PUBLICATION supabase_realtime DROP TABLE public.conversations, public.messages;
