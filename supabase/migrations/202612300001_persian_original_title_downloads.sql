-- Flag titles that are originally in Persian and do not have dubbed/subtitled variants.
alter table public.titles
  add column if not exists persian_original boolean not null default false;

-- Persian-original links are stored separately from dubbed and subtitled links.
alter table public.title_download_links
  drop constraint if exists title_download_links_version_check;

alter table public.title_download_links
  add constraint title_download_links_version_check
  check (version in ('subbed', 'dubbed', 'persian'));
