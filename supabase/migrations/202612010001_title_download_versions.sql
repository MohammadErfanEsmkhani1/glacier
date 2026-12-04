-- Separate subtitle and dubbed download variants while preserving existing URLs as subbed.
alter table public.title_download_links
  add column if not exists version text not null default 'subbed';

alter table public.title_download_links
  drop constraint if exists title_download_links_title_quality_key;

alter table public.title_download_links
  drop constraint if exists title_download_links_version_check;

alter table public.title_download_links
  add constraint title_download_links_version_check
  check (version in ('subbed', 'dubbed'));

alter table public.title_download_links
  drop constraint if exists title_download_links_title_version_quality_key;

alter table public.title_download_links
  add constraint title_download_links_title_version_quality_key
  unique (title_id, version, quality);

create index if not exists title_download_links_title_version_idx
  on public.title_download_links (title_id, version);
