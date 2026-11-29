-- Lets a signed-in user permanently delete their own account.
-- Their folders, notes and profile are removed too (ON DELETE CASCADE).
create or replace function public.delete_user()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from auth.users where id = (select auth.uid());
$$;

revoke all on function public.delete_user() from public, anon;
grant execute on function public.delete_user() to authenticated;
