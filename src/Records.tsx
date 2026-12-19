import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpDown, ArrowRight, ChevronRight } from 'lucide-react'
import { useBook } from './api'
import { pretty, type Report } from './model'
import { Badge, Empty, Picker } from './ui'
export type Selection = { direction: string; category: string }
export function Filter({ value, change }: { value: Selection; change: (s: Selection) => void }) {
  const { cats } = useBook()
  return (
    <>
      <select
        aria-label="Direction"
        value={value.direction}
        onChange={(e) => change({ direction: e.target.value, category: '' })}
      >
        <option value="">Both directions</option>
        <option value="credit">Credit (+)</option>
        <option value="debit">Debit (−)</option>
      </select>
      <Picker
        all
        options={cats.filter((c) => !value.direction || c.direction === value.direction)}
        value={value.category}
        choose={(category) => change({ ...value, category })}
      />
    </>
  )
}
export function Dates({
  start,
  end,
  change,
}: {
  start: string
  end: string
  change: (start: string, end: string) => void
}) {
  const { day } = useBook()
  return (
    <>
      <label>
        From
        <input
          type="date"
          min="1900-01-01"
          max={end || day}
          value={start}
          onChange={(e) => change(e.target.value, end)}
        />
      </label>
      <label>
        Through
        <input
          type="date"
          min={start || '1900-01-01'}
          max={day}
          value={end}
          onChange={(e) => change(start, e.target.value)}
        />
      </label>
    </>
  )
}
export function useOrdering() {
  const [sorting, order] = useState({ sort: 'day', asc: false })
  return { sorting, order }
}
export function Rows({ data, sort }: { data: Report; sort?: (s: string) => void }) {
  const { fmt, lookup, open } = useBook()
  if (!data.rows.length) return <Empty>No entries for this selection</Empty>
  return (
    <div className="entries">
      {sort && (
        <div className="entry heading">
          {['category', 'description', 'day', 'amount'].map((s) =>
            s === 'description' ? (
              <span key={s}>Description</span>
            ) : (
              <button key={s} onClick={() => sort(s)}>
                {s === 'day' ? 'Date' : s}
                <ArrowUpDown />
              </button>
            ),
          )}
        </div>
      )}
      {data.rows.map((tx, i) => (
        <div key={tx.id}>
          {data.rows[i - 1]?.day !== tx.day && <p className="mobile datehead">{pretty(tx.day)}</p>}
          <button className="entry" onClick={() => open({ type: 'details', tx })}>
            <span className="row">
              <Badge cat={lookup.get(tx.category)} />
              <span className="truncate">{tx.category_name}</span>
            </span>
            <span className={tx.description ? 'muted truncate' : 'desktop muted truncate'}>
              {tx.description || '—'}
            </span>
            <span className="desktop muted">{pretty(tx.day)}</span>
            <strong className={tx.direction}>
              {tx.direction === 'credit' ? '+' : '−'}
              {fmt(tx.amount)}
            </strong>
            <ChevronRight className="desktop muted" />
          </button>
        </div>
      ))}
    </div>
  )
}
export function Recent({ data }: { data: Report }) {
  return (
    <section className="panel">
      <div className="between pad">
        <h2>Recent transactions</h2>
        <Link className="row" to="/transactions">
          View all <ArrowRight />
        </Link>
      </div>
      <Rows data={data} />
    </section>
  )
}
