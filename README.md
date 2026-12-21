# CashFlow

Independent dark-only cashbook for an owner. React + Vite, strict TypeScript, Tailwind, React Router, TanStack Query, Supabase Auth and PostgreSQL. There are five screens. Financial data lives in Supabase. A new business has editable default categories and zero transactions.

## First installation

1. Open this directory as its own project. Use Node 24 LTS or a compatible new Node version with npm. Run `npm ci` in this directory. In Windows PowerShell you can use `npm.cmd` for every command below. The lockfile pins the official WASM Rollup package for machines where native Rollup is blocked.
2. Create a **fresh Supabase project dedicated to CashFlow**. Keep its database password in a password manager. Leave the Data API enabled for the public schema. In the SQL Editor run **supabase/setup.sql** once, as the database owner. This includes migrations 001 through 003 in one transaction. If using numbered migrations instead, run them in order and skip setup.sql. Keep `cashflow_private` out of the Data API exposed schemas.
3. Before exposing the app, open Supabase Dashboard → Authentication → Sign In / Providers. Under User Signups turn **Allow new users to sign up** off first and save. Turn **Confirm email** off and **Allow anonymous sign-ins** off. Keep the Email provider enabled for password login, disable unused providers and save. These are hosted Auth settings. SQL and the public client key cannot set them. Review Authentication → Users for any accounts created while signups were open. In URL Configuration use http://localhost:5173 as the local Site URL. Allow http://localhost:5173/ and http://localhost:5173/reset as redirects. Configure SMTP and rate limits for password recovery.
4. Copy .env.example to .env.local using `Copy-Item .env.example .env.local` for a new installation. In the Supabase Connect dialog or API settings, copy the project's HTTPS URL and publishable key. Fill only these two values.

```dotenv
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_REPLACE_ME
```

5. In Authentication → Users choose **Add user → Create new user**. Enter the customer's actual email address and a unique strong password, enable **Auto Confirm User** if offered and create the account. Use a secure channel for credentials. Use Create rather than an email invitation. Run npm run dev and open http://localhost:5173. Sign in directly. A first-time user names their private business and chooses a currency and time zone. Defaults are USD, Asia/Beirut and Monday. New accounts have full application features for their own records. Accounts can also be provisioned by the separate CashFlow Admin server. Users may reset forgotten passwords by email. Settings lets users update their display name and password. Direct login email change requests to the Supabase project administrator.
6. Use Add credit, choose Daily Revenue, enter today's amount and save. Use Add debit for every outgoing amount. Tap a transaction for details, edits, duplication or recoverable deletion. Restore from Transactions → Deleted. Use Settings for business details, account changes and data management.

## Upgrading existing installations

If you already ran the original setup or migration 001, back up the database and first run [002_private_functions.sql](supabase/migrations/002_private_functions.sql) once in the Supabase SQL Editor as the database owner. This moves the privileged write function and audit trigger function into `cashflow_private`, preserves triggers and rows, and restricts direct access to the category sequence. Keep that schema off the Data API exposed schemas list. The existing app still calls `public.cash_write` with the same arguments. Test a save and restore in staging and confirm account isolation before rolling out.

After migration 002, apply [003_client_access.sql](supabase/migrations/003_client_access.sql) once. Already on 002? Run only 003. Existing accounts start active, with no data changes. Never rerun setup.sql on an existing database. Keep `cashflow_private` private. In a dedicated second Vercel project, deploy CashFlow Admin using the same Supabase Auth project. Its service credentials must stay entirely outside this Vite project.

The admin site can put a client in read-only mode. The database serializes that transition with writes for that account. New save requests are denied while reports, exports and transaction details remain available. The interface checks on page load, tab focus, rejected writes and every 90 seconds in foreground. Refresh a client page to see the new state immediately. Password recovery and Supabase Auth remain available independently of the cashbook. When CashFlow Admin confirms a payment or restores editing, the client keeps the same records. A client restricted before onboarding cannot create a business until reactivated.

When changing or resetting a password, enter the new password twice. Leave both fields blank in Settings to update the profile alone. The confirmation stays in the browser.

## Rules and reports

- Every amount is positive with up to 12 integer digits and two fractional digits. PostgreSQL NUMERIC performs aggregation. Credit adds the amount. Debit subtracts it. Net balance is the sum of credits less the sum of debits **inside the selected filters**. There is no starting adjustment or category-dependent arithmetic. Record an initial amount explicitly as a credit if desired. Each separately saved entry counts once.
- A $500 credit and debits of $100, $50, $30, $20 and $1 give $500 credit, $201 debit and $299 net. Recording a bottle of water as a $1 debit decreases the balance by $1.
- A category has a name, direction, icon and color. Names are unique per direction and business ignoring case and normalized whitespace. Archive to keep a category out of new entries. Names and visual changes apply to historical displays. Direction is locked for used categories, including those referenced by recoverable records. Only completely unused categories can be deleted. Currency locks after the first entry, even when deleted. No exchange or conversion is performed. The two decimal convention applies to every currency.
- Dates are inclusive business-local calendar dates. Changing zone affects the current date and future input defaults. Existing dated records stay on their original dates. Event timestamps are stored as timestamptz. Backdating is supported from 1900. Future dates are blocked.
- Dashboard and Reports default to month to date. Choose **Lifetime** to include every non-deleted transaction matching the selected filters, including backdated entries. Lifetime defaults to monthly groups and omits prior-period comparisons on screen and in exports. Other comparisons use the preceding equal number of calendar days, with the same filters. Changes use the absolute previous total as the denominator. New indicates a change from zero. The balance trend starts at zero for the selection and accumulates the net of active periods. Points represent periods containing entries. Week, month and year labels use period start, including partial first groups. Percentages use each direction's own filtered total. Decimal.js formats totals, percentages and running amounts. Conversion to JS numbers is confined to chart coordinates for monetary data.
- Reports → CSV exports the selected groups, totals and category shares. Print / PDF opens the browser print dialog. Select Save as PDF, A4, and disable browser headers and footers. The print stylesheet uses a paper-friendly background. Transactions → Export CSV exports all matching rows in 500-record batches without recomputing totals. The default newest-first order resumes after the last entry in each batch. Each batch checks the business revision. The default History view includes all dates. The Deleted view totals only deleted rows. Exports contain sensitive data, so store them securely.

## Deployment

- Put the contents of this directory in a separate private repository. Keep .env.local, node_modules, dist and test-results out of Git. Import that repository as a new Vercel **Vite** project. Use the repository root, `npm ci`, `npm run build`, and output directory `dist`. vercel.json provides SPA routing and response headers.
- Configure the two VITE variables above in Production, each with its value only. They are public browser configuration. Never put database passwords, service role credentials or secret keys in Vite. Use a separate staging project for previews. Every change to Vite variables needs a new build and deployment. A build without configuration displays setup guidance.
- Use the canonical HTTPS production origin for Supabase Site URL and allow the exact URLs `https://your-domain.example/` and `https://your-domain.example/reset`. Replace the example domain. Remove unused redirect origins. The configuration and CSP expect a standard hosted supabase.co project.
- Use HTTPS for installation. Open the site in Safari on iOS and select Share → Add to Home Screen. In Android Chrome use Install app or Add to Home screen. Launch once online. The service worker caches static assets only. There is no offline transaction queue. Authentication sessions persist using the Supabase browser client. Sign out on shared devices. When an update appears, finish outstanding edits before choosing Reload.

## Verification

```sh
npm run typecheck
npm run lint
npm test
npm run browser
npm run test:pwa
npm run build
npm audit
```

The browser checks use installed Google Chrome. Run them sequentially. Playwright launches Vite on 127.0.0.1 port 4175 and intercepts a test-only loopback Supabase endpoint. The separate PWA check uses port 4178 and an isolated build under test-results. Database tests run the actual SQL in disposable PGlite with local Auth role stubs. No development transactions are seeded in production. Screenshots, CSV and PDF are generated under test-results.

Before live use, verify that public signup is disabled, a manually created account can sign in immediately, password recovery mail and links, sign-out and session expiry, profile updates, real PostgREST grants and isolation using two accounts, concurrent saves from two devices, production headers, phone installation and physical printing. Confirm rollback and restore procedures in staging.

## Account isolation and performance

Each authenticated user owns at most one business. Ownership is enforced by a unique owner index, row-level policies and the write RPC. Never share account credentials between unrelated businesses. A second account starts with independent categories and no financial history. Read-only is a reversible per-account access state. Keep your own Supabase administrative credentials private.

The home request returns the business and lightweight category options together. The dashboard uses one additional query for totals, groups, prior-period figures and six recent entries. Transaction saves advance the cached revision only after a successful database response. Stale revisions cause a refresh and conflict warning. The history page fetches matching rows in pages.

## Maintenance

- src/api.ts owns environment validation, Supabase access, cache keys and error messages. src/database.ts contains schema-derived read types and the two RPC contracts. src/model.ts handles date ranges, money display and CSV encoding. src/main.tsx manages authentication state, navigation and writes. Feature files cover auth/settings, transaction editing, history, categories and analytics. src/style.css owns theme tokens and layout.
- Authenticated clients can select authorized rows under RLS. Direct writes are denied. The restricted cash_write RPC verifies ownership, locks a business row, checks the expected revision and performs one atomic operation. Client-generated transaction UUIDs prevent retries from creating the same entry twice. After a conflict, review the latest records before retrying. Audit triggers record original and new values in audit_logs. Only trusted database operators should have administrative access. Transaction deletion is recoverable and the audit history persists.
- Keep SQL migrations immutable after deployment. Back up the database and Auth data, test restoring to staging, add the next numbered migration, test it on populated staging data, and update the fresh setup script and equivalence tests. Apply only unapplied migrations in order, then deploy compatible frontend code. Validate totals, RLS, and recovery before releasing. Recreate generated table types with `node --import tsx tests/generate.ts` and `npm run format` after schema changes. Review RPC signatures when changing functions. Keep the dependency lockfile under version control and run all checks on upgrades.
