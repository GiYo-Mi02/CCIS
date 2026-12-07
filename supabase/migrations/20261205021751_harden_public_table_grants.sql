-- Remove table privileges that no policy can ever use.
--
-- Problem: earlier migrations only GRANTed the intended privileges and never
-- REVOKEd Supabase's default "all privileges" grant, so anon and authenticated
-- still hold INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER on every public
-- table. Row-level security blocks reads and writes that have no matching policy,
-- but RLS does not govern TRUNCATE, and one mistaken policy would silently expose
-- a table. Least privilege requires the grants to match the policies.
--
-- Behaviour-preserving: a privilege is removed only when no policy for that
-- command applies to the role, i.e. when RLS already denies the operation.
-- SECURITY DEFINER functions run as their owner and are unaffected.
--
-- Operating rule from now on: new tables receive NO anon/authenticated privileges
-- by default. A migration that adds a table must GRANT what its policies need.

-- 1. Never needed through the Data API and not covered by RLS.
REVOKE TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM anon, authenticated;

-- 2. Views are read-only for API roles.
DO $$
DECLARE v_view RECORD;
BEGIN
  FOR v_view IN
    SELECT c.relname FROM pg_class c
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('v', 'm')
  LOOP
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON public.%I FROM anon, authenticated', v_view.relname);
  END LOOP;
END;
$$;

-- 3. Tables: keep a privilege only where a policy for that command applies to the role.
DO $$
DECLARE
  v_table RECORD;
  v_role TEXT;
  v_command TEXT;
BEGIN
  FOR v_table IN
    SELECT c.relname FROM pg_class c
    WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')
  LOOP
    FOREACH v_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      FOREACH v_command IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE'] LOOP
        IF NOT EXISTS (
          SELECT 1
          FROM pg_policies AS policy
          WHERE policy.schemaname = 'public'
            AND policy.tablename = v_table.relname
            AND (policy.cmd = v_command OR policy.cmd = 'ALL')
            AND (policy.roles && ARRAY[v_role, 'public']::name[])
        ) THEN
          EXECUTE format('REVOKE %s ON public.%I FROM %I', v_command, v_table.relname, v_role);
        END IF;
      END LOOP;
    END LOOP;
  END LOOP;
END;
$$;

-- 4. Future tables start with no API-role privileges (service_role/postgres unchanged).
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM anon, authenticated;

-- 5. rls_auto_enable() is a platform event-trigger helper. It cannot be called
--    through the API, but it should not be executable by API roles either.
DO $$
BEGIN
  IF to_regprocedure('public.rls_auto_enable()') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
  END IF;
END;
$$;

-- Rollback (manual, restores the previous over-broad defaults):
--   ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
--     GRANT ALL ON TABLES TO anon, authenticated;
--   GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated;
--   (then re-apply the narrower grants from 20260824123000 if only a partial rollback is wanted)
