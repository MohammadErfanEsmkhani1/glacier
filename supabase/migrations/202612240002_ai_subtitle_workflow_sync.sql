-- Keep subtitle track approval and AI permission synchronized with all derived chunks.
-- This is additive and safe to apply after 202612240001_ai_subtitle_tracks.sql.

-- Ensure administrators can read private originals for re-indexing when AI permission is enabled later.
drop policy if exists "Admins can read Glacier subtitles" on storage.objects;
create policy "Admins can read Glacier subtitles"
  on storage.objects for select to authenticated
  using (bucket_id = 'glacier-subtitles' and public.is_glacier_admin());

create or replace function public.sync_ai_subtitle_track_documents()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $function$
begin
  update public.ai_title_documents as document
  set
    status = case
      when new.allow_ai and new.status = 'approved' then 'approved'
      when new.allow_ai and new.status = 'rejected' then 'rejected'
      else 'draft'
    end,
    updated_at = now()
  where document.title_id = new.title_id
    and document.source_external_id like ('subtitle:' || new.id::text || ':%');

  return new;
end;
$function$;

drop trigger if exists sync_ai_subtitle_track_documents on public.ai_subtitle_tracks;
create trigger sync_ai_subtitle_track_documents
after update of status, allow_ai on public.ai_subtitle_tracks
for each row
when (
  old.status is distinct from new.status
  or old.allow_ai is distinct from new.allow_ai
)
execute function public.sync_ai_subtitle_track_documents();

-- Bring previously uploaded tracks into sync when this migration is first applied.
update public.ai_title_documents as document
set
  status = case
    when track.allow_ai and track.status = 'approved' then 'approved'
    when track.allow_ai and track.status = 'rejected' then 'rejected'
    else 'draft'
  end,
  updated_at = now()
from public.ai_subtitle_tracks as track
where document.title_id = track.title_id
  and document.source_external_id like ('subtitle:' || track.id::text || ':%');

comment on function public.sync_ai_subtitle_track_documents() is
  'Synchronizes the approval state of every AI document derived from a subtitle track. Track approval is the single bulk approval action; disabling AI permission returns derived documents to drafts.';
