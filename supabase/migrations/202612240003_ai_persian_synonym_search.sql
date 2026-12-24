-- Persian query synonyms are a supplemental search signal. The original query
-- and its embedding remain primary; English queries pass empty synonym inputs.

drop function if exists public.search_ai_title_documents(extensions.vector, text, integer);

create or replace function public.search_ai_title_documents(
  p_query_embedding extensions.vector(384) default null,
  p_query_text text default '',
  p_synonym_query_text text default '',
  p_synonym_embedding extensions.vector(384) default null,
  p_match_count integer default 16
)
returns table (
  document_id uuid,
  title_id uuid,
  title text,
  slug text,
  kind text,
  release_year integer,
  genre text,
  short_description text,
  poster_url text,
  document_type text,
  document_title text,
  content text,
  matched_excerpt text,
  language_code text,
  source_name text,
  source_url text,
  source_license text,
  source_attribution text,
  similarity real
)
language sql
stable
set search_path = public, extensions
as $function$
  with query_data as (
    select
      websearch_to_tsquery(
        'simple',
        left(btrim(coalesce(p_query_text, '')), 1000)
      ) as original_query,
      websearch_to_tsquery(
        'simple',
        left(btrim(coalesce(p_synonym_query_text, '')), 1000)
      ) as synonym_query
  ),
  original_vector_candidates as (
    -- The visitor's original query remains the primary HNSW retrieval signal.
    select d.id as document_id
    from public.ai_title_documents d
    where p_query_embedding is not null
      and d.status = 'approved'
      and d.embedding is not null
    order by d.embedding <=> p_query_embedding
    limit 120
  ),
  synonym_vector_candidates as (
    -- Persian synonym embeddings are a smaller, secondary candidate pool.
    select d.id as document_id
    from public.ai_title_documents d
    where p_synonym_embedding is not null
      and d.status = 'approved'
      and d.embedding is not null
    order by d.embedding <=> p_synonym_embedding
    limit 60
  ),
  keyword_candidates as (
    select d.id as document_id
    from public.ai_title_documents d
    join public.titles t on t.id = d.title_id
    cross join query_data
    where d.status = 'approved'
      and (
        (
          numnode(query_data.original_query) > 0
          and (
            d.search_document @@ query_data.original_query
            or to_tsvector('simple', concat_ws(' ',
              t.title, t.genre, t.short_description, t.full_description, t.actors, t.director
            )) @@ query_data.original_query
          )
        )
        or
        (
          numnode(query_data.synonym_query) > 0
          and (
            d.search_document @@ query_data.synonym_query
            or to_tsvector('simple', concat_ws(' ',
              t.title, t.genre, t.short_description, t.full_description, t.actors, t.director
            )) @@ query_data.synonym_query
          )
        )
      )
    order by greatest(
      case
        when numnode(query_data.original_query) > 0 then ts_rank_cd(
          d.search_document
          || to_tsvector('simple', concat_ws(' ',
            t.title, t.genre, t.short_description, t.full_description, t.actors, t.director
          )),
          query_data.original_query,
          32
        )
        else 0.0
      end,
      case
        when numnode(query_data.synonym_query) > 0 then ts_rank_cd(
          d.search_document
          || to_tsvector('simple', concat_ws(' ',
            t.title, t.genre, t.short_description, t.full_description, t.actors, t.director
          )),
          query_data.synonym_query,
          32
        ) * 0.25
        else 0.0
      end
    ) desc
    limit 120
  ),
  candidate_ids as (
    select document_id from original_vector_candidates
    union
    select document_id from synonym_vector_candidates
    union
    select document_id from keyword_candidates
  ),
  candidates as (
    select
      d.id as document_id,
      t.id as title_id,
      t.title,
      coalesce(t.slug, '') as slug,
      t.kind::text as kind,
      t.release_year,
      coalesce(t.genre, '') as genre,
      coalesce(t.short_description, '') as short_description,
      t.poster_url,
      d.document_type,
      d.document_title,
      d.content,
      case
        when numnode(query_data.original_query) > 0
          and d.search_document @@ query_data.original_query
          then ts_headline(
            'simple',
            d.content,
            query_data.original_query,
            'MaxFragments=2,MinWords=8,MaxWords=32,StartSel=⟪,StopSel=⟫'
          )
        when numnode(query_data.synonym_query) > 0
          and d.search_document @@ query_data.synonym_query
          then ts_headline(
            'simple',
            d.content,
            query_data.synonym_query,
            'MaxFragments=2,MinWords=8,MaxWords=32,StartSel=⟪,StopSel=⟫'
          )
        else left(d.content, 700)
      end as matched_excerpt,
      d.language_code,
      d.source_name,
      d.source_url,
      d.source_license,
      d.source_attribution,
      d.created_at,
      case
        when p_query_embedding is not null and d.embedding is not null
          then greatest(0.0, least(1.0, 1.0 - (d.embedding <=> p_query_embedding)))
        else 0.0
      end as original_vector_score,
      case
        when p_synonym_embedding is not null and d.embedding is not null
          then greatest(0.0, least(1.0, 1.0 - (d.embedding <=> p_synonym_embedding)))
        else 0.0
      end as synonym_vector_score,
      case
        when numnode(query_data.original_query) > 0 then ts_rank_cd(
          d.search_document
          || to_tsvector('simple', concat_ws(' ',
            t.title, t.genre, t.short_description, t.full_description, t.actors, t.director
          )),
          query_data.original_query,
          32
        )
        else 0.0
      end as original_keyword_score,
      case
        when numnode(query_data.synonym_query) > 0 then ts_rank_cd(
          d.search_document
          || to_tsvector('simple', concat_ws(' ',
            t.title, t.genre, t.short_description, t.full_description, t.actors, t.director
          )),
          query_data.synonym_query,
          32
        )
        else 0.0
      end as synonym_keyword_score
    from candidate_ids
    join public.ai_title_documents d on d.id = candidate_ids.document_id
    join public.titles t on t.id = d.title_id
    cross join query_data
    where d.status = 'approved'
  ),
  ranked_documents as (
    select
      candidates.*,
      case
        -- Exact-title lookup always uses the unexpanded original visitor query.
        when lower(candidates.title) = lower(btrim(coalesce(p_query_text, '')))
          then 1.0
        -- When both embeddings exist, keep original-query similarity dominant.
        when p_query_embedding is not null and p_synonym_embedding is not null then (
          candidates.original_vector_score * 0.68
          + candidates.synonym_vector_score * 0.17
          + (candidates.original_keyword_score / (candidates.original_keyword_score + 0.10)) * 0.12
          + (candidates.synonym_keyword_score / (candidates.synonym_keyword_score + 0.10)) * 0.03
        )
        -- If only the auxiliary embedding failed, retain a small lexical synonym hint.
        when p_query_embedding is not null
          and btrim(coalesce(p_synonym_query_text, '')) <> '' then (
          candidates.original_vector_score * 0.75
          + (candidates.original_keyword_score / (candidates.original_keyword_score + 0.10)) * 0.15
          + (candidates.synonym_keyword_score / (candidates.synonym_keyword_score + 0.10)) * 0.10
        )
        -- With no Persian expansion, preserve the original scoring behavior exactly.
        when p_query_embedding is not null then (
          candidates.original_vector_score * 0.80
          + (candidates.original_keyword_score / (candidates.original_keyword_score + 0.10)) * 0.20
        )
        when numnode(websearch_to_tsquery('simple', left(btrim(coalesce(p_synonym_query_text, '')), 1000))) > 0 then (
          (candidates.original_keyword_score / (candidates.original_keyword_score + 0.10)) * 0.85
          + (candidates.synonym_keyword_score / (candidates.synonym_keyword_score + 0.10)) * 0.15
        )
        else candidates.original_keyword_score
      end as combined_score
    from candidates
  ),
  best_document_per_title as (
    select
      ranked_documents.*,
      row_number() over (
        partition by ranked_documents.title_id
        order by ranked_documents.combined_score desc, ranked_documents.created_at desc
      ) as title_rank
    from ranked_documents
  )
  select
    best_document_per_title.document_id,
    best_document_per_title.title_id,
    best_document_per_title.title,
    best_document_per_title.slug,
    best_document_per_title.kind,
    best_document_per_title.release_year,
    best_document_per_title.genre,
    best_document_per_title.short_description,
    best_document_per_title.poster_url,
    best_document_per_title.document_type,
    best_document_per_title.document_title,
    best_document_per_title.content,
    best_document_per_title.matched_excerpt,
    best_document_per_title.language_code,
    best_document_per_title.source_name,
    best_document_per_title.source_url,
    best_document_per_title.source_license,
    best_document_per_title.source_attribution,
    best_document_per_title.combined_score::real
  from best_document_per_title
  where best_document_per_title.title_rank = 1
  order by best_document_per_title.combined_score desc, best_document_per_title.title asc
  limit greatest(1, least(coalesce(p_match_count, 16), 30));
$function$;

revoke all on function public.search_ai_title_documents(
  extensions.vector, text, text, extensions.vector, integer
) from public;
grant execute on function public.search_ai_title_documents(
  extensions.vector, text, text, extensions.vector, integer
) to anon, authenticated, service_role;

comment on function public.search_ai_title_documents(
  extensions.vector, text, text, extensions.vector, integer
) is
  'Hybrid AI search. Original visitor query remains primary; optional Persian synonym text and embedding are supplementary, lower-weight signals.';

notify pgrst, 'reload schema';
