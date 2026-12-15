-- Shared actor/director directory and normalized title credits.
-- Existing newline-separated title credits are imported without deleting
-- the legacy text columns, which remain available for older app versions.

create table if not exists public.people (
  id uuid primary key default gen_random_uuid(),
  first_name text not null,
  family_name text not null default '',
  profile_poster_url text,
  role text not null check (role in ('actor', 'director')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists people_name_role_unique
  on public.people (lower(first_name), lower(family_name), role);

create table if not exists public.title_people (
  title_id uuid not null references public.titles(id) on delete cascade,
  person_id uuid not null references public.people(id) on delete cascade,
  sort_order integer not null default 0,
  primary key (title_id, person_id)
);

create index if not exists title_people_person_idx
  on public.title_people (person_id);

-- Import existing actor and director names. The first word becomes the given
-- name and the remaining words stay together as the family name. This preserves
-- the original displayed full name while allowing the fields to be edited
-- separately later.
with legacy_credits as (
  select
    t.id as title_id,
    'actor'::text as role,
    btrim(regexp_replace(actor_name, '[[:space:]]+', ' ', 'g')) as full_name,
    credit_order::integer as sort_order
  from public.titles t
  cross join lateral regexp_split_to_table(coalesce(t.actors, ''), E'\\r?\\n')
    with ordinality as actor_rows(actor_name, credit_order)

  union all

  select
    t.id as title_id,
    'director'::text as role,
    btrim(regexp_replace(director_name, '[[:space:]]+', ' ', 'g')) as full_name,
    credit_order::integer as sort_order
  from public.titles t
  cross join lateral regexp_split_to_table(coalesce(t.director, ''), E'\\r?\\n')
    with ordinality as director_rows(director_name, credit_order)
),
parsed_credits as (
  select
    title_id,
    role,
    split_part(full_name, ' ', 1) as first_name,
    case
      when strpos(full_name, ' ') > 0 then btrim(substr(full_name, strpos(full_name, ' ') + 1))
      else ''
    end as family_name,
    sort_order
  from legacy_credits
  where full_name <> ''
)
insert into public.people (first_name, family_name, role)
select distinct first_name, family_name, role
from parsed_credits
where first_name <> ''
on conflict (lower(first_name), lower(family_name), role) do nothing;

-- Attach imported records to each title in the same order as the old text list.
with legacy_credits as (
  select
    t.id as title_id,
    'actor'::text as role,
    btrim(regexp_replace(actor_name, '[[:space:]]+', ' ', 'g')) as full_name,
    credit_order::integer as sort_order
  from public.titles t
  cross join lateral regexp_split_to_table(coalesce(t.actors, ''), E'\\r?\\n')
    with ordinality as actor_rows(actor_name, credit_order)

  union all

  select
    t.id as title_id,
    'director'::text as role,
    btrim(regexp_replace(director_name, '[[:space:]]+', ' ', 'g')) as full_name,
    credit_order::integer as sort_order
  from public.titles t
  cross join lateral regexp_split_to_table(coalesce(t.director, ''), E'\\r?\\n')
    with ordinality as director_rows(director_name, credit_order)
),
parsed_credits as (
  select
    title_id,
    role,
    split_part(full_name, ' ', 1) as first_name,
    case
      when strpos(full_name, ' ') > 0 then btrim(substr(full_name, strpos(full_name, ' ') + 1))
      else ''
    end as family_name,
    sort_order
  from legacy_credits
  where full_name <> ''
),
resolved_credits as (
  select distinct on (parsed.title_id, person.id)
    parsed.title_id,
    person.id as person_id,
    parsed.sort_order
  from parsed_credits parsed
  join public.people person
    on lower(person.first_name) = lower(parsed.first_name)
   and lower(person.family_name) = lower(parsed.family_name)
   and person.role = parsed.role
  order by parsed.title_id, person.id, parsed.sort_order
)
insert into public.title_people (title_id, person_id, sort_order)
select title_id, person_id, sort_order
from resolved_credits
on conflict (title_id, person_id) do nothing;

alter table public.people enable row level security;
alter table public.title_people enable row level security;

drop policy if exists "Public can read people directory" on public.people;
create policy "Public can read people directory"
  on public.people for select to anon, authenticated
  using (true);

drop policy if exists "Only admin can manage people directory" on public.people;
create policy "Only admin can manage people directory"
  on public.people for all to authenticated
  using (public.is_glacier_admin())
  with check (public.is_glacier_admin());

drop policy if exists "Public can read title people credits" on public.title_people;
create policy "Public can read title people credits"
  on public.title_people for select to anon, authenticated
  using (true);

drop policy if exists "Only admin can manage title people credits" on public.title_people;
create policy "Only admin can manage title people credits"
  on public.title_people for all to authenticated
  using (public.is_glacier_admin())
  with check (public.is_glacier_admin());

grant select on public.people, public.title_people to anon, authenticated;
grant insert, update, delete on public.people, public.title_people to authenticated;
