import { build, preview } from 'vite'
import { chromium, expect } from '@playwright/test'
import assert from 'node:assert/strict'
// Build an isolated shell. No hosted project or user session is involved.
process.env.VITE_SUPABASE_URL = 'http://127.0.0.1:54991'
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_local_only'
const outDir = 'test-results/pwa'
await build({ build: { outDir } })
const server = await preview({
  build: { outDir },
  preview: { port: 4178, host: '127.0.0.1', strictPort: true },
})
try {
  const browser = await chromium.launch({ channel: 'chrome' })
  try {
    const ctx = await browser.newContext()
    const page = await ctx.newPage()
    await page.goto('http://127.0.0.1:4178/')
    await expect(page.getByText('Welcome back')).toBeVisible()
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready
    })
    await page.reload()
    await expect(page.getByText('Welcome back')).toBeVisible()
    const assets = await page.evaluate(async () =>
      (
        await Promise.all(
          (await caches.keys()).map(async (k) =>
            (await (await caches.open(k)).keys()).map((r) => r.url),
          ),
        )
      ).flat(),
    )
    assert(assets.length > 5)
    assert(
      assets.every(
        (a) =>
          new URL(a).origin === 'http://127.0.0.1:4178' &&
          !a.includes('/rest/') &&
          !a.includes('/auth/'),
      ),
    )
    await ctx.setOffline(true)
    await page.goto('http://127.0.0.1:4178/reports')
    await expect(page.getByRole('heading', { name: /offline/ })).toBeVisible()
    console.log('Verified standalone shell, static precache and offline deep links.')
  } finally {
    await browser.close()
  }
} finally {
  if ('closeAllConnections' in server.httpServer) server.httpServer.closeAllConnections()
  server.httpServer.close()
}
