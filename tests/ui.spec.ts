import { readFileSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import { database, uid, second } from './db'
import type { Category } from '../src/model'
let local: Awaited<ReturnType<typeof database>>
test.beforeEach(async () => {
  local = await database()
})
test.afterEach(async () => {
  await local.db.close()
})
const user = {
  id: uid,
  aud: 'authenticated',
  role: 'authenticated',
  email: 'owner@example.test',
  app_metadata: {},
  user_metadata: {},
  created_at: new Date().toISOString(),
}
async function connect(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('http://127.0.0.1:54991/**', async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': 'GET,POST,PUT,OPTIONS',
    }
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (path.endsWith('/signup')) {
      errors.push('Unexpected public signup request')
      return route.fulfill({ status: 403, headers, json: { message: 'Registration disabled' } })
    }
    if (path.includes('/rpc/')) {
      try {
        const value = await local.rpc(path.split('/').pop()!, req.postDataJSON())
        await route.fulfill({ body: JSON.stringify(value), contentType: 'application/json', headers })
      } catch (e) {
        await route.fulfill({ json: { message: (e as Error).message }, status: 400, headers })
      }
    } else if (path.endsWith('/token'))
      await route.fulfill({
        json: {
          user,
          access_token: 'local-test',
          token_type: 'bearer',
          refresh_token: 'only-test',
          expires_in: 3600,
        },
        headers,
      })
    else
      await route.fulfill({
        json: path.endsWith('/user') ? user : {},
        headers,
      })
  })
  await page.goto('/')
  return errors
}
async function login(page: Page) {
  await page.getByLabel('Email address').fill(user.email)
  await page.locator('input[type=password]').fill('localtesting')
  await page.getByRole('button', { name: 'Sign in' }).click()
}
test('admin-provisioned login, inline categories, financial results, history, exports and small screens', async ({
  page,
}) => {
  const reads: string[] = []
  const updates: string[][] = []
  page.on('request', (req) => {
    if (req.method() === 'PUT' && new URL(req.url()).pathname.endsWith('/user'))
      updates.push(Object.keys(req.postDataJSON()))
    if (req.method() === 'POST' && req.url().endsWith('/rpc/cash_read'))
      reads.push(req.postDataJSON().op)
  })
  const errors = await connect(page)
  const click = (name: string) =>
    page.getByRole('button', { name, exact: true }).click({ timeout: 4500 })
  await expect(page.getByText('Welcome back')).toBeVisible()
  await expect(page.getByText(/register|create account|sign up|verification/i)).toHaveCount(0)
  await click('Forgot password?')
  await page.getByLabel('Email address').fill(user.email)
  await click('Send reset link')
  await expect(page.getByText(/reset link will/)).toBeVisible()
  await login(page)
  await page.getByLabel('Business name').fill('Riverside Market')
  await click('Create business')
  await expect(page.getByText('Total Credit')).toBeVisible()
  const dialog = page.getByRole('dialog')
  reads.length = 0
  await click('Add credit')
  await dialog.getByLabel(/Amount/).fill('500')
  await click('Choose category')
  await dialog.getByText('Daily Revenue').click()
  await click('Save transaction')
  await expect(page.locator('.metric.credit h2')).toHaveText('$500.00')
  expect(reads).toEqual(['report'])
  await click('Add debit')
  await dialog.getByLabel(/Amount/).fill('0')
  await click('Choose category')
  await click('Create category')
  await dialog.getByLabel('Category name').fill('Water Bottle')
  await click('Create category')
  await expect(dialog.getByText('Water Bottle')).toBeVisible()
  await click('Save transaction')
  await expect(dialog.getByText(/positive amount/)).toBeVisible()
  await dialog.getByLabel(/Amount/).fill('1')
  await click('Save transaction')
  await expect(page.locator('.metric.net h2')).toHaveText('$499.00')
  for (const [name, n] of Object.entries({
    Inventory: 100,
    Family: 50,
    Personal: 30,
    Electricity: 20,
  })) {
    await click('Add debit')
    await click('Choose category')
    await dialog.getByPlaceholder('Search categories').fill(name)
    await dialog.getByPlaceholder('Search categories').press('Enter')
    await dialog.getByLabel(/Amount/).fill(String(n))
    await click('Save transaction')
    await expect(dialog).toHaveCount(0)
  }
  await expect(page.locator('.metric.net h2')).toHaveText('$299.00')
  await page.getByRole('link', { name: 'Reports' }).click()
  await expect(page.locator('tbody tr').last()).toContainText('$299.00')
  await page.getByLabel('Group by').selectOption('week')
  await expect(page.getByText('Summary by week')).toBeVisible()
  const file = page.waitForEvent('download')
  await click('CSV')
  await (await file).saveAs('test-results/report.csv')
  expect(readFileSync('test-results/report.csv', 'utf8')).toContain('"Personal","debit","30.00"')
  await page.emulateMedia({ media: 'print' })
  await expect(page.getByText(/Financial report/)).toBeVisible()
  const pdf = await page.pdf({ path: 'test-results/report.pdf', preferCSSPageSize: true })
  expect(pdf.length).toBeGreaterThan(7000)
  await page.emulateMedia({ media: 'screen' })
  await page.getByLabel('Direction').selectOption('debit')
  await expect(page.locator('.metric.net h2')).toHaveText('−$201.00')
  await page.getByRole('link', { name: 'Transactions' }).click()
  await page.getByRole('searchbox').fill('Water Bottle')
  await expect(page.locator('button.entry')).toHaveCount(1)
  await page.locator('button.entry').click()
  await click('Delete')
  await click('Move to deleted')
  await expect(page.getByText('No entries for this selection')).toBeVisible()
  await click('Deleted')
  await page.locator('button.entry').click()
  await click('Restore transaction')
  await click('History')
  await expect(page.locator('button.entry')).toHaveCount(1)
  const csv = page.waitForEvent('download')
  await click('Export CSV')
  await (await csv).saveAs('test-results/history.csv')
  const history = readFileSync('test-results/history.csv', 'utf8')
  expect(history.split('\r\n')).toHaveLength(6)
  expect(history).toContain('"debit","Water Bottle"')
  await page.getByRole('link', { name: 'Categories' }).click()
  await click('archive Water Bottle')
  await click('Archived')
  await click('restore Water Bottle')
  await expect(page.getByText('No categories here')).toBeVisible()
  const biz = (await local.rpc('cash_read', { b: null, op: 'home' })) as { id: string; revision: number }
  const cats = (await local.rpc('cash_read', { b: biz.id, op: 'categories' })) as Category[]
  await local.rpc('cash_write', {
    b: biz.id,
    expected: biz.revision++,
    op: 'new',
    p: {
      id: crypto.randomUUID(),
      category: cats.find((c) => c.direction === 'credit')!.id,
      day: '2011-03-04',
      direction: 'credit',
      amount: 25,
    },
  })
  await page.goto('/reports')
  await expect(page.locator('.metric.net h2')).toHaveText('$299.00')
  await page.getByLabel('Period', { exact: true }).selectOption('Lifetime')
  await expect(page.locator('.metric.net h2')).toHaveText('$324.00')
  await expect(page.locator('tbody')).toContainText('2011-03-01')
  await expect(page.getByText('Summary by month')).toBeVisible()
  await expect(page.getByText(/prior period|Compared with/)).toHaveCount(0)
  const lifetime = page.waitForEvent('download')
  await click('CSV')
  await (await lifetime).saveAs('test-results/lifetime.csv')
  const contents = readFileSync('test-results/lifetime.csv', 'utf8')
  expect(contents).toContain('"Period","Lifetime"')
  expect(contents).toContain('"Total","525.00","201.00","324.00","7"')
  expect(contents).not.toContain('Previous')
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('.meta')).toContainText('Lifetime')
  await expect(page.locator('.meta')).toBeVisible()
  await page.emulateMedia({ media: 'screen' })
  await page.getByLabel('Direction').selectOption('debit')
  await expect(page.locator('.metric.net h2')).toHaveText('−$201.00')
  await page.getByLabel('Period', { exact: true }).selectOption('This month')
  await expect(page.locator('.compare')).toBeVisible()
  const today = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Beirut' }))
  for (let i = 1; i < today.getDate(); i++) {
    const c = cats[i % 3]
    await local.rpc('cash_write', {
      b: biz.id,
      expected: biz.revision++,
      op: 'new',
      p: {
        id: crypto.randomUUID(),
        category: c.id,
        direction: c.direction,
        day: [
          today.getFullYear(),
          String(today.getMonth() + 1).padStart(2, '0'),
          String(i).padStart(2, '0'),
        ].join('-'),
        amount: 123 + ((i * 13) % 97),
        description: 'Counter sales',
      },
    })
  }
  await page.goto('/')
  for (const width of [320, 375, 390, 430, 768, 1024, 1366, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 })
    await expect(page.locator('.metric.credit')).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(180)
    expect
      .soft(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), String(width))
      .toBeLessThanOrEqual(1)
    await page.screenshot({ path: 'test-results/home-' + width + '.png', fullPage: true })
    if (width === 320) {
      await click('Add')
      await page.getByRole('dialog').getByText('Add debit').click()
      await click('Choose category')
      await expect(dialog.getByText('Family')).toHaveCount(1)
      await page.keyboard.press('Escape')
      await expect(dialog).toBeVisible()
      await page.keyboard.press('Escape')
      await click('More')
      await page.getByRole('dialog').getByText('Settings').click()
      await expect(page.getByText('Business preferences')).toBeVisible()
      await page.getByRole('link', { name: 'Home' }).click()
    }
  }
  await page.goto('/reset')
  await expect(page.getByText('Choose a new password')).toBeVisible()
  const password = page.getByLabel('New password', { exact: true })
  const confirmation = page.getByLabel('Confirm password', { exact: true })
  async function rejectSevenCharacters(button: string) {
    await password.fill('Test!7a')
    await confirmation.fill('Test!7a')
    await click(button)
    await expect(page.getByText('Use at least 8 characters.', { exact: true })).toBeVisible()
    await confirmation.clear()
  }
  await rejectSevenCharacters('Save password')
  await password.fill('Test!8ab')
  await click('Save password')
  await expect(page.getByText('Confirm your new password.')).toBeVisible()
  await confirmation.fill('different-password')
  await click('Save password')
  await expect(page.getByText('Passwords do not match.')).toBeVisible()
  expect(updates).toHaveLength(0)
  await confirmation.fill('Test!8ab')
  await click('Save password')
  await expect(page.locator('.metric.net')).toBeVisible()
  expect(updates).toHaveLength(1)
  expect(updates[0]).toContain('password')
  expect(updates[0]).not.toContain('confirmPassword')
  await page.setViewportSize({ width: 320, height: 710 })
  await page.getByLabel('Period', { exact: true }).selectOption('Lifetime')
  await expect(page.locator('.meta')).toContainText('Lifetime')
  for (const path of ['transactions', 'reports', 'categories', 'settings']) {
    await page.goto('/' + path)
    await expect(page.locator('main.content section').first()).toBeVisible()
    expect
      .soft(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path)
      .toBeLessThanOrEqual(1)
    await page.screenshot({ path: 'test-results/' + path + '.png' })
  }
  await expect(page.locator('input[type="email"], input[name="email"]')).toHaveCount(0)
  await rejectSevenCharacters('Save account')
  await password.fill('Test!8cd')
  await confirmation.fill('Test!8ce')
  await click('Save account')
  await expect(page.getByText('Passwords do not match.')).toBeVisible()
  expect(updates).toHaveLength(1)
  await confirmation.fill('Test!8cd')
  await click('Save account')
  await expect(password).toHaveValue('')
  await expect(confirmation).toHaveValue('')
  expect(updates[1]).toContain('password')
  expect(updates[1]).not.toContain('confirmPassword')
  await page.getByLabel('Display name').fill('Owner')
  await click('Save account')
  await expect.poll(() => updates.length).toBe(3)
  expect(updates[2]).not.toContain('password')
  for (const fields of updates) expect(fields).not.toContain('email')
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByText('Welcome back')).toBeVisible()
  expect(errors).toEqual([])
})

test.describe('Touch category picker', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })
  test('one tap selects a category before and after searching', async ({ page }) => {
    const errors = await connect(page)
    await login(page)
    await page.getByLabel('Business name').fill('Mobile shop')
    await page.getByRole('button', { name: 'Create business' }).tap()
    await page.getByRole('button', { name: 'Add', exact: true }).tap()
    const dialog = page.getByRole('dialog')
    await dialog.getByText('Add debit').tap()
    const picker = dialog.locator('.pick')
    const search = dialog.getByPlaceholder('Search categories')
    await picker.tap()
    await expect(search).toBeVisible()
    await expect(search).not.toBeFocused()
    const centered = async () => {
      await expect
        .poll(() =>
          dialog.evaluate((el) => {
            const r = el.getBoundingClientRect()
            return Math.max(
              Math.abs(r.x + r.width / 2 - innerWidth / 2),
              Math.abs(r.y + r.height / 2 - innerHeight / 2),
            )
          }),
        )
        .toBeLessThan(2)
    }
    await centered()
    const rent = dialog.getByRole('button', { name: /^Rent/ })
    await rent.evaluate((el) => {
      const rect = el.getBoundingClientRect()
      for (const [type, dy] of [
        ['touchstart', 0],
        ['touchmove', 18],
        ['touchend', 18],
      ] as const) {
        const point = new Touch({
          identifier: 1,
          target: el,
          clientX: rect.left + 30,
          clientY: rect.top + 10 + dy,
        })
        el.dispatchEvent(
          new TouchEvent(type, {
            bubbles: true,
            cancelable: true,
            touches: type === 'touchend' ? [] : [point],
            changedTouches: [point],
          }),
        )
      }
    })
    await expect(picker).toContainText('Choose category')
    await expect(search).toBeVisible()
    // Reproduce a browser dropping its synthetic click after a touch.
    await page.evaluate(() => {
      document.addEventListener('touchend', (e) => e.preventDefault(), { once: true, passive: false })
    })
    await rent.tap()
    await expect(picker).toContainText('Rent')
    await centered()
    await picker.tap()
    await dialog.getByRole('button', { name: /^Inventory/ }).tap()
    await expect(picker).toContainText('Inventory')
    await expect(search).toHaveCount(0)
    await picker.tap()
    await search.tap()
    await expect(search).toBeFocused()
    await search.fill('fam')
    await dialog.getByRole('button', { name: /^Family/ }).tap()
    await expect(picker).toContainText('Family')
    await expect(search).toHaveCount(0)
    await dialog.getByLabel(/Amount/).fill('8')
    await dialog.getByRole('button', { name: 'Save transaction' }).tap()
    await expect(page.locator('.metric.debit h2')).toHaveText('$8.00')
    await expect(page.locator('button.entry')).toContainText('Family')
    expect(errors).toEqual([])
  })
})

test('read-only still supports sign-in, transaction details and reports', async ({ page }) => {
  const { db, rpc } = local
  const b = await rpc('cash_write', { op: 'create', p: { name: 'Shop', currency: 'USD', zone: 'UTC' } })
  const cats = (await rpc('cash_read', { op: 'categories', b })) as Category[]
  const c = cats.find((x) => x.direction === 'credit')!
  await rpc('cash_write', {
    b,
    op: 'new',
    expected: 0,
    p: {
      id: crypto.randomUUID(),
      category: c.id,
      direction: c.direction,
      day: '2024-01-02',
      amount: 55,
    },
  })
  async function access(action: string, version: string) {
    await db.exec('set role service_role')
    await db.query('select public.admin_accounts($1,$2,$3)', [
      second,
      action,
      JSON.stringify({ client: uid, version }),
    ])
    await db.exec('set role authenticated')
  }
  const errors = await connect(page)
  await login(page)
  await page.getByRole('button', { name: 'Add credit' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel(/Amount/).fill('30')
  await dialog.getByText('Choose category').click()
  await dialog.getByText('Daily Revenue').click()
  await access('restrict', '0')
  await dialog.getByText('Save transaction').click()
  await expect(page.getByText(/Read-only access/)).toBeVisible()
  await expect(dialog).toHaveCount(0)
  await page.reload()
  await expect(page.getByText(/Read-only access/)).toBeVisible()
  await expect(page.getByRole('button', { name: /Add transaction|Add credit|Add debit/ })).toHaveCount(0)
  await page.getByRole('link', { name: 'Reports' }).click()
  await page.getByLabel('Period', { exact: true }).selectOption('Lifetime')
  await expect(page.locator('.metric.net h2')).toHaveText('$55.00')
  await page.getByRole('link', { name: 'Transactions' }).click()
  await page.locator('button.entry').click()
  await expect(page.getByText('Transaction details')).toBeVisible()
  await expect(page.getByRole('dialog').getByRole('button')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await page.getByRole('link', { name: 'Categories' }).click()
  await expect(page.getByText('Daily Revenue')).toBeVisible()
  await expect(page.locator('.tools, .content button.primary')).toHaveCount(0)
  await access('activate', '1')
  await page.reload()
  await expect(page.getByText('New category')).toBeVisible()
  expect(errors).toEqual([])
})
