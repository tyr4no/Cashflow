import { useState, type ReactNode } from 'react'
import { useForm, type UseFormRegisterReturn } from 'react-hook-form'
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
const minimumPasswordLength = 8
const passwordLengthRule = {
  value: minimumPasswordLength,
  message: `Use at least ${minimumPasswordLength} characters.`,
}
type PasswordFields = { password: string; confirmPassword: string }

function matchPassword(value: string, { password }: PasswordFields) {
  return value === password || (value ? 'Passwords do not match.' : 'Confirm your new password.')
}
function PasswordField({
  label,
  field,
  error,
  placeholder,
  current = false,
}: {
  label: string
  field: UseFormRegisterReturn
  error?: string
  placeholder?: string
  current?: boolean
}) {
  const [visible, reveal] = useState(false)
  const id = field.name
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="relative">
        <input
          id={id}
          style={{ paddingRight: 48 }}
          type={visible ? 'text' : 'password'}
          autoComplete={current ? 'current-password' : 'new-password'}
          placeholder={placeholder}
          aria-invalid={!!error}
          aria-describedby={error ? id + '-error' : undefined}
          {...field}
        />
        <button
          type="button"
          className="icon eye"
          aria-label={(visible ? 'Hide ' : 'Show ') + label.toLowerCase()}
          onClick={() => reveal(!visible)}
        >
          {visible ? <EyeOff /> : <Eye />}
        </button>
      </div>
      {error && (
        <small id={id + '-error'} role="alert">
          {error}
        </small>
      )}
    </div>
  )
}
const origin = location.origin + '/'
export function Auth({ reset, done }: { reset: boolean; done: () => void }) {
  const [view, set] = useState<Mode>('login'),
    [message, notify] = useState('')
  const mode = reset ? 'reset' : view
  const {
    register,
    handleSubmit,
    reset: clear,
    formState: { errors, isSubmitting },
    setError,
  } = useForm<PasswordFields & { email: string }>({ shouldUnregister: true })
  function change(m: Mode) {
    set(m)
    clear()
    notify('')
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
              : `Use at least ${minimumPasswordLength} characters for your password.`}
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
        {mode === 'login' && (
          <PasswordField
            current
            label="Password"
            field={register('password', { required: 'Enter your password.' })}
            error={errors.password?.message}
          />
        )}
        {mode === 'reset' && (
          <>
            <PasswordField
              label="New password"
              field={register('password', {
                required: 'Enter a new password.',
                minLength: passwordLengthRule,
                deps: 'confirmPassword',
              })}
              error={errors.password?.message}
            />
            <PasswordField
              label="Confirm password"
              field={register('confirmPassword', { validate: matchPassword })}
              error={errors.confirmPassword?.message}
            />
          </>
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
    resetField,
    formState: { isSubmitting, errors },
  } = useForm<PasswordFields & { name: string }>({
    defaultValues: {
      name: user.user_metadata.display_name ?? '',
      password: '',
      confirmPassword: '',
    },
  })
  const submit = handleSubmit(async (v) => {
    const { error } = await api.auth.updateUser({
      data: { display_name: v.name },
      ...(v.password ? { password: v.password } : {}),
    })
    if (error) setError('root', { message: 'Update failed. Sign in again and check your details.' })
    else {
      resetField('password')
      resetField('confirmPassword')
      toast.success('Account updated')
    }
  })
  return (
    <div className="two">
      <section className="panel pad stack">
        <h2>Business preferences</h2>
        {biz.read_only ? (
          <>
            <strong>{biz.name}</strong>
            <p>
              {biz.currency} · {biz.zone}
            </p>
          </>
        ) : (
          <BusinessForm key={biz.revision} biz={biz} />
        )}
      </section>
      <div className="stack">
        {!biz.read_only && (
          <form className="panel pad stack" onSubmit={submit}>
            <h2>Account</h2>
            <label>
              Display name
              <input maxLength={70} {...register('name')} />
            </label>
            <PasswordField
              label="New password"
              placeholder="Leave blank to keep current"
              field={register('password', {
                minLength: passwordLengthRule,
                deps: 'confirmPassword',
              })}
              error={errors.password?.message}
            />
            <PasswordField
              label="Confirm password"
              placeholder="Repeat your new password"
              field={register('confirmPassword', { validate: matchPassword })}
              error={errors.confirmPassword?.message}
            />
            <small role="alert">{errors.root?.message}</small>
            <button disabled={isSubmitting}>Save account</button>
          </form>
        )}
        <section className="panel pad stack">
          <h2>Manage data</h2>
          <Link to="/categories">{biz.read_only ? 'View categories' : 'Manage categories'} →</Link>
          <Link to="/transactions?trash=1">
            {biz.read_only ? 'View deleted entries' : 'Restore deleted entries'} →
          </Link>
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
