-- CashFlow v2. Apply once to an existing v1 database. Keep cashflow_private out of Exposed schemas.
begin;
create schema cashflow_private;
revoke all on schema cashflow_private from public, anon, authenticated;
grant usage on schema cashflow_private to authenticated;

-- Moving the functions preserves their owners, bodies and existing trigger bindings.
alter function public.cf_audit() set schema cashflow_private;
alter function public.cash_write(uuid,text,jsonb,bigint) set schema cashflow_private;
revoke all on function cashflow_private.cf_audit(),
  cashflow_private.cash_write(uuid,text,jsonb,bigint) from public, anon, authenticated;
grant execute on function cashflow_private.cash_write(uuid,text,jsonb,bigint) to authenticated;

-- The Data API keeps its existing signature. The private function enforces
-- auth.uid(), ownership, revision checks and validation on every write.
create function public.cash_write(b uuid, op text, p jsonb, expected bigint)
returns uuid language sql volatile security invoker set search_path = '' as $$
  select cashflow_private.cash_write(b, op, p, expected)
$$;
revoke all on function public.cash_write(uuid,text,jsonb,bigint) from public, anon, authenticated;
grant execute on function public.cash_write(uuid,text,jsonb,bigint) to authenticated;

-- Supabase projects can have default sequence privileges independent of table grants.
revoke all on sequence public.categories_position_seq from public, anon, authenticated;
notify pgrst, 'reload schema';
commit;
