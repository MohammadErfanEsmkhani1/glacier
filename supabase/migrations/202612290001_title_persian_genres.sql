-- Store an admin-managed Persian genre label alongside each localized title.
-- The English genre field remains the canonical catalogue value.

alter table public.title_translations
  add column if not exists persian_genre text not null default '';

comment on column public.title_translations.persian_genre is
  'Optional admin-managed Persian genre labels aligned by position with public.titles.genre.';

notify pgrst, 'reload schema';
