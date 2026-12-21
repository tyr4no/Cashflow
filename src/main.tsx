import '@fontsource-variable/inter'
import './style.css'
import { createRoot } from 'react-dom/client'
import { useState, useEffect, useRef, useMemo, lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, NavLink, Navigate, useLocation } from 'react-router-dom'
import { QueryClientProvider, useQuery } from '@tanstack/react-query'
import { registerSW } from 'virtual:pwa-register'
import { Toaster, toast } from 'sonner'
import type { User } from '@supabase/supabase-js'
import {
  LayoutDashboard,
  PanelLeft,
  LogOut,
  ArrowLeftRight,
  Shapes,
  ChartNoAxesCombined,
  Settings2,
  Plus,
  Ellipsis,
  ArrowDownLeft,
  ArrowUpRight,
  WifiOff,
} from 'lucide-react'
import { Context, configured, api, cache, read, save, logout, type Panel, type Payload } from './api'
import { today, money, type Category, type Business } from './model'
import { Logo, Loading, Failure, Modal } from './ui'
import { Auth, Welcome, Onboard, Settings } from './Auth'
import { Editor } from './Editor'
const Analytics = lazy(() => import('./Analytics'))
const History = lazy(() => import('./History'))
const Categories = lazy(() => import('./Categories'))
const nav = [
  ['/', 'Dashboard', LayoutDashboard],
  ['/transactions', 'Transactions', ArrowLeftRight],
  ['/categories', 'Categories', Shapes],
  ['/reports', 'Reports', ChartNoAxesCombined],
  ['/settings', 'Settings', Settings2],
] as const
const refresh = registerSW({
  onNeedRefresh() {
    toast('Update available. Finish editing before reloading.', {
      duration: Infinity,
      action: { label: 'Reload', onClick: () => refresh(true) },
    })
  },
})
const recovery = location.pathname === '/reset' || location.hash.includes('type=recovery')
function Root() {
  const [user, set] = useState<User | null | undefined>(undefined),
    [reset, resetting] = useState(recovery),
    [online, connect] = useState(navigator.onLine)
  useEffect(() => {
    const network = () => connect(navigator.onLine)
    window.addEventListener('online', network)
    window.addEventListener('offline', network)
    const { data } = api.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') resetting(true)
      if (!session) cache.clear()
      set(session?.user ?? null)
    })
    return () => {
      data.subscription.unsubscribe()
      window.removeEventListener('online', network)
      window.removeEventListener('offline', network)
    }
  }, [])
  if (!configured)
    return (
      <Welcome>
        <h1>Connect CashFlow</h1>
        <p>Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in this project and rebuild.</p>
      </Welcome>
    )
  if (!online && (!user || !cache.getQueryData(['home', user.id])))
    return (
      <Welcome>
        <WifiOff />
        <h1>You’re offline</h1>
        <p>Reconnect to access your records. No offline entries are queued.</p>
      </Welcome>
    )
  if (user === undefined) return <Loading />
  if (!user || reset)
    return (
      <Auth
        reset={reset && !!user}
        done={() => {
          history.replaceState(null, '', '/')
          resetting(false)
        }}
      />
    )
  return (
    <>
      {!online && (
        <div className="offline" role="alert">
          Offline · Reconnect before saving
        </div>
      )}
      <Account key={user.id} user={user} />
    </>
  )
}
type Home = Business & { options: Category[] }
function Account({ user }: { user: User }) {
  const home = useQuery({
    queryKey: ['home', user.id],
    queryFn: () => read<Home | { read_only: true } | null>(null, 'home', { options: true }),
    refetchInterval: 90000,
    refetchOnWindowFocus: 'always',
  })
  if (home.isPending) return <Loading />
  if (home.isError && !home.data)
    return (
      <Welcome>
        <Failure retry={home.refetch} />
        <button onClick={logout}>Sign out</button>
      </Welcome>
    )
  if (home.data && !('id' in home.data))
    return (
      <Welcome>
        <h1>Read-only account</h1>
        <p>Contact your administrator to enable business setup.</p>
        <button onClick={logout}>Sign out</button>
      </Welcome>
    )
  return home.data ? <Shell user={user} biz={home.data} /> : <Onboard />
}
function Shell({ biz, user }: { biz: Home; user: User }) {
  const { pathname } = useLocation()
  const [small, collapse] = useState(false),
    [panel, set] = useState<Panel | null>(null),
    [busy, working] = useState(false)
  const lock = useRef(false)
  const [now, tick] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => tick(new Date()), 30000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    set(null)
    window.scrollTo(0, 0)
  }, [pathname, biz.read_only])
  const day = today(biz.zone, now)
  const open = (p: Panel | null) => {
    if (biz.read_only && p && p.type !== 'details' && p.type !== 'more') return
    if (!lock.current) set(p ? { revision: biz.revision, ...p } : null)
  }
  async function write(op: string, p: Payload, expected = panel?.revision ?? biz.revision) {
    if (lock.current || biz.read_only) return null
    lock.current = true
    working(true)
    try {
      const id = await save(biz, op, p, expected)
      const homeKey = ['home', user.id]
      if (['new', 'edit', 'restore', 'delete'].includes(op)) {
        // Each successful RPC increments the locked revision exactly once.
        // Keep options and preferences in memory for transaction-only changes.
        await cache.cancelQueries({ queryKey: homeKey })
        cache.setQueryData<Home>(homeKey, (current) =>
          current?.id === biz.id && current.revision === expected
            ? { ...current, revision: expected + 1 }
            : current,
        )
      } else {
        await cache.invalidateQueries({ queryKey: homeKey })
      }
      toast.success(
        op === 'delete' ? 'Moved to deleted entries' : op === 'restore' ? 'Restored' : 'Changes saved',
      )
      return id
    } catch (e) {
      await cache.invalidateQueries({ queryKey: ['home'] })
      throw e
    } finally {
      lock.current = false
      working(false)
    }
  }
  const cats = biz.options
  const lookup = useMemo(() => new Map(cats.map((c) => [c.id, c])), [cats])
  const page = nav.find((n) => n[0] === pathname)?.[1] ?? 'Dashboard'
  function link(index: number, mobile = false) {
    const [url, label, Icon] = nav[index]
    return (
      <NavLink key={url} title={label} to={url} onClick={() => open(null)}>
        <Icon />
        <span>{mobile && index === 0 ? 'Home' : label}</span>
      </NavLink>
    )
  }
  const quick = panel?.type === 'quick'
  return (
    <Context.Provider
      value={{ user, biz, day, cats, lookup, open, busy, write, fmt: (v) => money(v, biz.currency) }}
    >
      <div className={small ? 'shell compact' : 'shell'}>
        <aside>
          <Logo />
          <div className="business row">
            <b>{biz.name.slice(0, 1).toUpperCase()}</b>
            <div className="truncate">
              <strong>{biz.name}</strong>
              <p>{biz.currency} · Business</p>
            </div>
          </div>
          <nav>{nav.map((_, i) => link(i))}</nav>
          <div className="profile row">
            <NavLink className="truncate grow" to="/settings">
              {String(user.user_metadata.display_name || user.email)}
              <p>Account settings</p>
            </NavLink>
            <button className="icon" aria-label="Sign out" onClick={logout}>
              <LogOut />
            </button>
          </div>
        </aside>
        <header className="top between">
          <div className="row">
            <button
              className="icon desktop"
              aria-label="Toggle sidebar"
              onClick={() => collapse(!small)}
            >
              <PanelLeft />
            </button>
            <img className="mobile" width="28" src="/mark.svg" alt="" />
            <h1>{page}</h1>
          </div>
          {!biz.read_only && (
            <button className="primary desktop" onClick={() => open({ type: 'new' })}>
              <Plus />
              Add transaction
            </button>
          )}
          <span className="mobile truncate">{biz.currency}</span>
        </header>
        <main className="content">
          {biz.read_only && (
            <div className="access-notice" role="status">
              Read-only access. You can view and export records. Contact your administrator to restore
              editing.
            </div>
          )}
          <Suspense fallback={<Loading />}>
            <Routes>
              <Route path="/" element={<Analytics key="home" />} />
              <Route path="/reports" element={<Analytics key="reports" reports />} />
              <Route path="/categories" element={<Categories />} />
              <Route path="/transactions" element={<History />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </main>
        <nav className="bottom mobile">
          {link(0, true)}
          {link(1, true)}
          {biz.read_only ? (
            link(2, true)
          ) : (
            <button className="primary" aria-label="Add" onClick={() => open({ type: 'quick' })}>
              <Plus />
            </button>
          )}
          {link(3, true)}
          <button onClick={() => open({ type: 'more' })}>
            <Ellipsis />
            More
          </button>
        </nav>
        {panel &&
          (!biz.read_only || panel.type === 'more' || panel.type === 'details') &&
          (quick || panel.type === 'more' ? (
            <Modal title={quick ? 'Add transaction' : 'More'} close={() => open(null)}>
              <nav className="stack pad">
                {quick ? (
                  <>
                    <button className="credit" onClick={() => open({ type: 'new', dir: 'credit' })}>
                      <ArrowDownLeft />
                      Add credit
                    </button>
                    <button className="debit" onClick={() => open({ type: 'new', dir: 'debit' })}>
                      <ArrowUpRight />
                      Add debit
                    </button>
                  </>
                ) : (
                  <>
                    {!biz.read_only && link(2)}
                    {link(4)}
                    <button onClick={logout}>Sign out</button>
                  </>
                )}
              </nav>
            </Modal>
          ) : (
            <Editor key={panel.type} panel={panel} />
          ))}
      </div>
    </Context.Provider>
  )
}
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={cache}>
    <BrowserRouter>
      <Root />
      <Toaster theme="dark" position="top-center" />
    </BrowserRouter>
  </QueryClientProvider>,
)
