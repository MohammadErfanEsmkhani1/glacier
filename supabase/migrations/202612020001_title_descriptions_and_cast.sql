-- Split each title's concise catalogue copy from its full title-page information.
-- Existing descriptions are copied into short_description; the legacy description
-- column is retained so a rollback to the previous app version remains possible.

alter table public.titles
  add column if not exists short_description text not null default '',
  add column if not exists full_description text not null default '',
  add column if not exists actors text not null default '';

update public.titles
set short_description = coalesce(nullif(short_description, ''), description, '')
where short_description = '';

comment on column public.titles.short_description is 'Concise description shown in catalogue, recommendation, watchlist, and favourite cards.';
comment on column public.titles.full_description is 'Long-form title description shown in the expandable title-page information panel.';
comment on column public.titles.actors is 'Cast and actor information shown in the expandable title-page information panel.';
comment on column public.titles.description is 'Legacy compatibility field, mirrored from short_description by the Glacier admin app.';
