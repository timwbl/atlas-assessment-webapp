-- Apply before admin-insights.sql. Grants are independent of paid orders and Close Circle.
begin;
alter table public.profiles add column if not exists atlas_plus_free boolean not null default false;

-- Keep profile self-service, but never let a member set this grant through a profile update.
create or replace function public.guard_atlas_plus_free()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if not new.atlas_plus_free then return new; end if;
  elsif new.atlas_plus_free is not distinct from old.atlas_plus_free then
    return new;
  end if;
  if auth.uid() is null then
    if current_user in ('postgres', 'supabase_admin', 'service_role') then return new; end if;
  elsif public.is_admin(auth.uid()) then
    return new;
  end if;
  raise insufficient_privilege using message = 'Admin account required';
end;
$$;

create or replace trigger guard_atlas_plus_free
before insert or update on public.profiles
for each row execute function public.guard_atlas_plus_free();
commit;
