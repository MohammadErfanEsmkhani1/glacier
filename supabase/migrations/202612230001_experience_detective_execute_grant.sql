-- Repair Movie Detective execution privileges after the catalogue matcher exists.
-- The matcher is SECURITY DEFINER and exposes only public catalogue metadata
-- and approved Movie DNA/source summaries; draft DNA remains excluded.
-- This migration is safe to re-run.
grant usage on schema public to anon, authenticated;
grant execute on function public.match_title_dna_text(text, integer)
  to anon, authenticated, service_role;

comment on function public.match_title_dna_text(text, integer) is
  'Public read-only search of Glacier catalogue titles and approved Movie DNA/source summaries.';

notify pgrst, 'reload schema';
