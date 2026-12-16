-- One private thank-you at a time. Dismissal removes the text, including the amount.
begin;
create table if not exists public.atlas_profile_thanks (
  recipient_id uuid primary key references auth.users(id) on delete cascade,
  id uuid not null unique default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 1 and 100),
  body text not null check (char_length(trim(body)) between 1 and 1600)
);
alter table public.atlas_profile_thanks enable row level security;
revoke all on public.atlas_profile_thanks from public, anon, authenticated;
grant select, delete on public.atlas_profile_thanks to authenticated;
drop policy if exists atlas_thanks_read_own on public.atlas_profile_thanks;
create policy atlas_thanks_read_own on public.atlas_profile_thanks for select to authenticated
  using (recipient_id = (select auth.uid()));
drop policy if exists atlas_thanks_dismiss_own on public.atlas_profile_thanks;
create policy atlas_thanks_dismiss_own on public.atlas_profile_thanks for delete to authenticated
  using (recipient_id = (select auth.uid()));

-- Recheck both account and verified email, even if an admin has a stale tab.
create or replace function public.atlas_post_thanks(recipient uuid, expected_email text, heading text, message_body text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if public.is_admin(auth.uid()) is not true then
    raise insufficient_privilege using message='Admin account required';
  end if;
  insert into public.atlas_profile_thanks(recipient_id,title,body)
    select u.id, trim(heading), trim(message_body) from auth.users u
    where u.id=recipient and u.email_confirmed_at is not null
      and lower(u.email)=lower(trim(expected_email)) and trim(expected_email)<>'';
  if not found then raise exception 'Verified account required'; end if;
end;
$$;
revoke all on function public.atlas_post_thanks(uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.atlas_post_thanks(uuid,text,text,text) to authenticated;
commit;
