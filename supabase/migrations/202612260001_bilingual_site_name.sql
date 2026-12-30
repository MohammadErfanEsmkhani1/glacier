-- Add an optional Persian website name.
-- English remains the default name and is used as the Persian fallback.
alter table public.site_settings
  add column if not exists site_name_fa text;
