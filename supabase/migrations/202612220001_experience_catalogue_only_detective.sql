-- Movie Detective searches Glacier's public catalogue directly.
-- Synced Wikipedia summaries and approved Movie DNA are searchable, but only
-- approved DNA/source fields are exposed. A title-name hit takes precedence:
-- when a matching catalogue title exists, results are restricted to those
-- title-name hits instead of unrelated titles whose summaries mention a clue.
-- This function is safe for anonymous catalogue search because it returns only
-- public title metadata and approved DNA data.
create or replace function public.match_title_dna_text(
  p_query_text text,
  p_match_count integer default 8
)
returns table (
  title_id uuid,
  title text,
  slug text,
  kind text,
  release_year integer,
  genre text,
  short_description text,
  poster_url text,
  identity_summary_en text,
  identity_summary_fa text,
  mood_tags text[],
  theme_tags text[],
  emotional_tags text[],
  story_tags text[],
  visual_tags text[],
  setting_tags text[],
  character_tags text[],
  scene_clues_en text[],
  scene_clues_fa text[],
  source_summary_en text,
  source_page_title text,
  source_url text,
  similarity real
)
language sql
stable
security definer
set search_path = ''
as $glacier_detective$
  with query_terms as (
    select websearch_to_tsquery(
      'simple',
      regexp_replace(
        btrim(left(coalesce(p_query_text, ''), 700)),
        '[[:space:]]+',
        ' OR ',
        'g'
      )
    ) as value
  ),
  documents as (
    select
      t.id as title_id,
      t.title,
      coalesce(t.slug, '') as slug,
      t.kind::text as kind,
      t.release_year,
      coalesce(t.genre, '') as genre,
      coalesce(t.short_description, '') as short_description,
      t.poster_url,
      coalesce(d.identity_summary_en, '') as identity_summary_en,
      coalesce(d.identity_summary_fa, '') as identity_summary_fa,
      coalesce(d.mood_tags, array[]::text[]) as mood_tags,
      coalesce(d.theme_tags, array[]::text[]) as theme_tags,
      coalesce(d.emotional_tags, array[]::text[]) as emotional_tags,
      coalesce(d.story_tags, array[]::text[]) as story_tags,
      coalesce(d.visual_tags, array[]::text[]) as visual_tags,
      coalesce(d.setting_tags, array[]::text[]) as setting_tags,
      coalesce(d.character_tags, array[]::text[]) as character_tags,
      coalesce(d.scene_clues_en, array[]::text[]) as scene_clues_en,
      coalesce(d.scene_clues_fa, array[]::text[]) as scene_clues_fa,
      coalesce(d.source_summary_en, '') as source_summary_en,
      d.source_page_title,
      d.source_url,
      to_tsvector('simple', coalesce(t.title, '')) as title_document,
      to_tsvector('simple', concat_ws(' ',
        t.title,
        t.kind::text,
        t.release_year::text,
        t.genre,
        t.short_description,
        t.full_description,
        t.actors,
        t.director,
        d.source_summary_en,
        d.identity_summary_en,
        d.identity_summary_fa,
        array_to_string(d.mood_tags, ' '),
        array_to_string(d.theme_tags, ' '),
        array_to_string(d.emotional_tags, ' '),
        array_to_string(d.story_tags, ' '),
        array_to_string(d.visual_tags, ' '),
        array_to_string(d.setting_tags, ' '),
        array_to_string(d.character_tags, ' '),
        array_to_string(d.scene_clues_en, ' '),
        array_to_string(d.scene_clues_fa, ' ')
      )) as search_document
    from public.titles t
    left join public.title_dna d
      on d.title_id = t.id
      and d.status = 'approved'
  ),
  ranked as (
    select
      documents.*,
      documents.title_document @@ query_terms.value as title_match,
      ts_rank_cd(documents.search_document, query_terms.value) as raw_score
    from documents
    cross join query_terms
    where query_terms.value is not null
      and numnode(query_terms.value) > 0
      and documents.search_document @@ query_terms.value
  )
  select
    ranked.title_id,
    ranked.title,
    ranked.slug,
    ranked.kind,
    ranked.release_year,
    ranked.genre,
    ranked.short_description,
    ranked.poster_url,
    ranked.identity_summary_en,
    ranked.identity_summary_fa,
    ranked.mood_tags,
    ranked.theme_tags,
    ranked.emotional_tags,
    ranked.story_tags,
    ranked.visual_tags,
    ranked.setting_tags,
    ranked.character_tags,
    ranked.scene_clues_en,
    ranked.scene_clues_fa,
    ranked.source_summary_en,
    ranked.source_page_title,
    ranked.source_url,
    case
      when max(ranked.raw_score) over () > 0
        then (ranked.raw_score / max(ranked.raw_score) over ())::real
      else 0::real
    end as similarity
  from ranked
  where ranked.title_match
     or not exists (
       select 1
       from ranked as title_hits
       where title_hits.title_match
     )
  order by ranked.title_match desc, ranked.raw_score desc, ranked.title asc
  limit greatest(1, least(coalesce(p_match_count, 8), 12));
$glacier_detective$;

-- The function is SECURITY DEFINER but returns only public catalogue records
-- and approved DNA fields. Grant it to anon so Detective works without login.
revoke all on function public.match_title_dna_text(text, integer) from public, anon, authenticated;
grant execute on function public.match_title_dna_text(text, integer) to anon, authenticated, service_role;

comment on function public.match_title_dna_text(text, integer) is
  'Searches Glacier public catalogue titles, approved Movie DNA, and approved synced Wikipedia summaries. Direct title matches take precedence over summary-only matches.';
