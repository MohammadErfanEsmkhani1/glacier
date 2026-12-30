-- Independent English and Persian custom font settings for Glacier.
-- Run once in Supabase SQL Editor. Font files live in a public bucket; only admins can manage them.

create table if not exists public.site_language_fonts (
  language_code text primary key check (language_code in ('en', 'fa')),
  font_url text not null,
  font_name text not null,
  storage_path text not null unique,
  file_format text not null check (file_format in ('woff2', 'woff', 'ttf', 'otf')),
  updated_at timestamptz not null default now()
);

alter table public.site_language_fonts enable row level security;

drop policy if exists "Public can read language font settings" on public.site_language_fonts;
create policy "Public can read language font settings"
  on public.site_language_fonts for select to anon, authenticated
  using (true);

drop policy if exists "Only Glacier admins can manage language font settings" on public.site_language_fonts;
create policy "Only Glacier admins can manage language font settings"
  on public.site_language_fonts for all to authenticated
  using (public.is_glacier_admin())
  with check (public.is_glacier_admin());

grant select on public.site_language_fonts to anon, authenticated;
grant insert, update, delete on public.site_language_fonts to authenticated;

insert into storage.buckets (id, name, public, file_size_limit)
values ('glacier-fonts', 'glacier-fonts', true, 10485760)
on conflict (id) do update
set public = true,
    file_size_limit = excluded.file_size_limit;

drop policy if exists "Public can read Glacier language fonts" on storage.objects;
create policy "Public can read Glacier language fonts"
  on storage.objects for select to public
  using (bucket_id = 'glacier-fonts');

drop policy if exists "Only Glacier admins can upload Glacier language fonts" on storage.objects;
create policy "Only Glacier admins can upload Glacier language fonts"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'glacier-fonts' and public.is_glacier_admin());

drop policy if exists "Only Glacier admins can update Glacier language fonts" on storage.objects;
create policy "Only Glacier admins can update Glacier language fonts"
  on storage.objects for update to authenticated
  using (bucket_id = 'glacier-fonts' and public.is_glacier_admin())
  with check (bucket_id = 'glacier-fonts' and public.is_glacier_admin());

drop policy if exists "Only Glacier admins can delete Glacier language fonts" on storage.objects;
create policy "Only Glacier admins can delete Glacier language fonts"
  on storage.objects for delete to authenticated
  using (bucket_id = 'glacier-fonts' and public.is_glacier_admin());

comment on table public.site_language_fonts is
  'One independently selected custom font per supported site language.';
