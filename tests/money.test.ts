import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { database, second } from './db'
import type { Report, Category } from '../src/model'
const sql = (path: string) => readFileSync(path, 'utf8').replaceAll('\r\n', '\n')
const v1 = 'supabase/migrations/001_cashflow.sql'
const upgrade = sql('supabase/migrations/002_private_functions.sql')
test('consolidated setup runs all migrations in one transaction', () => {
  const base = sql(v1)
    .replace('CashFlow v1.', 'CashFlow v3.')
    .trimEnd()
    .replace(/commit;$/, '')
  const v2 = upgrade.slice(upgrade.indexOf('create schema'), upgrade.indexOf('notify pgrst'))
  const v3 = sql('supabase/migrations/003_client_access.sql').split('begin;\n')[1]
  assert.equal(sql('supabase/setup.sql'), base + '\n' + v2 + v3)
})

test('upgrading a populated v1 preserves the ledger, audit triggers and client permissions', async () => {
  const { db, rpc } = await database(v1)
  try {
    const b = await rpc('cash_write', {
      op: 'create',
      p: { name: 'Shop', currency: 'USD', zone: 'UTC' },
    })
    const categories = (await rpc('cash_read', { op: 'categories', b })) as Category[]
    const id = crypto.randomUUID()
    const category = categories.find((c) => c.direction === 'credit')!.id
    await rpc('cash_write', {
      b,
      op: 'new',
      expected: 0,
      p: { id, category, day: '2024-03-01', direction: 'credit', amount: '42.11' },
    })
    await db.exec('reset role; grant all on sequence categories_position_seq to authenticated,anon')
    await db.exec(upgrade)
    await db.exec('set role authenticated')
    assert.equal(((await rpc('cash_read', { b, op: 'report' })) as Report).net, '42.11')
    await rpc('cash_write', { b, op: 'delete', expected: 1, p: { id } })
    const audit = await db.query<{ action: string }>(
      'select action from audit_logs where record_id=$1 order by created_at',
      [id],
    )
    assert.deepEqual(audit.rows.map((r) => r.action).sort(), [
      'transactions INSERT',
      'transactions UPDATE',
    ])
    await rpc('cash_write', { b, op: 'restore', expected: 2, p: { id } })
    assert.equal(((await rpc('cash_read', { b, op: 'report' })) as Report).net, '42.11')
    const permissions = await db.query(`select
      has_function_privilege('anon','public.cash_write(uuid,text,jsonb,bigint)','execute') as anon_write,
      has_function_privilege('anon','public.cash_read(uuid,text,jsonb)','execute') as anon_read,
      has_schema_privilege('anon','cashflow_private','usage') as anon_private,
      has_function_privilege('authenticated','cashflow_private.cf_audit()','execute') as client_audit,
      has_sequence_privilege('authenticated','public.categories_position_seq','update') as client_position,
      has_sequence_privilege('anon','public.categories_position_seq','usage') as anon_position,
      exists (select 1 from pg_proc where pronamespace='public'::regnamespace and prosecdef) as exposed_definer`)
    assert.deepEqual(permissions.rows[0], {
      anon_write: false,
      anon_read: false,
      anon_private: false,
      client_audit: false,
      client_position: false,
      anon_position: false,
      exposed_definer: false,
    })
  } finally {
    await db.close()
  }
})

test('cashbook', async (t) => {
  const { db, rpc } = await database()
  const setup = { name: 'Shop', zone: 'Asia/Beirut', currency: 'USD' }
  const b = await rpc('cash_write', { op: 'create', p: setup })
  let expected = 0
  async function write(op: string, p: object) {
    const result = await rpc('cash_write', { b, op, p, expected })
    expected++
    return result
  }
  const read = async (op = 'report', p = {}) => (await rpc('cash_read', { b, op, p })) as Report
  const categories = (await rpc('cash_read', { b, op: 'categories' })) as Category[]
  const day = '2024-12-31'
  const tx = (name: string, amount: number, date = day) => {
    const cat = categories.find((c) => c.name === name)!
    return { id: crypto.randomUUID(), day: date, direction: cat.direction, amount, category: cat.id }
  }
  const sales = tx('Daily Revenue', 500)
  await t.test('empty and negative', async () => {
    assert.equal((await read()).n, 0)
    await write('new', tx('Inventory', 100))
    assert.equal(+(await read()).net, -100)
  })
  await t.test('five ordinary debits and one credit', async () => {
    await write('new', sales)
    await assert.rejects(write('new', sales))
    await assert.rejects(rpc('cash_write', { b, op: 'new', expected: 0, p: tx('Personal', 7) }))
    await write('new', tx('Family', 50))
    await write('new', tx('Personal', 30))
    await write('new', tx('Electricity', 20))
    const id = await write('category', {
      name: 'Water Bottle',
      direction: 'debit',
      icon: 'Coffee',
      color: '#ccddff',
    })
    await write('new', { ...tx('Water', 1), category: id })
    for (const op of ['list', 'report']) {
      const x = await read(op)
      assert.deepEqual([+x.credit, +x.debit, +x.net, x.n], [500, 201, 299, 6])
    }
    assert.equal(+(await read('report', { direction: 'debit' })).net, -201)
    assert.equal(+(await read('report', { category: id })).net, -1)
  })
  await t.test('precision, year boundary, edit, trash, restore', async () => {
    const a = tx('Personal', 0.11, '2025-01-01')
    await assert.rejects(write('new', { ...a, amount: 0.111 }))
    await write('new', a)
    await write('edit', { ...a, amount: 0.21 })
    assert.equal(+(await read('report', { start: a.day })).debit, 0.21)
    assert.equal((await read('report', { group: 'year' })).groups.length, 2)
    await write('delete', a)
    assert.equal((await read('list', { trash: true })).n, 1)
    await write('restore', a)
    assert.equal(+(await read()).net, 298.79)
    await assert.rejects(write('settings', { ...setup, currency: 'EUR', week: 1 }))
  })
  await t.test('dashboard returns only matching activity and the equivalent prior period', async () => {
    const dash = (await read('report', {
      start: '2025-01-01',
      end: '2025-01-01',
      recent: true,
    })) as Report & { previous: Report }
    assert.equal(dash.previous.net, '299.00')
    assert.equal(dash.rows.length, 1)
    assert.equal(dash.net, '-0.21')
    const filtered = (await read('report', {
      start: '2025-01-01',
      end: '2025-01-01',
      direction: 'credit',
      recent: true,
    })) as Report & { previous: Report }
    assert.equal(filtered.n, 0)
    assert.equal(filtered.previous.credit, '500.00')
    assert.equal(filtered.rows.length, 0)
    assert.equal((await read('report', { recent: true })).rows.length, 6)
  })
  await t.test('category history, duplicate names and constraints', async () => {
    const cat = categories.find((c) => c.id === sales.category)!
    await assert.rejects(
      write('category', { ...cat, id: crypto.randomUUID(), name: cat.name.toUpperCase() }),
    )
    await assert.rejects(write('remove', cat))
    await assert.rejects(write('category', { ...cat, direction: 'debit' }))
    await write('archive', cat)
    await assert.rejects(write('new', tx('Daily Revenue', 45)))
    assert.equal(+(await read()).credit, 500)
    await write('archive', cat)
    await write('move', { ...cat, move: 'down' })
  })
  await t.test(
    'server totals span more than 1000 rows and include only the filtered page scope',
    async () => {
      await db.exec('reset role')
      await db.query(
        "insert into transactions(id,business,day,category,direction,amount,created_by) select gen_random_uuid(),$1,'2023-01-01',$2,'credit',0.11,auth.uid() from generate_series(1,1005)",
        [b, sales.category],
      )
      await db.exec('set role authenticated')
      const page = await read('list', { start: '', end: '2023-12-31', offset: 1000 })
      assert.equal(page.rows.length, 5)
      assert.equal(page.n, 1005)
      assert.equal(page.net, '110.55')
      const report = await read('report', { group: 'month', end: '2023-12-31' })
      assert.equal(report.groups[0].credit, '110.55')
      const selection = { end: '2023-12-31', limit: 500, exportRevision: expected }
      const ids = new Set<string>()
      let cursor = {}
      for (const size of [500, 500, 5]) {
        const batch = await read('list', { ...selection, ...cursor })
        assert.deepEqual(Object.keys(batch), ['rows'])
        assert.equal(batch.rows.length, size)
        for (const t of batch.rows) ids.add(t.id)
        const last = batch.rows.at(-1)!
        cursor = { afterDay: last.day, afterTime: last.created_at, afterId: last.id }
      }
      assert.equal(ids.size, 1005)
      await assert.rejects(read('list', { ...selection, exportRevision: expected - 1 }), /conflict/)
    },
  )
  await t.test('cross-business isolation and direct write restrictions', async () => {
    await assert.rejects(db.exec('delete from audit_logs'))
    await assert.rejects(db.exec('delete from transactions'))
    await assert.rejects(db.exec('update businesses set created_by=auth.uid()'), /permission denied/)
    await db.exec(`set app.uid='${second}'`)
    await assert.rejects(read())
    await assert.rejects(write('new', tx('Personal', 15)))
    for (const table of ['businesses', 'transactions', 'categories', 'audit_logs']) {
      assert.equal((await db.query(`select * from ${table}`)).rows.length, 0)
    }
    await assert.rejects(
      db.query("select cashflow_private.cash_write($1,'delete',$2,$3)", [
        b,
        JSON.stringify({ id: sales.id }),
        expected,
      ]),
      /denied/,
    )
    assert.equal(await rpc('cash_read', { op: 'home', p: { options: true } }), null)
    const b2 = await rpc('cash_write', { op: 'create', p: setup })
    await assert.rejects(rpc('cash_write', { op: 'create', p: setup }), /conflict/)
    const other = (await rpc('cash_read', { op: 'home', p: { options: true } })) as {
      id: string
      options: Category[]
    }
    assert.equal(other.id, b2)
    assert.equal(await rpc('cash_read', { op: 'home', b, p: { options: true } }), null)
    const otherCategory = other.options.find((c) => c.name === 'Daily Revenue')!
    assert.notEqual(otherCategory.id, sales.category)
    await rpc('cash_write', {
      b: b2,
      op: 'new',
      expected: 0,
      p: { ...sales, id: crypto.randomUUID(), category: otherCategory.id, amount: 17 },
    })
    const own = (await rpc('cash_read', { b: b2, op: 'report', p: { recent: true } })) as Report
    assert.equal(own.net, '17.00')
    assert.equal(own.rows.length, 1)
    assert.equal((await db.query('select * from transactions')).rows.length, 1)
    await assert.rejects(
      rpc('cash_write', { b: b2, op: 'new', expected: 1, p: { ...sales, id: crypto.randomUUID() } }),
    )
    await db.exec('reset role;set role anon')
    await assert.rejects(read(), /permission denied/)
    await assert.rejects(rpc('cash_write', { op: 'create', p: setup }), /permission denied/)
    for (const table of ['businesses', 'transactions', 'categories', 'audit_logs']) {
      await assert.rejects(db.query(`select * from ${table}`), /permission denied/)
    }
  })
  await db.close()
})
