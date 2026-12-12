begin;

create table if not exists public.atlas_semester_orders (
  user_id uuid not null references auth.users(id) on delete cascade,
  semester_id text not null check (semester_id ~ '^(HS|FS)[0-9]{4}$'),
  livemode boolean not null,
  attempt_id uuid not null default gen_random_uuid(),
  checkout_expires_at timestamptz not null,
  stripe_session_id text,
  stripe_payment_intent_id text,
  status text not null default 'pending' check (status in ('pending', 'paid', 'refunded')),
  primary key (user_id, semester_id, livemode),
  unique (attempt_id),
  unique (stripe_session_id),
  unique (stripe_payment_intent_id)
);

alter table public.atlas_semester_orders enable row level security;
revoke all on public.atlas_semester_orders from public, anon, authenticated;
grant select (user_id, semester_id, livemode, status) on public.atlas_semester_orders to authenticated;
grant select, insert, update on public.atlas_semester_orders to service_role;

drop policy if exists atlas_semester_orders_select_own on public.atlas_semester_orders;
create policy atlas_semester_orders_select_own on public.atlas_semester_orders
  for select to authenticated using ((select auth.uid()) = user_id);

commit;

begin;

-- The setting is absent or off until launch. Existing Storage policies still apply.
create or replace function public.atlas_can_read_semester_downloads()
returns boolean language sql stable security definer set search_path = ''
as $$
  with config as (
    select value ->> 'mode' as mode from public.app_settings where key = 'semester_download_access'
  ), local_date as (
    select extract(year from now() at time zone 'Europe/Zurich')::integer as year,
           extract(month from now() at time zone 'Europe/Zurich')::integer as month
  )
  select not exists (select from config where mode in ('test', 'live'))
    or exists (
      select from public.profiles p
      where p.id = (select auth.uid()) and (p.close_circle or p.role = 'admin')
    )
    or exists (
      select from public.atlas_semester_orders o cross join local_date d cross join config c
      where o.user_id = (select auth.uid()) and o.status = 'paid'
        and c.mode in ('test', 'live') and o.livemode = (c.mode = 'live')
        and (o.semester_id = case when d.month = 1 then 'HS' || (d.year - 1)
                                  when d.month < 8 then 'FS' || d.year
                                  else 'HS' || d.year end
             or (d.month = 8 and o.semester_id = 'FS' || d.year))
    );
$$;

revoke all on function public.atlas_can_read_semester_downloads() from public;
grant execute on function public.atlas_can_read_semester_downloads() to anon, authenticated;

drop policy if exists atlas_semester_download_access on public.summary_downloads;
create policy atlas_semester_download_access on public.summary_downloads
  as restrictive for select to anon, authenticated
  using ((select public.atlas_can_read_semester_downloads()));

drop policy if exists atlas_semester_storage_access on storage.objects;
create policy atlas_semester_storage_access on storage.objects
  as restrictive for select to anon, authenticated
  using (bucket_id <> 'summary-downloads' or (select public.atlas_can_read_semester_downloads()));

commit;
