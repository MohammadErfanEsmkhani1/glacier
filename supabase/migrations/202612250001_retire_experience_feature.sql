-- Retire the legacy Experience / Movie DNA backend.
-- AI Discovery uses ai_title_documents and its own RPCs; those objects are
-- deliberately preserved. In particular, keep the shared vector extension.

drop function if exists public.search_title_dna_semantic(text, text[], real[], text[], integer);
drop function if exists public.match_title_dna_text_grouped(text[], integer);
drop function if exists public.match_title_dna_text(text, integer);
drop function if exists public.match_title_dna(extensions.vector, integer);
drop function if exists public.consume_experience_detective_search();
drop function if exists public.set_title_dna_updated_at();

drop table if exists public.experience_detective_usage;
drop table if exists public.title_dna;

-- Remove only the SEO records created for the retired Experience route.
delete from public.site_page_translations
where page_slug = 'experience';

delete from public.site_pages
where slug = 'experience';

notify pgrst, 'reload schema';
