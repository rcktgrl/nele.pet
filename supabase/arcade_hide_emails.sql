-- Run once in the Supabase SQL editor.
-- arcade_auth_setup.sql made arcade_profiles (which has an email column) readable by anyone holding the public key.
-- This limits each player to their own row and publishes just id + username for the new arcade server.
-- It does not remove arcade_resolve_login_email (username login needs it); that goes away with the old login.
begin;

drop policy if exists "profiles are publicly readable" on public.arcade_profiles;
drop policy if exists "user can read own profile" on public.arcade_profiles;
create policy "user can read own profile" on public.arcade_profiles for select using (auth.uid() = id);

create or replace view public.arcade_names as select id, username from public.arcade_profiles;
revoke all on public.arcade_names from anon, authenticated;
grant select on public.arcade_names to anon, authenticated;

commit;
