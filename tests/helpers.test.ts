import { test } from 'node:test'
import assert from 'node:assert/strict'
import { range, prior, today, money, percent, csvText } from '../src/model'
test('business day and comparison boundaries', () => {
  assert.equal(today('Asia/Beirut', new Date('2024-12-31T22:05:00Z')), '2025-01-01')
  assert.deepEqual(range('2025-01-01', 'Last month', 1), { start: '2024-12-01', end: '2024-12-31' })
  assert.deepEqual(range('2026-01-01', 'Lifetime', 1), { start: '', end: '' })
  assert.deepEqual(prior('2024-03-01', '2024-03-02'), { start: '2024-02-28', end: '2024-02-29' })
})
test('exact money and neutral CSV cells', () => {
  assert.equal(money('123456789012345.69', 'USD'), '$123,456,789,012,345.69')
  assert.equal(percent('45', '0'), '—')
  assert.equal(csvText([['=1+2', '"hello"', '-1.00']]), '\uFEFF"\'=1+2","""hello""","-1.00"')
})
