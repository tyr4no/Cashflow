import { useRef, useEffect, useState, type ReactNode } from 'react'
import {
  X,
  Store,
  Globe,
  Truck,
  Wallet,
  Package,
  House,
  Zap,
  Droplets,
  Wifi,
  Users,
  Car,
  Wrench,
  Monitor,
  Megaphone,
  Receipt,
  Box,
  Sparkles,
  Shapes,
  User,
  Heart,
  Coffee,
  ShoppingBag,
  Gift,
  Plane,
  Book,
  Utensils,
  Phone,
  Landmark,
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Inbox,
  RotateCcw,
  Plus,
} from 'lucide-react'
import type { Category, Direction } from './model'
export const icons = {
  Store,
  Globe,
  Truck,
  Wallet,
  Package,
  House,
  Zap,
  Droplets,
  Wifi,
  Users,
  Car,
  Wrench,
  Monitor,
  Megaphone,
  Receipt,
  Box,
  Sparkles,
  Shapes,
  User,
  Heart,
  Coffee,
  ShoppingBag,
  Gift,
  Plane,
  Book,
  Utensils,
  Phone,
  Landmark,
}
export function Badge({ cat }: { cat?: Pick<Category, 'icon' | 'color'> }) {
  const Icon = cat && Object.hasOwn(icons, cat.icon) ? icons[cat.icon as keyof typeof icons] : Shapes
  return (
    <span className="badge" style={{ color: cat?.color, background: cat?.color + '19' }}>
      <Icon />
    </span>
  )
}
export function Logo() {
  return (
    <div className="flex items-center gap-2 brand">
      <img src="/mark.svg" alt="" width="32" height="32" />
      CashFlow
    </div>
  )
}
export function Loading() {
  return <div className="skeleton" role="status" aria-label="Loading" />
}
export function Failure({ retry }: { retry: () => unknown }) {
  return (
    <div role="alert" className="empty">
      Unable to load records. Check your connection and Supabase setup.
      <button onClick={retry}>
        <RotateCcw />
        Try again
      </button>
    </div>
  )
}
export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="empty">
      <Inbox />
      {children}
    </div>
  )
}
export function Modal({
  title,
  close,
  children,
  back,
  busy,
}: {
  title: string
  close: () => void
  children: ReactNode
  back?: boolean
  busy?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const outside = useRef(false)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
      onPointerDown={(e) => {
        outside.current = e.target === e.currentTarget
      }}
      onClick={(e) => {
        if (!busy && outside.current && e.target === e.currentTarget) close()
      }}
    >
      <div>
        <header className="row">
          {back && (
            <button className="icon" disabled={busy} aria-label="Back" onClick={close}>
              <ArrowLeft />
            </button>
          )}
          <h2 className="grow">{title}</h2>
          <button className="icon" disabled={busy} aria-label="Close" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
export function Dir({
  value,
  change,
  disabled,
}: {
  value: Direction
  change: (d: Direction) => void
  disabled?: boolean
}) {
  return (
    <div className="seg">
      {(['credit', 'debit'] as const).map((d) => (
        <button
          type="button"
          key={d}
          disabled={disabled}
          aria-pressed={d === value}
          className={d}
          onClick={() => change(d)}
        >
          {d === 'credit' ? (
            <>
              <ArrowDownLeft />
              Credit (+)
            </>
          ) : (
            <>
              <ArrowUpRight />
              Debit (−)
            </>
          )}
        </button>
      ))}
    </div>
  )
}
export function Picker({
  options,
  value,
  choose,
  create,
  all,
}: {
  options: Category[]
  value: string
  choose: (id: string) => void
  create?: () => void
  all?: boolean
}) {
  const [shown, set] = useState<false | 'browse' | 'search'>(false),
    [q, search] = useState('')
  const tap = useRef<{ button: HTMLButtonElement; x: number; y: number } | null>(null)
  const trigger = useRef<HTMLButtonElement>(null),
    container = useRef<HTMLDivElement>(null)
  const current = options.find((c) => c.id === value)
  const filtered = options.filter((c) => c.name.toLowerCase().includes(q.trim().toLowerCase()))
  useEffect(() => {
    if (!shown) return
    const away = (e: Event) => {
      if (!container.current?.contains(e.target as Node)) set(false)
    }
    document.addEventListener('pointerdown', away)
    document.addEventListener('focusin', away)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('focusin', away)
    }
  }, [shown])
  function pick(id: string) {
    choose(id)
    set(false)
    trigger.current?.focus({ preventScroll: true })
  }
  return (
    <div
      className="picker"
      ref={container}
      onKeyDown={(e) => {
        if (shown && e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          set(false)
          trigger.current?.focus()
        }
      }}
    >
      <button
        type="button"
        className="pick"
        aria-expanded={!!shown}
        ref={trigger}
        onClick={(e) => {
          // Keep the software keyboard closed until a touch user requests search.
          const browse =
            e.detail !== 0 && !window.matchMedia('(hover: hover) and (pointer: fine)').matches
          if (!shown && browse) e.currentTarget.focus({ preventScroll: true })
          search('')
          set(shown ? false : browse ? 'browse' : 'search')
        }}
      >
        {current && <Badge cat={current} />}
        <span className="truncate">{current?.name ?? (all ? 'All categories' : 'Choose category')}</span>
        <ChevronRight className="ml-auto rotate-90" />
      </button>
      {shown && (
        <div
          className="options"
          onTouchStart={(e) => {
            const button = (e.target as Element).closest('button')
            const point = e.touches[0]
            tap.current =
              button && e.touches.length === 1 ? { button, x: point.clientX, y: point.clientY } : null
          }}
          onTouchMove={(e) => {
            const start = tap.current
            const point = e.touches[0]
            if (
              start &&
              (e.touches.length !== 1 ||
                Math.hypot(point.clientX - start.x, point.clientY - start.y) > 8)
            )
              tap.current = null
          }}
          onTouchCancel={() => {
            tap.current = null
          }}
          onTouchEnd={(e) => {
            const start = tap.current
            tap.current = null
            if (!start || e.touches.length || !e.cancelable) return
            const point = e.changedTouches[0]
            if (!start.button.contains(document.elementFromPoint(point.clientX, point.clientY))) return
            // Activate the original row before Safari can blur or retarget the tap.
            // Cancel its follow-up click so it cannot hit the form underneath.
            e.preventDefault()
            start.button.click()
          }}
          onMouseDown={(e) => {
            if ((e.target as Element).closest('button')) e.preventDefault()
          }}
        >
          <input
            autoFocus={shown === 'search'}
            placeholder="Search categories"
            aria-label="Search categories"
            value={q}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                const exact = filtered.find((c) => c.name.toLowerCase() === q.trim().toLowerCase())
                if (exact || filtered.length === 1) pick((exact ?? filtered[0]).id)
              }
            }}
            onChange={(e) => search(e.target.value)}
          />
          {create && (
            <button
              type="button"
              className="link"
              onClick={() => {
                set(false)
                create()
              }}
            >
              <Plus />
              Create category
            </button>
          )}
          <div>
            {all && (
              <button type="button" onClick={() => pick('')}>
                All categories
              </button>
            )}
            {filtered.map((c) => (
              <button type="button" key={c.id} onClick={() => pick(c.id)}>
                <Badge cat={c} />
                {c.name}
                {c.archived ? ' (archived)' : ''}
                <span className={'ml-auto ' + c.direction}>{c.direction === 'credit' ? '+' : '−'}</span>
              </button>
            ))}
            {!filtered.length && <p>No matching categories</p>}
          </div>
        </div>
      )}
    </div>
  )
}
export function Pager({ page, count, set }: { page: number; count: number; set: (n: number) => void }) {
  if (count < 2) return null
  return (
    <div className="row justify-end pad">
      <button className="icon" aria-label="Previous page" disabled={!page} onClick={() => set(page - 1)}>
        <ChevronLeft />
      </button>
      {page + 1} / {count}
      <button
        className="icon"
        aria-label="Next page"
        disabled={page >= count - 1}
        onClick={() => set(page + 1)}
      >
        <ChevronRight />
      </button>
    </div>
  )
}
