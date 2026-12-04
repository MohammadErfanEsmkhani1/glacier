-- Add global brand identity and richer editable copy for Glacier pages.
alter table public.site_settings
  add column if not exists site_name text not null default 'Glacier',
  add column if not exists brand_icon text not null default 'diamond',
  add column if not exists brand_tagline text not null default 'Movies · Series · Discovery';

alter table public.site_sections
  add column if not exists eyebrow text not null default '',
  add column if not exists button_text text not null default '',
  add column if not exists supporting_text text not null default '',
  add column if not exists extra_copy jsonb not null default '{}'::jsonb;

insert into public.site_sections(page_slug, section_key, title, description, sort_order)
values
  ('home', 'myMovies', 'My movies', 'Keep the stories you love close. Your favourites and recently viewed titles will live here when you create an account.', 4),
  ('home', 'aboutCard1', 'Every story starts somewhere', 'A feeling, a question, a world you haven’t visited yet.', 5),
  ('home', 'aboutCard2', 'There’s always more to discover', 'Find films and series that stay with you.', 6),
  ('home', 'aboutCard3', 'Keep the stories that matter', 'Build a collection that feels like your own.', 7)
on conflict (page_slug, section_key) do nothing;
