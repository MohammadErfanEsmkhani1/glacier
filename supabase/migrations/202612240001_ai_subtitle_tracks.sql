-- Per-title subtitle tracks for AI dialogue understanding and permitted visitor downloads.
-- Apply manually in Supabase SQL Editor after reviewing source permissions.

create table if not exists public.ai_subtitle_tracks (
  id uuid primary key default gen_random_uuid(),
  title_id uuid not null references public.titles(id) on delete cascade,
  language_code text not null check (language_code in ('en','fa')),
  track_label text not null default '',
  file_name text not null,
  file_format text not null check (file_format in ('srt','vtt','ass','ssa')),
  storage_path text not null unique,
  source_name text not null default 'Manual upload',
  source_url text,
  source_license text not null default 'Unverified — administrator review required',
  source_attribution text not null default '',
  content_sha256 text,
  season_number integer check (season_number is null or season_number > 0),
  episode_number integer check (episode_number is null or episode_number > 0),
  status text not null default 'draft' check (status in ('draft','approved','rejected')),
  allow_ai boolean not null default false,
  allow_download boolean not null default false,
  cue_count integer not null default 0 check (cue_count >= 0),
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists ai_subtitle_tracks_title_language_idx
  on public.ai_subtitle_tracks (title_id, language_code, status);

create unique index if not exists ai_subtitle_tracks_content_identity_idx
  on public.ai_subtitle_tracks (title_id, language_code, content_sha256)
  where content_sha256 is not null;

create or replace function public.set_ai_subtitle_tracks_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  new.updated_at := now();
  return new;
end;
$function$;

drop trigger if exists set_ai_subtitle_tracks_updated_at on public.ai_subtitle_tracks;
create trigger set_ai_subtitle_tracks_updated_at
before update on public.ai_subtitle_tracks
for each row execute function public.set_ai_subtitle_tracks_updated_at();

alter table public.ai_subtitle_tracks enable row level security;

drop policy if exists "Public can read approved downloadable subtitle tracks" on public.ai_subtitle_tracks;
create policy "Public can read approved downloadable subtitle tracks"
  on public.ai_subtitle_tracks for select to anon, authenticated
  using (status = 'approved' and allow_download = true);

drop policy if exists "Only Glacier admins can manage subtitle tracks" on public.ai_subtitle_tracks;
create policy "Only Glacier admins can manage subtitle tracks"
  on public.ai_subtitle_tracks for all to authenticated
  using (public.is_glacier_admin())
  with check (public.is_glacier_admin());

grant select on public.ai_subtitle_tracks to anon, authenticated;
grant insert, update, delete on public.ai_subtitle_tracks to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'glacier-subtitles',
  'glacier-subtitles',
  false,
  26214400,
  array['application/x-subrip','text/plain','text/vtt','text/x-ssa','application/octet-stream']
)
on conflict (id) do update set
  public = false,
  file_size_limit = 26214400,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Admins can upload Glacier subtitles" on storage.objects;
create policy "Admins can upload Glacier subtitles"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'glacier-subtitles' and public.is_glacier_admin());

drop policy if exists "Admins can update Glacier subtitles" on storage.objects;
create policy "Admins can update Glacier subtitles"
  on storage.objects for update to authenticated
  using (bucket_id = 'glacier-subtitles' and public.is_glacier_admin())
  with check (bucket_id = 'glacier-subtitles' and public.is_glacier_admin());

drop policy if exists "Admins can delete Glacier subtitles" on storage.objects;
create policy "Admins can delete Glacier subtitles"
  on storage.objects for delete to authenticated
  using (bucket_id = 'glacier-subtitles' and public.is_glacier_admin());

drop policy if exists "Admins can read Glacier subtitles" on storage.objects;
create policy "Admins can read Glacier subtitles"
  on storage.objects for select to authenticated
  using (bucket_id = 'glacier-subtitles' and public.is_glacier_admin());

drop policy if exists "Approved downloadable subtitles can be signed" on storage.objects;
create policy "Approved downloadable subtitles can be signed"
  on storage.objects for select to anon, authenticated
  using (
    bucket_id = 'glacier-subtitles'
    and exists (
      select 1
      from public.ai_subtitle_tracks track
      where track.storage_path = storage.objects.name
        and track.status = 'approved'
        and track.allow_download = true
    )
  );

comment on table public.ai_subtitle_tracks is
  'Per-title subtitle source files. AI indexing and public download permissions are independent; only approved downloadable tracks are visible to visitors.';
notify pgrst, 'reload schema';
