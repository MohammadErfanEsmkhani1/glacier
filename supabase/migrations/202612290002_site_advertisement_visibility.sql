-- Global advertisement visibility switch.
-- Defaults to enabled so the existing reserved ad placements remain visible
-- until an administrator explicitly turns them off.
alter table public.site_settings
  add column if not exists ads_enabled boolean not null default true;

notify pgrst, 'reload schema';
