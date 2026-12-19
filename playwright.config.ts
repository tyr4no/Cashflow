import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  timeout: 95000,
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:4175',
    channel: 'chrome',
    screenshot: 'only-on-failure',
    actionTimeout: 6500,
    serviceWorkers: 'block',
  },
  webServer: {
    command: 'node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 4175 --strictPort',
    url: 'http://127.0.0.1:4175',
    env: {
      VITE_SUPABASE_URL: 'http://127.0.0.1:54991',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_local_only',
    },
  },
})
