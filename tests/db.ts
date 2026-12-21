import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
export const uid = '00000000-0000-4000-8000-000000000001'
export const second = uid.slice(0, -1) + '2'
export async function database(schema = 'supabase/setup.sql') {
  const db = new PGlite()
  await db.exec(`create role service_role;create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb,deleted_at timestamptz,created_at timestamptz default now(),last_sign_in_at timestamptz);
 insert into auth.users(id) values('${uid}'),('${second}');update auth.users set email=id::text||'@example.test';create function auth.uid() returns uuid language sql as $$select current_setting('app.uid')::uuid$$;
 grant usage on schema auth to authenticated;set app.uid='${uid}';`)
  await db.exec(readFileSync(schema, 'utf8'))
  await db.exec('set role authenticated')
  const rpc = async (name: string, args: Record<string, unknown>) => {
    const params = name === 'cash_write' ? ['b', 'op', 'p', 'expected'] : ['b', 'op', 'p']
    const { rows } = await db.query<{ value: unknown }>(
      `select ${name === 'cash_write' ? 'cash_write' : 'cash_read'}(${params.map((_, i) => '$' + (i + 1)).join(',')}) value`,
      params.map((k) => (k === 'p' ? JSON.stringify(args.p ?? {}) : (args[k] ?? null))),
    )
    return rows[0].value
  }
  return { db, rpc }
}
