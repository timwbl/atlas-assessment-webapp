-- After semester-billing.sql, profile-membership.sql and plus-grants.sql.
-- The ledger is independent of the auth.users lifecycle. Deleting an account
-- must never replenish the 50 lifetime sales. No client access to either table.
begin;
create table if not exists public.atlas_xmas27 (
  attempt uuid primary key default gen_random_uuid(),
  account uuid not null, live boolean not null,
  slot smallint not null,
  state text not null default 'creating' check (state in
    ('creating','open','processing','paid','refunded','released','reversing','reversed')),
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  session_id text unique, intent text unique, paid_at timestamptz,
  refunded integer not null default 0 check (refunded between 0 and 400),
  check (state not in ('paid','refunded') or
    (session_id is not null and intent is not null and paid_at is not null
      and paid_at >= '2026-12-23 22:23+01' and paid_at < '2027-01-01 00:00+01'))
);
-- CREATE TABLE IF NOT EXISTS alone would leave the previous limit in place.
-- Validate existing rows in the same transaction, without deleting any orders.
alter table public.atlas_xmas27
  drop constraint if exists atlas_xmas27_slot_check,
  add constraint atlas_xmas27_slot_check check (slot between 1 and 50);
create unique index if not exists xmas27_capacity on public.atlas_xmas27(live,slot)
  where state not in ('released','reversed');
create unique index if not exists xmas27_one_per_account on public.atlas_xmas27(live,account)
  where state not in ('released','reversed');

create table if not exists public.atlas_xmas27_prompts (
  account uuid references auth.users on delete cascade, live boolean,
  days date[] not null default '{}' check (cardinality(days) <= 3),
  lease uuid, until_at timestamptz, confirmed uuid,
  primary key (account,live)
);
alter table public.atlas_xmas27 enable row level security;
alter table public.atlas_xmas27_prompts enable row level security;
revoke all on public.atlas_xmas27, public.atlas_xmas27_prompts from public,anon,authenticated,service_role;

-- Notify the buyer's other devices without exposing the ledger to Realtime.
create table if not exists public.atlas_xmas27_changes (
  account uuid not null,
  live boolean not null,
  revision uuid not null default gen_random_uuid(),
  primary key(account,live)
);
alter table public.atlas_xmas27_changes enable row level security;
revoke all on public.atlas_xmas27_changes from public, anon, authenticated;
grant select on public.atlas_xmas27_changes to authenticated;
drop policy if exists xmas27_own_change on public.atlas_xmas27_changes;
create policy xmas27_own_change on public.atlas_xmas27_changes for select to authenticated
  using ((select auth.uid())=account or account='00000000-0000-0000-0000-000000000000');
do $$
begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime' and not puballtables)
    and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime'
      and schemaname='public' and tablename='atlas_xmas27_changes') then
    alter publication supabase_realtime add table public.atlas_xmas27_changes;
  end if;
end $$;

-- Also signal sold out if the limit is already reached when upgrading.
insert into public.atlas_xmas27_changes(account,live)
  select '00000000-0000-0000-0000-000000000000',live from public.atlas_xmas27
  where state in ('paid','refunded') group by live having count(*)=50
  on conflict do nothing;

-- This RPC is callable only by the billing server. Never forward browser JSON.
create or replace function public.atlas_xmas27_run(
  op text, production boolean, uid uuid default null, args jsonb default '{}'
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  item public.atlas_xmas27%rowtype;
  prompt public.atlas_xmas27_prompts%rowtype;
  moment timestamptz;
  deadline constant timestamptz := '2027-01-01 00:00+01';
  today date;
  sale_limit constant integer := 50;
  free_slot smallint;
  eligible boolean;
  may_show boolean;
  stamp timestamptz;
  amount_returned integer;
  target text;
begin
  -- Serialise all capacity/entitlement writes. The partial indexes also
  -- enforce the limit independently of counts and transaction isolation.
  if op in ('reserve','bind','settle','release','processing','reverse','reversed') then
    perform pg_advisory_xact_lock(271224,production::int);
  elsif op in ('claim','seen','yield') then
    perform pg_advisory_xact_lock(271225,hashtext(uid::text));
  end if;
  moment := clock_timestamp();
  today := (moment at time zone 'Europe/Zurich')::date;
  if op='admin' then
    if not exists (select 1 from public.profiles where id=uid and role='admin') then return null; end if;
    return (select jsonb_build_object(
      'sold',count(*) filter(where state in ('paid','refunded')),
      'reserved',count(*) filter(where state not in ('paid','refunded')),
      'remaining',sale_limit-count(*),
      'gross',400*count(*) filter(where state in ('paid','refunded')),
      'refunds',coalesce(sum(refunded) filter(where state in ('paid','refunded')),0)
    ) from public.atlas_xmas27 where live=production and state not in ('released','reversed'));
  elsif op='sweep' then
    return (select coalesce(jsonb_agg(to_jsonb(x)),'[]') from public.atlas_xmas27 x
      where live=production and state in ('creating','open','processing','reversing')
      and (expires_at <= moment or moment >= deadline or state='reversing' or
        not exists(select 1 from public.profiles p where p.id=x.account and p.role='student'
          and not p.close_circle and not p.atlas_plus_free and p.study_year in (1,2))));
  elsif op in ('read','bind','settle','release','processing','reverse','reversed') then
    select * into item from public.atlas_xmas27
      where live=production and attempt=(args->>'attempt')::uuid;
    if not found or (uid is not null and item.account<>uid) then return null; end if;
    if op='read' then return to_jsonb(item); end if;
    if op='bind' and item.state='creating' and args->>'session' is not null and moment<deadline
       and moment<item.expires_at then
      update public.atlas_xmas27 set state='open',session_id=args->>'session'
        where attempt=item.attempt returning * into item;
      return to_jsonb(item);
    end if;
    if op='release' and item.state='creating' and item.session_id is null
       and moment >= item.expires_at then
      -- No URL is issued until bind commits. Never recycle before absolute expiry.
      update public.atlas_xmas27 set state='released' where attempt=item.attempt returning * into item;
      return to_jsonb(item);
    end if;
    if item.session_id is null or item.session_id is distinct from args->>'session' then return null; end if;
    if op='bind' then return to_jsonb(item); end if;
    if op in ('release','processing') and item.state in ('open','processing') then
      update public.atlas_xmas27 set state=case when op='release' then 'released' else 'processing' end
        where attempt=item.attempt returning * into item;
    elsif op in ('settle','reverse','reversed') then
      if args->>'intent' is null or (item.intent is not null and item.intent<>args->>'intent') then return null; end if;
      if item.state in ('released','reversed') then return to_jsonb(item); end if;
      stamp := coalesce(item.paid_at,to_timestamp((args->>'paidAt')::bigint));
      amount_returned := greatest(item.refunded,(args->>'refunded')::int);
      if op='settle' and item.state not in ('reversing','refunded') and stamp>=item.created_at - interval '1 second'
         and stamp<deadline and exists (select 1 from auth.users u join public.profiles p on p.id=u.id
           where u.id=item.account and (item.state='paid' or (p.role='student' and not p.close_circle
             and not p.atlas_plus_free and p.study_year in (1,2)
             and u.raw_user_meta_data #>> '{atlas_study_settings,studyYear}'='year'||p.study_year))) then
        target := case when amount_returned=400 then 'refunded' else 'paid' end;
        -- Standard FS rights, including August overlap. No HS or quota write.
        insert into public.atlas_semester_orders as o
          (user_id,semester_id,livemode,attempt_id,checkout_expires_at,stripe_session_id,stripe_payment_intent_id,status)
        values (item.account,'FS2027',production,item.attempt,item.expires_at,item.session_id,args->>'intent',target)
        on conflict (user_id,semester_id,livemode) do update set status=excluded.status
          where o.attempt_id=excluded.attempt_id and o.stripe_payment_intent_id=excluded.stripe_payment_intent_id
            and o.status<>'refunded';
        if not found then target := 'reversing'; end if;
      elsif item.state in ('paid','refunded') then
        return to_jsonb(item);
      else
        target := case when op='reversed' and amount_returned=400 then 'reversed' else 'reversing' end;
      end if;
      if target in ('paid','refunded') and item.state<>target then
        insert into public.atlas_xmas27_changes(account,live) values(item.account,production)
          on conflict(account,live) do update set revision=gen_random_uuid();
      end if;
      update public.atlas_xmas27 set state=target, intent=args->>'intent', paid_at=stamp,
        refunded=amount_returned where attempt=item.attempt returning * into item;
      if target in ('paid','refunded') and
          (select count(*) from public.atlas_xmas27 where live=production and state in ('paid','refunded'))=sale_limit then
        -- The all-zero key sends one non-identifying sold-out notification.
        insert into public.atlas_xmas27_changes(account,live)
          values('00000000-0000-0000-0000-000000000000',production) on conflict do nothing;
      end if;
    end if;
    return to_jsonb(item);
  end if;

  select * into item from public.atlas_xmas27 where live=production and account=uid
    and state not in ('released','reversed');
  select * into prompt from public.atlas_xmas27_prompts where live=production and account=uid;
  if op='seen' or op='yield' then
    if prompt.confirmed=(args->>'lease')::uuid then return 'true'; end if;
    if prompt.lease is null or prompt.lease is distinct from (args->>'lease')::uuid then return 'false'; end if;
    if op='seen' and (prompt.until_at<=moment or today=any(prompt.days) or cardinality(prompt.days)>=3
        or moment>=deadline) then return 'false'; end if;
    update public.atlas_xmas27_prompts set lease=null,until_at=null,
      confirmed=case when op='seen' then prompt.lease else confirmed end,
      days=case when op='seen' then array_append(days,today) else days end
      where live=production and account=uid;
    return 'true';
  end if;
  select n into free_slot from generate_series(1,sale_limit) n where not exists (
    select 1 from public.atlas_xmas27 where live=production and slot=n and state not in ('released','reversed')
  ) order by n limit 1;
  eligible := moment >= '2026-12-23 22:23+01' and moment<deadline and
    exists (select 1 from public.profiles p join auth.users u on u.id=p.id
      where p.id=uid and p.role='student' and p.close_circle=false and p.atlas_plus_free=false
        and p.study_year in (1,2) and u.email_confirmed_at is not null
        and u.raw_user_meta_data #>> '{atlas_study_settings,studyYear}'='year'||p.study_year)
    and not exists(select 1 from public.atlas_semester_orders where user_id=uid
      and semester_id='FS2027' and livemode=production)
    and (item.state in ('creating','open') or (item.attempt is null and free_slot is not null));
  may_show := coalesce(eligible,false) and (prompt.account is null or
    (cardinality(prompt.days)<3 and not today=any(prompt.days)
      and (prompt.lease is null or prompt.until_at<=moment)));
  if op='status' then
    return jsonb_build_object('eligible',coalesce(eligible,false),'automatic',may_show,'order',to_jsonb(item),
      'closed',exists(select 1 from public.atlas_xmas27_changes where live=production
        and account='00000000-0000-0000-0000-000000000000'),
      'now',floor(extract(epoch from moment)*1000));
  end if;
  if eligible is not true then return null; end if;
  if op='claim' and may_show then
    insert into public.atlas_xmas27_prompts(account,live,lease,until_at)
      values(uid,production,gen_random_uuid(),moment+interval '30 seconds')
      on conflict(account,live) do update set lease=excluded.lease,until_at=excluded.until_at
      returning * into prompt;
    return to_jsonb(prompt.lease);
  elsif op='reserve' then
    if item.attempt is null then
      insert into public.atlas_xmas27(account,live,slot,expires_at)
        values(uid,production,free_slot,date_trunc('second',case
          when deadline-moment < interval '32 minutes' then moment+interval '35 minutes'
          else least(deadline,moment+interval '35 minutes') end))
        returning * into item;
    end if;
    return to_jsonb(item);
  end if;
  return null;
end;
$$;
revoke all on function public.atlas_xmas27_run(text,boolean,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.atlas_xmas27_run(text,boolean,uuid,jsonb) to service_role;
commit;
