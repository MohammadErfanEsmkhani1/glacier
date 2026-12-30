-- Movie Detective concept-group search.
-- The client sends each meaningful clue as a pipe-separated synonym group.
-- One-group searches (for example, "superheroes") can match any synonym;
-- two-group searches require evidence for both concepts. A relationship clue
-- such as "grandpa and son" is interpreted as an older person + young
-- companion, so it can find a story like Up without asserting they are family.
-- Search remains limited to Glacier titles and approved Movie DNA/source data.

create or replace function public.match_title_dna_text_grouped(
  p_query_groups text[],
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
as $glacier_detective_groups$
  with raw_groups as (
    select
      row_number() over (order by input.group_order)::integer as group_id,
      left(btrim(input.group_text), 700) as group_text
    from unnest(coalesce(p_query_groups, array[]::text[]))
      with ordinality as input(group_text, group_order)
    where nullif(btrim(input.group_text), '') is not null
    order by input.group_order
    limit 12
  ),
  query_groups as (
    select
      raw_groups.group_id,
      websearch_to_tsquery(
        'simple',
        regexp_replace(raw_groups.group_text, '[|]+', ' OR ', 'g')
      ) as query
    from raw_groups
  ),
  usable_groups as (
    select query_groups.group_id, query_groups.query
    from query_groups
    where numnode(query_groups.query) > 0
  ),
  group_summary as (
    select count(*)::integer as group_count
    from usable_groups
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
  grouped_scores as (
    select
      documents.title_id,
      count(*) filter (
        where documents.search_document @@ usable_groups.query
      )::integer as matched_group_count,
      count(*) filter (
        where documents.title_document @@ usable_groups.query
      )::integer as title_group_count,
      sum(ts_rank_cd(documents.search_document, usable_groups.query))::double precision as raw_score
    from documents
    cross join usable_groups
    group by documents.title_id
  ),
  ranked as (
    select
      documents.*,
      grouped_scores.matched_group_count,
      grouped_scores.title_group_count,
      grouped_scores.raw_score,
      group_summary.group_count
    from documents
    join grouped_scores using (title_id)
    cross join group_summary
    where grouped_scores.matched_group_count >= case
      when group_summary.group_count <= 2 then group_summary.group_count
      else greatest(2, ceil(group_summary.group_count / 2.0)::integer)
    end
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
  where ranked.group_count <> 1
     or ranked.title_group_count > 0
     or not exists (
       select 1
       from ranked as direct_title_hits
       where direct_title_hits.title_group_count > 0
     )
  order by
    case
      when ranked.group_count = 1 and ranked.title_group_count > 0 then 1
      else 0
    end desc,
    ranked.matched_group_count desc,
    ranked.raw_score desc,
    ranked.title asc
  limit greatest(1, least(coalesce(p_match_count, 8), 12));
$glacier_detective_groups$;

revoke all on function public.match_title_dna_text_grouped(text[], integer)
  from public, anon, authenticated;
grant execute on function public.match_title_dna_text_grouped(text[], integer)
  to anon, authenticated, service_role;

comment on function public.match_title_dna_text_grouped(text[], integer) is
  'Searches Glacier public catalogue using grouped clue synonyms. Multi-concept clues must match multiple independent concept groups; only approved Movie DNA/source summaries are searched.';

notify pgrst, 'reload schema';
