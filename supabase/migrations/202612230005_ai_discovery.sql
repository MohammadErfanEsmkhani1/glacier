-- Glacier AI Discovery: independent searchable knowledge and recommendations.
-- Apply this migration manually in Supabase SQL Editor.
-- Embeddings are generated in the browser with Xenova/multilingual-e5-small
-- (384 dimensions). No paid inference API or Experience table is used.

create schema if not exists extensions;
create extension if not exists vector with schema extensions;

create table if not exists public.ai_title_documents (
  id uuid primary key default gen_random_uuid(),
  title_id uuid not null references public.titles(id) on delete cascade,
  document_type text not null default 'overview'
    check (document_type in ('overview','plot','scene','character','theme','setting','cast','other')),
  document_title text not null default '',
  content text not null,
  language_code text not null default 'en'
    check (language_code in ('en','fa')),
  source_name text not null default 'Manual entry',
  source_url text,
  source_license text not null default 'Unspecified',
  source_attribution text not null default '',
  source_external_id text,
  status text not null default 'draft'
    check (status in ('draft','approved','rejected')),
  embedding extensions.vector(384),
  embedding_model text not null default 'Xenova/multilingual-e5-small',
  search_document tsvector generated always as (
    to_tsvector(
      'simple'::regconfig,
      coalesce(document_title, '') || ' ' || coalesce(content, '')
    )
  ) stored,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists ai_title_documents_title_id_idx
  on public.ai_title_documents (title_id);
create unique index if not exists ai_title_documents_source_identity_idx
  on public.ai_title_documents (title_id, document_type, language_code, source_external_id);
create index if not exists ai_title_documents_status_idx
  on public.ai_title_documents (status);
create index if not exists ai_title_documents_search_idx
  on public.ai_title_documents using gin (search_document);
create index if not exists titles_ai_search_idx
  on public.titles using gin (
    to_tsvector(
    'simple'::regconfig,
    coalesce(title, '') || ' ' ||
    coalesce(genre, '') || ' ' ||
    coalesce(short_description, '') || ' ' ||
    coalesce(full_description, '') || ' ' ||
    coalesce(actors, '') || ' ' ||
    coalesce(director, '')
  )
  );

create index if not exists ai_title_documents_embedding_hnsw_idx
  on public.ai_title_documents using hnsw (embedding vector_cosine_ops)
  where embedding is not null and status = 'approved';

create or replace function public.set_ai_title_documents_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  new.updated_at := now();
  return new;
end;
$function$;

drop trigger if exists set_ai_title_documents_updated_at on public.ai_title_documents;
create trigger set_ai_title_documents_updated_at
before update on public.ai_title_documents
for each row execute function public.set_ai_title_documents_updated_at();

alter table public.ai_title_documents enable row level security;

drop policy if exists "Public can read approved AI title documents" on public.ai_title_documents;
create policy "Public can read approved AI title documents"
  on public.ai_title_documents for select to anon, authenticated
  using (status = 'approved');

drop policy if exists "Only Glacier admins can manage AI title documents" on public.ai_title_documents;
create policy "Only Glacier admins can manage AI title documents"
  on public.ai_title_documents for all to authenticated
  using (public.is_glacier_admin())
  with check (public.is_glacier_admin());

grant select on public.ai_title_documents to anon, authenticated;
grant insert, update, delete on public.ai_title_documents to authenticated;

drop function if exists public.search_ai_title_documents(extensions.vector, text, integer);

create or replace function public.search_ai_title_documents(
  p_query_embedding extensions.vector(384) default null,
  p_query_text text default '',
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
    select websearch_to_tsquery(
      'simple',
      left(btrim(coalesce(p_query_text, '')), 1000)
    ) as query
  ),
  vector_candidates as (
    -- Keep this nearest-neighbour ordering direct so the HNSW index can be used.
    select d.id as document_id
    from public.ai_title_documents d
    where p_query_embedding is not null
      and d.status = 'approved'
      and d.embedding is not null
    order by d.embedding <=> p_query_embedding
    limit 120
  ),
  keyword_candidates as (
    -- GIN indexes cover document text and the existing catalogue metadata.
    select d.id as document_id
    from public.ai_title_documents d
    join public.titles t on t.id = d.title_id
    cross join query_data
    where d.status = 'approved'
      and numnode(query_data.query) > 0
      and (
        d.search_document @@ query_data.query
        or to_tsvector('simple', concat_ws(' ',
          t.title, t.genre, t.short_description, t.full_description, t.actors, t.director
        )) @@ query_data.query
      )
    order by ts_rank_cd(
      d.search_document
      || to_tsvector('simple', concat_ws(' ',
        t.title, t.genre, t.short_description, t.full_description, t.actors, t.director
      )),
      query_data.query,
      32
    ) desc
    limit 120
  ),
  candidate_ids as (
    select document_id from vector_candidates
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
        when numnode(query_data.query) > 0 and d.search_document @@ query_data.query
          then ts_headline(
            'simple',
            d.content,
            query_data.query,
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
      end as vector_score,
      case
        when numnode(query_data.query) > 0 and (
          d.search_document @@ query_data.query
          or to_tsvector('simple', concat_ws(' ',
            t.title, t.genre, t.short_description, t.full_description, t.actors, t.director
          )) @@ query_data.query
        )
          then ts_rank_cd(
            d.search_document
            || to_tsvector('simple', concat_ws(' ',
              t.title, t.genre, t.short_description, t.full_description, t.actors, t.director
            )),
            query_data.query,
            32
          )
        else 0.0
      end as keyword_score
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
        -- Preserve exact-title lookup as the strongest result when a visitor
        -- enters a title instead of a plot/scene description.
        when lower(candidates.title) = lower(btrim(coalesce(p_query_text, '')))
          then 1.0
        when p_query_embedding is null then candidates.keyword_score
        else (
          candidates.vector_score * 0.80
          + (candidates.keyword_score / (candidates.keyword_score + 0.10)) * 0.20
        )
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

create or replace function public.recommend_ai_titles(
  p_seed_title_ids uuid[],
  p_excluded_title_ids uuid[] default array[]::uuid[],
  p_match_count integer default 12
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
  )
  select
    candidate_scores.title_id,
    candidate_scores.title,
    candidate_scores.slug,
    candidate_scores.kind,
    candidate_scores.release_year,
    candidate_scores.genre,
    candidate_scores.short_description,
    candidate_scores.poster_url,
    candidate_scores.similarity
  from candidate_scores
  order by candidate_scores.similarity desc, candidate_scores.title asc
  limit greatest(1, least(coalesce(p_match_count, 12), 20));
$function$;

revoke all on function public.search_ai_title_documents(extensions.vector, text, integer) from public;
grant execute on function public.search_ai_title_documents(extensions.vector, text, integer) to anon, authenticated, service_role;

revoke all on function public.recommend_ai_titles(uuid[], uuid[], integer) from public;
grant execute on function public.recommend_ai_titles(uuid[], uuid[], integer) to authenticated, service_role;

comment on table public.ai_title_documents is
  'Independent, source-attributed knowledge documents used by Glacier AI Discovery. Only approved documents are publicly searchable.';
comment on function public.search_ai_title_documents(extensions.vector, text, integer) is
  'Hybrid semantic and full-text search over approved AI Discovery knowledge documents. Uses 384-dimensional multilingual-e5-small embeddings.';
comment on function public.recommend_ai_titles(uuid[], uuid[], integer) is
  'Content-based recommendations from approved AI Discovery embeddings, using only the supplied seed and exclusion title IDs.';


-- Register a dedicated SEO record for the independent AI Discovery page.
insert into public.site_pages (slug, seo_title, seo_description)
values (
  'ai-discovery',
  'AI Discovery — Glacier',
  'Search movies and series by scenes, characters, plot details, and meaning. Discover recommendations based on your taste.'
)
on conflict (slug) do nothing;

insert into public.site_page_translations (page_slug, language_code, seo_title, seo_description)
values (
  'ai-discovery',
  'fa',
  'کشف هوشمند — گلیشر',
  'فیلم‌ها و سریال‌ها را بر اساس صحنه‌ها، شخصیت‌ها و جزئیات داستان جست‌وجو کنید و پیشنهادهای متناسب با سلیقه خود بیابید.'
)
on conflict (page_slug, language_code) do nothing;

notify pgrst, 'reload schema';
