import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { database, uid, second } from './db'
test('read-only clients keep reports and regain edits after manual payment', async () => {
  const { db, rpc } = await database('supabase/migrations/001_cashflow.sql')
  try {
    const migration = (name: string) =>
      db.exec(readFileSync('supabase/migrations/' + name + '.sql', 'utf8'))
    await db.exec('reset role')
    await migration('002_private_functions')
    await db.exec('set role authenticated')
    const setup = { name: 'Shop', zone: 'UTC', currency: 'USD' }
    const b = await rpc('cash_write', { op: 'create', p: setup })
    const [c] = (await rpc('cash_read', { op: 'categories', b })) as { id: string; direction: string }[]
    const id = crypto.randomUUID()
    await rpc('cash_write', {
      b,
      op: 'new',
      expected: 0,
      p: { id, day: '2024-10-01', amount: 9, category: c.id, direction: c.direction },
    })
    await db.exec('reset role')
    await migration('003_client_access')
    type Directory = { total: number; count: number; rows: { id: string; version: string }[] }
    const admin = async <T = Directory>(command: string, p: object = {}) =>
      (
        await db.query<{ v: T }>('select public.admin_accounts($1,$2,$3) v', [
          second,
          command,
          JSON.stringify(p),
        ])
      ).rows[0].v
    await db.exec('set role anon')
    await assert.rejects(admin('list'), /permission denied/)
    await db.exec('set role authenticated')
    await assert.rejects(admin('list'), /permission denied/)
    await assert.rejects(db.exec('select * from cashflow_private.access_events'), /permission denied/)
    await db.exec('set role service_role')
    const list = await admin('list', { search: 'shop' })
    assert.equal(list.total, 1)
    assert.equal(list.rows[0].id, uid)
    await assert.rejects(admin('restrict', { client: second, version: '0' }), /invalid_client/)
    await admin('restrict', { client: uid, version: '0', note: 'Due' })
    await assert.rejects(admin('paid', { client: uid, version: '0' }), /conflict/)
    const restricted = await admin('list', { status: 'restricted' })
    assert.equal(restricted.count, 1)
    await db.exec('set role authenticated')
    const home = () => rpc('cash_read', { op: 'home' }) as Promise<{ read_only?: boolean }>
    assert.equal((await home()).read_only, true)
    for (const op of ['list', 'report'])
      assert.equal(((await rpc('cash_read', { b, op })) as { net: string }).net, '9.00')
    for (const op of [
      'create',
      'new',
      'edit',
      'delete',
      'restore',
      'category',
      'archive',
      'move',
      'remove',
      'settings',
    ]) {
      await assert.rejects(rpc('cash_write', { op, b, p: { id }, expected: 1 }), /read_only/)
    }
    await assert.rejects(
      db.query("select cashflow_private.write_core($1,'delete',$2,1)", [b, JSON.stringify({ id })]),
      /permission denied/,
    )
    await assert.rejects(db.exec('delete from transactions'), /permission denied/)
    await db.exec('set role service_role')
    await admin('paid', { client: uid, version: restricted.rows[0].version, note: 'Verified manually' })
    assert.deepEqual(
      (await admin<{ action: string }[]>('history', { client: uid })).map(
        (x: { action: string }) => x.action,
      ),
      ['paid', 'restrict'],
    )
    await db.exec('set role authenticated')
    assert.ok(!(await home()).read_only)
    await rpc('cash_write', { op: 'delete', b, expected: 1, p: { id } })
  } finally {
    await db.close()
  }
})
