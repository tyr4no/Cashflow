import { createClient, type User } from '@supabase/supabase-js'
import { createContext, useContext, useEffect, useState } from 'react'
import { QueryClient, useQuery } from '@tanstack/react-query'
import type { Database, Json } from './database'
import type { Business, Category, Filters, Transaction, Direction } from './model'
import { toast } from 'sonner'
const url = import.meta.env.VITE_SUPABASE_URL?.trim(),
  key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
export const configured = Boolean(
  key?.startsWith('sb_publishable_') &&
  /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$|^http:\/\/127\.0\.0\.1:\d+$/.test(url),
)
export const api = createClient<Database>(
  configured ? url : 'http://127.0.0.1',
  configured ? key : 'missing',
  { auth: { detectSessionInUrl: configured, persistSession: configured } },
)
export const cache = new QueryClient({
  defaultOptions: { queries: { staleTime: 30000, retry: 1, gcTime: 120000 } },
})
export async function read<T>(b: string | null, op: string, p: Filters = {}) {
  const { data, error } = await api.rpc('cash_read', { b, op, p })
  if (error) throw Error('Could not load records. Check your connection and database setup.')
  return data as T
}
export type Payload = Record<string, Json | undefined>
export async function save(biz: Business | null, op: string, p: Payload, revision = biz?.revision) {
  if (!navigator.onLine) throw Error('You are offline. Reconnect before saving.')
  const { data, error } = await api.rpc('cash_write', {
    op,
    p,
    b: biz?.id ?? null,
    expected: revision ?? null,
  })
  if (error) {
    if (error.message === 'read_only') {
      void cache.invalidateQueries({ queryKey: ['home'] })
      throw Error('Your account is read-only. Contact your administrator to restore editing.')
    }
    const errors: Record<string, string> = {
      conflict: 'Records changed. Reopen this form and check the latest entries.',
      currency: 'Currency is locked once a transaction has been recorded.',
      date: 'Use today or an earlier date.',
      amount: 'Enter a positive amount with up to two decimals.',
      category: 'Choose an active category in this direction.',
      denied: 'You do not have access to this business.',
    }
    throw Error(
      error.code === '23505'
        ? 'This name is already used in that direction.'
        : error.code === '23503'
          ? 'This category has history. Archive it to keep existing entries.'
          : Object.hasOwn(errors, error.message)
            ? errors[error.message]
            : 'Could not confirm the save. Check your connection and history before retrying.',
    )
  }
  return data
}
export type Panel = {
  type: 'new' | 'edit' | 'details' | 'duplicate' | 'category' | 'more' | 'quick'
  tx?: Transaction
  cat?: Category
  dir?: Direction
  revision?: number
}
type Workspace = {
  biz: Business
  user: User
  cats: Category[]
  lookup: Map<string, Category>
  day: string
  fmt: (v: string) => string
  open: (p: Panel | null) => void
  busy: boolean
  write: (op: string, p: Payload, expected?: number) => Promise<string | null>
}
export const Context = createContext<Workspace>(null!)
export const useBook = () => useContext(Context)
export function useData<T>(op: string, p: Filters = {}, enabled = true) {
  const { biz } = useBook()
  return useQuery({
    queryKey: ['book', biz.id, biz.revision, op, p],
    enabled,
    queryFn: () => read<T>(biz.id, op, p),
  })
}
export function useDebounce(value: string) {
  const [v, set] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => set(value), 260)
    return () => clearTimeout(timer)
  }, [value])
  return v
}
export async function logout() {
  const { error } = await api.auth.signOut({ scope: 'local' })
  if (error) toast.error('Sign out failed. Check your connection.')
  else cache.clear()
}
