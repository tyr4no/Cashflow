import type { Database } from './database'
import Decimal from 'decimal.js'
import {
  format,
  parseISO,
  startOfWeek,
  subDays,
  startOfMonth,
  startOfQuarter,
  startOfYear,
  subMonths,
  subYears,
  differenceInCalendarDays,
} from 'date-fns'
export type Business = Database['public']['Tables']['businesses']['Row'] & { read_only?: boolean }
export type Category = Pick<
  Database['public']['Tables']['categories']['Row'],
  'id' | 'direction' | 'name' | 'color' | 'icon' | 'archived'
> & {
  used?: number
  count?: number
  total?: string
}
export type Direction = 'credit' | 'debit'
export type Transaction = {
  id: string
  category: string
  category_name: string
  direction: Direction
  amount: string
  day: string
  description: string
  deleted: boolean
  created_at: string
}
export type Totals = { credit: string; debit: string; net: string; n: number }
export type Group = Totals & { day: string }
export type Slice = { category: string; direction: Direction; total: string; n: number }
export type Report = Totals & { groups: Group[]; categories: Slice[]; rows: Transaction[] }
export type Filters = Record<string, string | number | boolean>
export const labels = { credit: 'Total Credit', debit: 'Total Debit', net: 'Net Balance' }
export const metrics = ['credit', 'debit', 'net'] as const
export const directions = ['credit', 'debit'] as const
export const today = (zone: string, now = new Date()) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
export const iso = (date: Date) => format(date, 'yyyy-MM-dd')
export const pretty = (d: string) => format(parseISO(d), 'MMM d, yyyy')
export const periods = [
  'Today',
  'Yesterday',
  'Last 7 days',
  'Last 30 days',
  'This week',
  'Last week',
  'This month',
  'Last month',
  'This quarter',
  'This year',
  'Last year',
  'Lifetime',
  'Custom',
]
export function range(day: string, period: string, week: number) {
  if (period === 'Lifetime') return { start: '', end: '' }
  const now = parseISO(day),
    month = startOfMonth(now),
    year = startOfYear(now),
    mon = startOfWeek(now, { weekStartsOn: week as 0 | 1 | 6 })
  const spans: Record<string, Date[]> = {
    Today: [now],
    Yesterday: [subDays(now, 1), subDays(now, 1)],
    'Last 7 days': [subDays(now, 6)],
    'Last 30 days': [subDays(now, 29)],
    'This week': [mon],
    'Last week': [subDays(mon, 7), subDays(mon, 1)],
    'This month': [month],
    'Last month': [subMonths(month, 1), subDays(month, 1)],
    'This quarter': [startOfQuarter(now)],
    'This year': [year],
    'Last year': [subYears(year, 1), subDays(year, 1)],
  }
  const [start, end = now] = spans[period] ?? [month]
  return { start: iso(start), end: iso(end) }
}
export function prior(start: string, end: string) {
  const from = parseISO(start)
  return {
    start: iso(subDays(from, differenceInCalendarDays(parseISO(end), from) + 1)),
    end: iso(subDays(from, 1)),
  }
}
Decimal.set({ precision: 40 })
export function money(value: string, currency: string) {
  const n = new Decimal(value)
  const prefix =
    currency === 'USD' ? '$' : currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : currency + ' '
  return (
    (n.lt(0) ? '−' : '') +
    prefix +
    n
      .abs()
      .toFixed(2)
      .replace(/\B(?=(\d{3})+\.)/g, ',')
  )
}
export const percent = (a: string, b: string) =>
  new Decimal(b).isZero()
    ? '—'
    : new Decimal(a).times(100).div(new Decimal(b).abs()).toDecimalPlaces(1).toString() + '%'
export const amountPattern = /^(?:\d{1,12})(?:\.\d{1,2})?$/
export function csvText(rows: (string | number)[][]) {
  return (
    '\uFEFF' +
    rows
      .map((row) =>
        row
          .map((v) => {
            const s = String(v)
            const safe =
              typeof v === 'string' &&
              /^[\s\u0000-\u001f]*[=+@\-＝＋－＠]/.test(s) &&
              !/^-[0-9]+(\.[0-9]+)?$/.test(s)
                ? "'" + s
                : s
            return '"' + safe.replaceAll('"', '""') + '"'
          })
          .join(','),
      )
      .join('\r\n')
  )
}
export function download(name: string, rows: (string | number)[][]) {
  downloadCsv(name, [csvText(rows)])
}
export function downloadCsv(name: string, parts: BlobPart[]) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob(parts, { type: 'text/csv;charset=utf-8' }))
  link.download = name + '.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
