-- Tighten DNA recommendations so low-relevance catalogue titles are not all returned.
-- Candidates must score at least 0.52 and be within 0.12 of the strongest candidate.
-- Return at most six recommendations; an empty result is preferable to weak matches.

create or replace function public.recommend_ai_titles(
  p_seed_title_ids uuid[],
  p_excluded_title_ids uuid[] default array[]::uuid[],
  p_match_count integer default 6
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
  similarity real
)
language sql
stable
set search_path = public, extensions
as $function$
  with seed_title_vectors as (
    -- Average all approved documents per seed title first, so a title with
    -- many scene/episode records does not outweigh a title with one profile.
    select
      doc.title_id,
      avg(doc.embedding) as embedding
    from public.ai_title_documents doc
    where doc.title_id = any(coalesce(p_seed_title_ids, array[]::uuid[]))
      and doc.status = 'approved'
      and doc.embedding is not null
      and doc.embedding_model = 'Xenova/multilingual-e5-small'
    group by doc.title_id
  ),
  seed_vector as (
    -- Give every saved/recent title equal influence in the visitor's taste vector.
    select avg(seed_title_vectors.embedding) as embedding
    from seed_title_vectors
  ),
  nearest_documents as (
    -- Use the same HNSW index as semantic search to avoid scoring the full library.
    select
      doc.title_id,
      doc.embedding
    from public.ai_title_documents doc
    cross join seed_vector
    where seed_vector.embedding is not null
      and doc.status = 'approved'
      and doc.embedding is not null
      and doc.embedding_model = 'Xenova/multilingual-e5-small'
      and not (doc.title_id = any(coalesce(p_excluded_title_ids, array[]::uuid[])))
    order by doc.embedding <=> seed_vector.embedding
    limit 300
  ),
  candidate_scores as (
    select
      title.id as title_id,
      title.title,
      coalesce(title.slug, '') as slug,
      title.kind::text as kind,
      title.release_year,
      coalesce(title.genre, '') as genre,
      coalesce(title.short_description, '') as short_description,
      title.poster_url,
      max(greatest(0.0, least(1.0, 1.0 - (nearest_documents.embedding <=> seed_vector.embedding))))::real as similarity
    from nearest_documents
    cross join seed_vector
    join public.titles title on title.id = nearest_documents.title_id
    group by title.id, title.title, title.slug, title.kind, title.release_year,
      title.genre, title.short_description, title.poster_url
  ),
  ranked_candidates as (
    select
      candidate_scores.*,
      max(candidate_scores.similarity) over () as strongest_similarity
    from candidate_scores
  )
  select
    ranked_candidates.title_id,
    ranked_candidates.title,
    ranked_candidates.slug,
    ranked_candidates.kind,
    ranked_candidates.release_year,
    ranked_candidates.genre,
    ranked_candidates.short_description,
    ranked_candidates.poster_url,
    ranked_candidates.similarity
  from ranked_candidates
  where ranked_candidates.similarity >= greatest(
    0.52::real,
    ranked_candidates.strongest_similarity - 0.12::real
  )
  order by ranked_candidates.similarity desc, ranked_candidates.title asc
  limit greatest(1, least(coalesce(p_match_count, 6), 6));
$function$;

revoke all on function public.recommend_ai_titles(uuid[], uuid[], integer) from public;
grant execute on function public.recommend_ai_titles(uuid[], uuid[], integer) to authenticated, service_role;

comment on function public.recommend_ai_titles(uuid[], uuid[], integer) is
  'Content-based DNA recommendations from approved multilingual-e5-small embeddings. Excludes seed titles, filters weak similarity scores, and returns at most six close matches.';

notify pgrst, 'reload schema';
