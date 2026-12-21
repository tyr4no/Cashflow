import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Pencil, Copy, Trash2, RotateCcw, Archive, ArrowUp, ArrowDown } from 'lucide-react'
import { z } from 'zod'
import { useBook, type Panel } from './api'
import { amountPattern, pretty, type Direction, type Category, type Transaction } from './model'
import { Modal, Badge, Picker, Dir, icons } from './ui'

function CategoryForm({
  cat,
  dir,
  done,
  revision,
}: {
  cat?: Category
  dir: Direction
  done: (id: string, direction: Direction) => void
  revision?: number
}) {
  const { write, busy } = useBook()
  const {
    register,
    watch,
    setValue,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<{ name: string; icon: string; color: string; direction: Direction }>({
    defaultValues: {
      name: cat?.name ?? '',
      icon: cat?.icon ?? 'Store',
      color: cat?.color ?? (dir === 'credit' ? '#34d399' : '#fb7185'),
      direction: cat?.direction ?? dir,
    },
  })
  const v = watch()
  const submit = handleSubmit(async (values) => {
    try {
      const id = await write('category', { id: cat?.id, ...values, name: values.name.trim() }, revision)
      if (id) done(id, values.direction)
    } catch (e) {
      setError('root', { message: (e as Error).message })
    }
  })
  return (
    <form onSubmit={submit} className="stack pad">
      <Dir value={v.direction} disabled={!!cat?.used} change={(d) => setValue('direction', d)} />
      {cat?.used ? <p>Direction is locked to preserve transaction history.</p> : null}
      <label>
        Category name
        <input
          placeholder="e.g. Delivery"
          required
          maxLength={60}
          {...register('name', { validate: (value) => !!value.trim() || 'Enter a name.' })}
        />
      </label>
      <div className="swatches row">
        <Badge cat={v} />
        {['#34d399', '#22d3ee', '#60a5fa', '#a78bfa', '#fbbf24', '#fb7185', '#f97316'].map((c) => (
          <button
            type="button"
            aria-label={c}
            aria-pressed={c === v.color}
            key={c}
            style={{ background: c }}
            onClick={() => setValue('color', c)}
          />
        ))}
        <input aria-label="Custom color" type="color" {...register('color')} />
      </div>
      <div className="glyphs">
        {Object.entries(icons).map(([name, Icon]) => (
          <button
            className="icon"
            key={name}
            title={name}
            aria-label={name}
            aria-pressed={v.icon === name}
            type="button"
            onClick={() => setValue('icon', name)}
          >
            <Icon />
          </button>
        ))}
      </div>
      <small role="alert">{errors.name?.message || errors.root?.message}</small>
      <button className="primary stick" disabled={busy}>
        {cat ? 'Save category' : 'Create category'}
      </button>
    </form>
  )
}
type Draft = { category: string; direction: Direction; amount: string; description: string; day: string }
export function Editor({ panel }: { panel: Panel }) {
  const { day, cats, lookup, busy, write, open, biz } = useBook()
  const { cat, tx, type } = panel
  const edit = type === 'edit'
  const [creating, set] = useState(type === 'category')
  const [id] = useState(() => (edit ? tx!.id : crypto.randomUUID()))
  const [revision, rev] = useState(panel.revision)
  const {
    register,
    watch,
    setValue,
    handleSubmit,
    setError,
    clearErrors,
    formState: { errors },
  } = useForm<Draft>({
    defaultValues: {
      direction: tx?.direction ?? panel.dir ?? 'credit',
      amount: tx?.amount ?? '',
      category: tx && (edit || !lookup.get(tx.category)?.archived) ? tx.category : '',
      day: edit ? tx?.day : day,
      description: tx?.description ?? '',
    },
  })
  const v = watch()
  function close() {
    if (!busy) open(null)
  }
  const done = (cid: string, direction: Direction) => {
    if (type === 'category') {
      open(null)
      return
    }
    set(false)
    setValue('direction', direction)
    setValue('category', cid)
    clearErrors('category')
    rev((old) => (old === undefined ? undefined : old + 1))
  }
  const submit = handleSubmit(async (values) => {
    const valid = z
      .string()
      .regex(amountPattern)
      .refine((a) => /[1-9]/.test(a))
      .safeParse(values.amount.trim())
    if (!values.category) return setError('category', { message: 'Select or create a category.' })
    if (!valid.success)
      return setError('amount', { message: 'Enter a positive amount with up to two decimals.' })
    try {
      if (await write(edit ? 'edit' : 'new', { ...values, id, amount: valid.data }, revision)) open(null)
    } catch (e) {
      setError('root', { message: (e as Error).message })
    }
  })
  if (tx && type === 'details') return <Details tx={tx} revision={revision} />
  const nested = creating && type !== 'category'
  return (
    <Modal
      title={
        creating
          ? cat
            ? 'Edit category'
            : 'Create category'
          : edit
            ? 'Edit transaction'
            : type === 'duplicate'
              ? 'Duplicate transaction'
              : 'Add transaction'
      }
      busy={busy}
      back={nested}
      close={nested ? () => set(false) : close}
    >
      {creating ? (
        <CategoryForm cat={cat} dir={v.direction} done={done} revision={revision} key="category" />
      ) : (
        <form onSubmit={submit} key="entry" className="stack pad">
          <Dir
            value={v.direction}
            change={(d) => {
              if (d !== v.direction) {
                setValue('direction', d)
                setValue('category', '')
                clearErrors()
              }
            }}
          />
          <div className="field">
            Category
            <Picker
              options={cats.filter(
                (c) => c.direction === v.direction && (!c.archived || (edit && tx?.category === c.id)),
              )}
              value={v.category}
              choose={(cid) => {
                setValue('category', cid)
                clearErrors('category')
              }}
              create={() => set(true)}
            />
            <small role="alert">{errors.category?.message}</small>
          </div>
          <label>
            Amount ({biz.currency})
            <input
              className="amount"
              inputMode="decimal"
              placeholder="0.00"
              required
              {...register('amount', { setValueAs: (s: string) => s.replace(',', '.') })}
            />
            <small role="alert">{errors.amount?.message}</small>
          </label>
          <label>
            Date
            <input required type="date" max={day} min="1900-01-01" {...register('day')} />
          </label>
          <label>
            Description (optional)
            <input placeholder="Add a short description" maxLength={200} {...register('description')} />
          </label>
          <small role="alert">{errors.root?.message}</small>
          <button disabled={busy} className="primary stick">
            {busy ? 'Saving…' : 'Save transaction'}
          </button>
        </form>
      )}
    </Modal>
  )
}
function Details({ tx, revision }: { tx: Transaction; revision?: number }) {
  const { biz, fmt, open, lookup, write, busy } = useBook()
  const [remove, confirm] = useState(false),
    [error, fail] = useState('')
  async function change() {
    try {
      if (await write(tx.deleted ? 'restore' : 'delete', { id: tx.id })) open(null)
    } catch (e) {
      fail((e as Error).message)
    }
  }
  return (
    <Modal
      title={remove ? 'Delete transaction?' : 'Transaction details'}
      busy={busy}
      close={() => (remove ? confirm(false) : open(null))}
    >
      <div className="pad stack">
        <div className="row">
          <Badge cat={lookup.get(tx.category)} />
          {tx.category_name}
        </div>
        <h1 className={tx.direction}>
          {tx.direction === 'credit' ? '+' : '−'}
          {fmt(tx.amount)}
        </h1>
        <p>{pretty(tx.day)}</p>
        <div>{tx.description}</div>
        {biz.read_only ? null : tx.deleted ? (
          <button disabled={busy} onClick={change}>
            <RotateCcw />
            Restore transaction
          </button>
        ) : remove ? (
          <>
            <p>This removes the entry from all totals. You can restore it in Settings.</p>
            <button className="danger" disabled={busy} onClick={change}>
              Move to deleted
            </button>
          </>
        ) : (
          <>
            <button onClick={() => open({ type: 'edit', tx, revision })}>
              <Pencil />
              Edit
            </button>
            <button onClick={() => open({ type: 'duplicate', tx })}>
              <Copy />
              Duplicate
            </button>
            <button className="debit" onClick={() => confirm(true)}>
              <Trash2 />
              Delete
            </button>
          </>
        )}
        <small role="alert">{error}</small>
      </div>
    </Modal>
  )
}
export const actions = {
  up: ArrowUp,
  down: ArrowDown,
  edit: Pencil,
  archive: Archive,
  restore: RotateCcw,
  remove: Trash2,
}
