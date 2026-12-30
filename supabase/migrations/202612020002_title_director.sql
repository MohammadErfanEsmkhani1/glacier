-- Store director separately from the actor list.
-- Existing actor entries are left untouched; no cast data is lost.
alter table public.titles
  add column if not exists director text not null default '';

comment on column public.titles.director is 'Director name shown in its own expandable title-page section with reserved portrait space.';
