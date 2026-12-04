-- Store a title-specific banner image independently from the poster.
alter table public.titles
  add column if not exists banner_url text;
