-- General semantic Movie Detective search for Glacier's saved catalogue.
--
-- Query clues are grouped by a free, compositional parser. Synonyms within one
-- group are alternatives; different groups are independent clues. Results must
-- cover enough independent clues to avoid being returned for one incidental
-- word. Field weights favor title and catalogue metadata over incidental DNA.
--
-- English and simple-language vectors are both searched: the English stemmer
-- improves ordinary verb/plural matching, while "simple" preserves exact
-- English tokens and Persian text. Only public titles and approved DNA/source
-- summaries are searched. Draft profiles are never joined or returned.

create or replace function public.search_title_dna_semantic(
  p_query_text text,
  p_query_groups text[],
  p_group_weights real[] default null,
  p_excluded_groups text[] default array[]::text[],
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
as $glacier_semantic_search$
  with raw_groups as (
    select
      input.group_order::integer as group_id,
      left(btrim(input.group_text), 1800) as group_text,
      greatest(
        0.25::real,
        least(
          coalesce(p_group_weights[input.group_order::integer], 1.0::real),
          2.0::real
        )
      ) as group_weight
    from unnest(coalesce(p_query_groups, array[]::text[]))
      with ordinality as input(group_text, group_order)
    where nullif(btrim(input.group_text), '') is not null
    order by input.group_order
    limit 16
  ),
  query_groups as (
    select
      raw_groups.group_id,
      raw_groups.group_weight,
      websearch_to_tsquery(
        'simple',
        regexp_replace(raw_groups.group_text, '[|]+', ' OR ', 'g')
      ) as simple_query,
      websearch_to_tsquery(
        'english',
        regexp_replace(raw_groups.group_text, '[|]+', ' OR ', 'g')
      ) as english_query
    from raw_groups
  ),
  usable_groups as (
    select
      query_groups.group_id,
      query_groups.group_weight,
      query_groups.simple_query,
      query_groups.english_query
    from query_groups
    where numnode(query_groups.simple_query) > 0
       or numnode(query_groups.english_query) > 0
  ),
  group_summary as (
    select count(*)::integer as group_count
    from usable_groups
  ),
  raw_exclusions as (
    select left(btrim(input.group_text), 1800) as group_text
    from unnest(coalesce(p_excluded_groups, array[]::text[]))
      with ordinality as input(group_text, group_order)
    where nullif(btrim(input.group_text), '') is not null
    order by input.group_order
    limit 8
  ),
  excluded_groups as (
    select
      websearch_to_tsquery(
        'simple',
        regexp_replace(raw_exclusions.group_text, '[|]+', ' OR ', 'g')
      ) as simple_query,
      websearch_to_tsquery(
        'english',
        regexp_replace(raw_exclusions.group_text, '[|]+', ' OR ', 'g')
      ) as english_query
    from raw_exclusions
  ),
  title_query as (
    select
      websearch_to_tsquery(
        'simple',
        left(btrim(coalesce(p_query_text, '')), 700)
      ) as simple_query,
      websearch_to_tsquery(
        'english',
        left(btrim(coalesce(p_query_text, '')), 700)
      ) as english_query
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
      to_tsvector('english', coalesce(t.title, '')) as english_title_document,
      (
        setweight(to_tsvector('simple', coalesce(t.title, '')), 'A')
        || setweight(to_tsvector('simple', concat_ws(' ', t.kind::text, t.genre)), 'B')
        || setweight(to_tsvector('simple', concat_ws(' ',
          t.short_description,
          t.full_description,
          t.actors,
          t.director,
          d.source_summary_en
        )), 'C')
        || setweight(to_tsvector('simple', concat_ws(' ',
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
        )), 'D')
      ) as search_document,
      (
        setweight(to_tsvector('english', coalesce(t.title, '')), 'A')
        || setweight(to_tsvector('english', concat_ws(' ', t.kind::text, t.genre)), 'B')
        || setweight(to_tsvector('english', concat_ws(' ',
          t.short_description,
          t.full_description,
          t.actors,
          t.director,
          d.source_summary_en
        )), 'C')
        || setweight(to_tsvector('english', concat_ws(' ',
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
        )), 'D')
      ) as english_search_document
    from public.titles t
    left join public.title_dna d
      on d.title_id = t.id
      and d.status = 'approved'
  ),
  grouped_scores as (
    select
      documents.title_id,
      count(*) filter (
        where (
          numnode(usable_groups.simple_query) > 0
          and documents.search_document @@ usable_groups.simple_query
        ) or (
          numnode(usable_groups.english_query) > 0
          and documents.english_search_document @@ usable_groups.english_query
        )
      )::integer as matched_group_count,
      max(
        case
          when (
            numnode(title_query.simple_query) > 0
            and documents.title_document @@ title_query.simple_query
          ) or (
            numnode(title_query.english_query) > 0
            and documents.english_title_document @@ title_query.english_query
          )
          then 1
          else 0
        end
      )::integer as title_group_count,
      sum(
        case
          when (
            numnode(usable_groups.simple_query) > 0
            and documents.search_document @@ usable_groups.simple_query
          ) or (
            numnode(usable_groups.english_query) > 0
            and documents.english_search_document @@ usable_groups.english_query
          )
          then usable_groups.group_weight * (
            1.0 + greatest(
              case
                when numnode(usable_groups.simple_query) > 0
                  and documents.search_document @@ usable_groups.simple_query
                then ts_rank_cd(
                  array[0.20, 0.45, 0.90, 1.40]::real[],
                  documents.search_document,
                  usable_groups.simple_query,
                  32
                )
                else 0.0
              end,
              case
                when numnode(usable_groups.english_query) > 0
                  and documents.english_search_document @@ usable_groups.english_query
                then ts_rank_cd(
                  array[0.20, 0.45, 0.90, 1.40]::real[],
                  documents.english_search_document,
                  usable_groups.english_query,
                  32
                )
                else 0.0
              end
            )
          )
          else 0.0
        end
      )::double precision as weighted_score
    from documents
    cross join usable_groups
    cross join title_query
    group by documents.title_id
  ),
  ranked as (
    select
      documents.*,
      grouped_scores.matched_group_count,
      grouped_scores.title_group_count,
      grouped_scores.weighted_score,
      group_summary.group_count
    from documents
    cross join group_summary
    left join grouped_scores using (title_id)
    cross join title_query
    where
      (
        (
          group_summary.group_count = 0
          and (
            (
              numnode(title_query.simple_query) > 0
              and documents.title_document @@ title_query.simple_query
            )
            or (
              numnode(title_query.english_query) > 0
              and documents.english_title_document @@ title_query.english_query
            )
          )
        )
        or
        (
          group_summary.group_count > 0
          and coalesce(grouped_scores.matched_group_count, 0) >= case
            when group_summary.group_count <= 2 then group_summary.group_count
            when group_summary.group_count <= 4
              then greatest(2, ceil(group_summary.group_count * 0.60)::integer)
            else greatest(3, ceil(group_summary.group_count * 0.60)::integer)
          end
        )
      )
      and not exists (
        select 1
        from excluded_groups
        where (
          numnode(excluded_groups.simple_query) > 0
          and documents.search_document @@ excluded_groups.simple_query
        ) or (
          numnode(excluded_groups.english_query) > 0
          and documents.english_search_document @@ excluded_groups.english_query
        )
      )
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
      when max(ranked.weighted_score) over () > 0
        then (ranked.weighted_score / max(ranked.weighted_score) over ())::real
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
    ranked.weighted_score desc,
    ranked.title asc
  limit greatest(1, least(coalesce(p_match_count, 8), 12));
$glacier_semantic_search$;

revoke all on function public.search_title_dna_semantic(text, text[], real[], text[], integer)
  from public, anon, authenticated;
grant usage on schema public to anon, authenticated;
grant execute on function public.search_title_dna_semantic(text, text[], real[], text[], integer)
  to anon, authenticated, service_role;

comment on function public.search_title_dna_semantic(text, text[], real[], text[], integer) is
  'Compositional, weighted full-text search of Glacier public catalogue titles and approved Movie DNA/source summaries. Uses English stemming plus simple multilingual token matching, independent clue coverage, and exclusions. Direct-title priority uses the original query text rather than expanded synonyms.';

notify pgrst, 'reload schema';
