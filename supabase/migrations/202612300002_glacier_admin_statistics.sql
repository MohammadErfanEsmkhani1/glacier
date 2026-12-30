-- Secure administrator-only counts for Glacier's catalogue and signed-in accounts.
-- Run this migration in the Supabase SQL Editor.

create or replace function public.get_glacier_admin_statistics()
returns table (
  catalogue_title_count bigint,
  signed_in_account_count bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select count(*) from public.titles)::bigint as catalogue_title_count,
    (select count(*) from auth.users where last_sign_in_at is not null)::bigint as signed_in_account_count
  where public.is_glacier_admin();
$$;

revoke all on function public.get_glacier_admin_statistics() from public, anon;
grant execute on function public.get_glacier_admin_statistics() to authenticated;
