import { useState, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { toast } from 'sonner'
import { LogOut, ArrowRight, Eye, EyeOff } from 'lucide-react'
import { api, cache, logout, save, useBook } from './api'
import { Logo } from './ui'
import type { Business } from './model'
import { Link } from 'react-router-dom'

export function Welcome({ children }: { children: ReactNode }) {
  return (
    <main className="welcome">
      <section className="panel stack">
        <Logo />
        {children}
      </section>
    </main>
  )
}
const titles = {
  login: 'Welcome back',
  forgot: 'Reset password',
  reset: 'Choose a new password',
}
type Mode = keyof typeof titles
type Credentials = { email: string; password: string }
const origin = location.origin + '/'
export function Auth({ reset, done }: { reset: boolean; done: () => void }) {
  const [view, set] = useState<Mode>('login'),
    [message, notify] = useState(''),
    [visible, reveal] = useState(false)
  const mode = reset ? 'reset' : view
  const {
    register,
    handleSubmit,
    reset: clear,
    formState: { errors, isSubmitting },
    setError,
  } = useForm<Credentials>()
  function change(m: Mode) {
    set(m)
    clear()
    notify('')
    reveal(false)
  }
  const submit = handleSubmit(async ({ email, password }) => {
    try {
      const { error } =
        mode === 'forgot'
          ? await api.auth.resetPasswordForEmail(email, { redirectTo: origin + 'reset' })
          : mode === 'reset'
            ? await api.auth.updateUser({ password })
            : await api.auth.signInWithPassword({ email, password })
      if (error) throw error
      if (mode === 'reset') {
        toast.success('Password updated')
        done()
      }
      if (mode === 'forgot') {
        change('login')
        notify('If the email is registered, a reset link will arrive shortly.')
      }
    } catch {
      setError('root', {
        message:
          mode === 'login'
            ? 'Sign-in failed. Check your email and password.'
            : 'Could not complete the request. Check your connection or request a fresh link.',
      })
    }
  })
  return (
    <Welcome>
      <div>
        <h1>{titles[mode]}</h1>
        <p>
          {mode === 'login'
            ? 'Sign in to manage your daily finances.'
            : mode === 'forgot'
              ? 'We’ll send a secure link to your email.'
              : 'Use at least 10 characters for your password.'}
        </p>
      </div>
      <form className="stack" onSubmit={submit} noValidate>
        {mode !== 'reset' && (
          <label>
            Email address
            <input
              autoComplete="email"
              type="email"
              placeholder="you@business.com"
              {...register('email', {
                validate: (v) => z.email().safeParse(v).success || 'Enter a valid email.',
              })}
            />
            <small role="alert">{errors.email?.message}</small>
          </label>
        )}
        {mode !== 'forgot' && (
          <label>
            Password
            <div className="relative">
              <input
                style={{ paddingRight: 48 }}
                type={visible ? 'text' : 'password'}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                {...register('password', {
                  validate: (v) =>
                    v?.length >= (mode === 'login' ? 1 : 10) || 'Check your password length.',
                })}
              />
              <button
                type="button"
                className="icon eye"
                aria-label="Show or hide password"
                onClick={() => reveal(!visible)}
              >
                {visible ? <EyeOff /> : <Eye />}
              </button>
            </div>
            <small role="alert">{errors.password?.message}</small>
          </label>
        )}
        {errors.root && <small role="alert">{errors.root.message}</small>}
        {message && <p className="credit">{message}</p>}
        <button className="primary" disabled={isSubmitting}>
          {mode === 'login' ? 'Sign in' : mode === 'forgot' ? 'Send reset link' : 'Save password'}
          <ArrowRight />
        </button>
      </form>
      {mode === 'login' ? (
        <button type="button" className="link" disabled={isSubmitting} onClick={() => change('forgot')}>
          Forgot password?
        </button>
      ) : (
        <button
          disabled={isSubmitting}
          onClick={() => {
            if (reset) done()
            change('login')
          }}
        >
          {reset ? 'Cancel' : 'Back to sign in'}
        </button>
      )}
    </Welcome>
  )
}
const zones = Array.from(new Set(['Asia/Beirut', 'UTC', ...Intl.supportedValuesOf('timeZone')]))
const currencies = [
  'USD',
  'LBP',
  'EUR',
  'GBP',
  'AED',
  'SAR',
  'CAD',
  'AUD',
  'EGP',
  'QAR',
  'TRY',
  'INR',
  'CHF',
  'CNY',
  'IQD',
  'SYP',
  'JOD',
  'KWD',
  'BHD',
]
type Info = { name: string; currency: string; zone: string; week: number }
function BusinessForm({ biz }: { biz?: Business }) {
  const [version] = useState(biz?.revision)
  const {
    handleSubmit,
    register,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Info>({
    defaultValues: {
      name: biz?.name ?? '',
      currency: biz?.currency ?? 'USD',
      zone: biz?.zone ?? 'Asia/Beirut',
      week: biz?.week ?? 1,
    },
  })
  const submit = handleSubmit(async (data) => {
    try {
      await save(biz ?? null, biz ? 'settings' : 'create', { ...data }, version)
      await cache.invalidateQueries({ queryKey: ['home'] })
      toast.success('Business saved')
    } catch (e) {
      setError('root', { message: (e as Error).message })
    }
  })
  return (
    <form className="stack" onSubmit={submit}>
      <label>
        Business name
        <input
          required
          maxLength={100}
          placeholder="Your business"
          {...register('name', { validate: (v) => v.trim().length > 0 || 'Enter a name' })}
        />
      </label>
      <label>
        Currency
        <select {...register('currency')}>
          {currencies.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <p>Amounts use two decimal places. Currency locks after your first entry.</p>
      <label>
        Time zone
        <select {...register('zone')}>
          {zones.map((z) => (
            <option key={z}>{z}</option>
          ))}
        </select>
      </label>
      {biz && (
        <label>
          Start of week
          <select {...register('week', { valueAsNumber: true })}>
            <option value="1">Monday</option>
            <option value="0">Sunday</option>
            <option value="6">Saturday</option>
          </select>
        </label>
      )}
      <small role="alert">{errors.name?.message || errors.root?.message}</small>
      <button className="primary" disabled={isSubmitting}>
        {biz ? 'Save business' : 'Create business'}
      </button>
    </form>
  )
}
export function Onboard() {
  return (
    <Welcome>
      <h1>Set up your business</h1>
      <BusinessForm />
      <button onClick={logout}>Sign out</button>
    </Welcome>
  )
}
export function Settings() {
  const { biz, user } = useBook()
  const {
    register,
    handleSubmit,
    setError,
    formState: { isSubmitting, errors },
  } = useForm<{ name: string; email: string; password: string }>({
    defaultValues: { name: user.user_metadata.display_name ?? '', email: user.email },
  })
  const submit = handleSubmit(async (v) => {
    const { error } = await api.auth.updateUser(
      {
        data: { display_name: v.name },
        ...(v.email !== user.email ? { email: v.email } : {}),
        ...(v.password ? { password: v.password } : {}),
      },
      { emailRedirectTo: origin },
    )
    if (error) setError('root', { message: 'Update failed. Sign in again and check your details.' })
    else
      toast.success(
        v.email === user.email ? 'Account updated' : 'Check both inboxes to confirm your email change.',
      )
  })
  return (
    <div className="two">
      <section className="panel pad stack">
        <h2>Business preferences</h2>
        <BusinessForm key={biz.revision} biz={biz} />
      </section>
      <div className="stack">
        <form className="panel pad stack" onSubmit={submit}>
          <h2>Account</h2>
          <label>
            Display name
            <input maxLength={70} {...register('name')} />
          </label>
          <label>
            Email
            <input required type="email" {...register('email')} />
          </label>
          <label>
            New password
            <input
              type="password"
              autoComplete="new-password"
              placeholder="Leave blank to keep current"
              minLength={10}
              {...register('password')}
            />
          </label>
          <small role="alert">{errors.root?.message}</small>
          <button disabled={isSubmitting}>Save account</button>
        </form>
        <section className="panel pad stack">
          <h2>Manage data</h2>
          <Link to="/categories">Manage categories →</Link>
          <Link to="/transactions?trash=1">Restore deleted entries →</Link>
          <Link to="/transactions">Export transaction history →</Link>
          <button onClick={logout}>
            <LogOut />
            Sign out
          </button>
        </section>
      </div>
    </div>
  )
}
