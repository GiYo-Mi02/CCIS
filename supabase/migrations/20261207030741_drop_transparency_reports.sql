-- Retire Bukas Kaban (the council's transparency reports).
--
-- The page was removed from the site in the same change. Its table goes with it; dropping the table
-- also drops its RLS policies, grants and primary key. No function, view or foreign key refers to it.
--
-- Not touched here, on purpose:
--   * the storage bucket `bukas-kaban-reports` and its files (PDFs and preview images). Storage objects
--     are removed only through the Storage API, after a separate approval;
--   * its storage.objects policies, which name the bucket and stay harmless while it exists;
--   * rows in public.media_assets with entity_type = 'transparency_reports', which a later approved
--     storage cleanup needs in order to find the preview images it manages.
--
-- Rollback: recreate the table from 20260818100000_baseline_prerequisites.sql with the policies and
-- grants of 20260825044618_production_release_readiness_fixes.sql, then restore the rows from the CSV
-- export taken before this migration was applied.

DROP TABLE IF EXISTS public.transparency_reports;
