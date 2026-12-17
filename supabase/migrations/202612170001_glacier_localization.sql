-- Additive localization schema. English public.titles records remain unchanged and authoritative.
-- Run once in Supabase SQL Editor after the existing Glacier schema migrations.

create table if not exists public.title_translations (
  title_id uuid not null references public.titles(id) on delete cascade,
  language_code text not null check (language_code ~ '^[a-z]{2}(-[A-Z]{2})?$'),
  display_title text not null default '',
  display_mode text not null default 'persian_only'
    check (display_mode in ('persian_only', 'original_and_persian')),
  short_description text not null default '',
  full_description text not null default '',
  seo_title text not null default '',
  seo_description text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (title_id, language_code)
);

create index if not exists title_translations_language_idx
  on public.title_translations (language_code);
create index if not exists title_translations_display_title_search_idx
  on public.title_translations (language_code, lower(display_title));

alter table public.title_translations enable row level security;

drop policy if exists "Public can read title translations" on public.title_translations;
create policy "Public can read title translations"
  on public.title_translations for select to anon, authenticated using (true);

drop policy if exists "Only Glacier admins can manage title translations" on public.title_translations;
create policy "Only Glacier admins can manage title translations"
  on public.title_translations for all to authenticated
  using (public.is_glacier_admin()) with check (public.is_glacier_admin());

grant select on public.title_translations to anon, authenticated;
grant insert, update, delete on public.title_translations to authenticated;

create or replace function public.set_title_translations_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists title_translations_updated_at on public.title_translations;
create trigger title_translations_updated_at before update on public.title_translations
  for each row execute function public.set_title_translations_updated_at();

comment on table public.title_translations is
  'Localized title names and copy keyed by stable title ID and language. The original English title remains in public.titles.title.';
comment on column public.title_translations.display_mode is
  'Controls the Persian title style: persian_only or original_and_persian.';


-- Localized admin-managed section copy. English remains in public.site_sections.
create table if not exists public.site_section_translations (
  section_key text not null,
  language_code text not null check (length(language_code) in (2, 5) and (length(language_code) = 2 or substring(language_code, 3, 1) = '-')),
  title text not null default '',
  description text not null default '',
  eyebrow text not null default '',
  button_text text not null default '',
  supporting_text text not null default '',
  extra_copy jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (section_key, language_code)
);

create index if not exists site_section_translations_language_idx
  on public.site_section_translations (language_code);

alter table public.site_section_translations enable row level security;
drop policy if exists "Public can read section translations" on public.site_section_translations;
create policy "Public can read section translations"
  on public.site_section_translations for select to anon, authenticated using (true);
drop policy if exists "Only Glacier admins can manage section translations" on public.site_section_translations;
create policy "Only Glacier admins can manage section translations"
  on public.site_section_translations for all to authenticated
  using (public.is_glacier_admin()) with check (public.is_glacier_admin());
grant select on public.site_section_translations to anon, authenticated;
grant insert, update, delete on public.site_section_translations to authenticated;

-- Localized SEO metadata for existing stable page slugs.
create table if not exists public.site_page_translations (
  page_slug text not null references public.site_pages(slug) on delete cascade,
  language_code text not null check (length(language_code) in (2, 5) and (length(language_code) = 2 or substring(language_code, 3, 1) = '-')),
  seo_title text not null default '',
  seo_description text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (page_slug, language_code)
);

create index if not exists site_page_translations_language_idx
  on public.site_page_translations (language_code);

alter table public.site_page_translations enable row level security;
drop policy if exists "Public can read page translations" on public.site_page_translations;
create policy "Public can read page translations"
  on public.site_page_translations for select to anon, authenticated using (true);
drop policy if exists "Only Glacier admins can manage page translations" on public.site_page_translations;
create policy "Only Glacier admins can manage page translations"
  on public.site_page_translations for all to authenticated
  using (public.is_glacier_admin()) with check (public.is_glacier_admin());
grant select on public.site_page_translations to anon, authenticated;
grant insert, update, delete on public.site_page_translations to authenticated;

create or replace function public.set_localization_updated_at()
returns trigger language plpgsql as '
begin
  new.updated_at = now();
  return new;
end;
';

drop trigger if exists site_section_translations_updated_at on public.site_section_translations;
create trigger site_section_translations_updated_at
  before update on public.site_section_translations
  for each row execute function public.set_localization_updated_at();

drop trigger if exists site_page_translations_updated_at on public.site_page_translations;
create trigger site_page_translations_updated_at
  before update on public.site_page_translations
  for each row execute function public.set_localization_updated_at();

comment on table public.site_section_translations is
  'Localized admin-managed section copy keyed by the existing section_key and language.';
comment on table public.site_page_translations is
  'Localized SEO metadata keyed by the existing site page slug and language.';
