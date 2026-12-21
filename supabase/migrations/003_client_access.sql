-- CashFlow v3. Apply once after 002. Keep cashflow_private out of exposed schemas.
begin;

-- Absence of an event means active. Identity order is authoritative, even
-- when concurrent requests start before acquiring the account lock.
create table cashflow_private.access_events (
  id bigint generated always as identity primary key,
  client uuid not null references auth.users(id) on delete cascade,
  actor uuid not null,
  action text not null check (action in ('restrict','activate','paid')),
  note text not null default '' check (length(note) <= 240),
  recorded_at timestamptz not null default clock_timestamp()
);
create index access_history on cashflow_private.access_events(client,id desc);
alter table cashflow_private.access_events enable row level security;
revoke all on cashflow_private.access_events from public,anon,authenticated,service_role;
revoke all on sequence cashflow_private.access_events_id_seq from public,anon,authenticated,service_role;

create function cashflow_private.read_only() returns boolean
language sql stable security definer set search_path='' as $$
  select coalesce((select action='restrict' from cashflow_private.access_events
    where client=auth.uid() order by id desc limit 1),false)
$$;
revoke all on function cashflow_private.read_only() from public,anon,authenticated;
grant execute on function cashflow_private.read_only() to authenticated;

-- Preserve the original owner and revision checks. Only the checked write
-- function's owner can invoke the implementation directly.
alter function cashflow_private.cash_write(uuid,text,jsonb,bigint) rename to write_core;
revoke all on function cashflow_private.write_core(uuid,text,jsonb,bigint) from public,anon,authenticated,service_role;
create function cashflow_private.cash_write(b uuid,op text,p jsonb,expected bigint)
returns uuid language plpgsql volatile security definer set search_path='' as $$
declare who uuid := auth.uid();
begin
  if who is null then raise exception 'denied'; end if;
  perform pg_advisory_xact_lock(hashtextextended(who::text,0));
  if cashflow_private.read_only() then raise exception 'read_only'; end if;
  return cashflow_private.write_core(b,op,p,expected);
end $$;
revoke all on function cashflow_private.cash_write(uuid,text,jsonb,bigint) from public,anon,authenticated;
grant execute on function cashflow_private.cash_write(uuid,text,jsonb,bigint) to authenticated;
create or replace function public.cash_write(b uuid, op text, p jsonb, expected bigint)
returns uuid language sql volatile security invoker set search_path='' as $$
  select cashflow_private.cash_write(b,op,p,expected)
$$;

-- Reads run as the client, under the same RLS policies as before.
alter function public.cash_read(uuid,text,jsonb) set schema cashflow_private;
create function public.cash_read(b uuid, op text, p jsonb default '{}')
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare result jsonb;
begin
  result := cashflow_private.cash_read(b,op,p);
  if op='home' and cashflow_private.read_only() then
    if result is null and b is not null then return null; end if;
    return coalesce(result,'{}'::jsonb) || '{"read_only":true}'::jsonb;
  end if;
  return result;
end $$;
revoke all on function public.cash_read(uuid,text,jsonb), public.cash_write(uuid,text,jsonb,bigint) from public,anon,authenticated;
grant execute on function public.cash_read(uuid,text,jsonb), public.cash_write(uuid,text,jsonb,bigint) to authenticated;

-- Server only. The administrator UUID is supplied by the verified server session.
create function cashflow_private.admin_accounts(actor_id uuid, command text, params jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  target uuid := (params->>'client')::uuid;
  needle text := lower(left(trim(coalesce(params->>'search','')),120));
  mode text := coalesce(params->>'status','all');
  page_no integer := greatest(0,least(coalesce((params->>'page')::int,0),1000000));
  last_event cashflow_private.access_events;
  output jsonb;
begin
  if not exists(select from auth.users where id=actor_id and deleted_at is null) then
    raise exception 'denied';
  end if;
  if command='list' then
    with clients as (
      select u.id,u.email, left(u.raw_user_meta_data->>'display_name',80) as name,
        u.created_at,u.last_sign_in_at,b.name as business,
        coalesce(ev.action='restrict',false) as read_only,coalesce(ev.id::text,'0') as version,
        ev.recorded_at as changed_at,ev.action
      from auth.users u left join public.businesses b on b.created_by=u.id
      left join lateral (
        select id,action,recorded_at from cashflow_private.access_events
        where client=u.id order by id desc limit 1
      ) ev on true
      where u.deleted_at is null and u.id<>actor_id and u.email is not null
    ), matches as (
      select * from clients where
        (mode='all' or (mode='active' and not read_only) or (mode='restricted' and read_only))
        and (needle='' or strpos(lower(concat_ws(' ',email,name,business)),needle)>0)
    )
    select jsonb_build_object(
      'total',(select count(*) from clients),
      'restricted',(select count(*) from clients where read_only),
      'count',(select count(*) from matches),
      'rows',coalesce((select jsonb_agg(r) from (select * from matches
        order by created_at desc,id limit 25 offset page_no*25) r),'[]'::jsonb)
    ) into output;
    return output;
  end if;
  if target is null or target=actor_id or not exists(
    select from auth.users where id=target and deleted_at is null and email is not null
  ) then raise exception 'invalid_client'; end if;
  if command='history' then
    select coalesce(jsonb_agg(r),'[]'::jsonb) into output from (
      select action,note,recorded_at from cashflow_private.access_events
      where client=target order by id desc limit 30
    ) r;
    return output;
  end if;
  if command is null or command not in ('restrict','activate','paid') then raise exception 'invalid'; end if;
  perform pg_advisory_xact_lock(hashtextextended(target::text,0));
  select * into last_event from cashflow_private.access_events where client=target order by id desc limit 1;
  if coalesce(last_event.id::text,'0') is distinct from params->>'version'
     or (command='restrict' and last_event.action='restrict')
     or (command='activate' and last_event.action is distinct from 'restrict')
  then raise exception 'conflict'; end if;
  insert into cashflow_private.access_events(client,actor,action,note)
    values(target,actor_id,command,trim(coalesce(params->>'note','')));
  return jsonb_build_object('read_only',command='restrict');
end $$;
create function public.admin_accounts(actor_id uuid, command text, params jsonb)
returns jsonb language sql volatile security invoker set search_path='' as $$
  select cashflow_private.admin_accounts(actor_id,command,params)
$$;
revoke all on function public.admin_accounts(uuid,text,jsonb),cashflow_private.admin_accounts(uuid,text,jsonb)
  from public,anon,authenticated;
grant usage on schema public,cashflow_private to service_role;
grant execute on function public.admin_accounts(uuid,text,jsonb),cashflow_private.admin_accounts(uuid,text,jsonb)
  to service_role;
notify pgrst, 'reload schema';
commit;
