import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Download, SlidersHorizontal } from 'lucide-react'
import { useBook, useData, useDebounce, read } from './api'
import { Dates, Filter, Rows, useOrdering } from './Records'
import { csvText, downloadCsv, type Filters, metrics, labels, amountPattern, type Report } from './model'
import { Loading, Failure, Pager } from './ui'
import Decimal from 'decimal.js'
const initial = { direction: '', category: '', start: '', end: '', min: '', max: '', search: '' }
export default function History() {
  const { biz, fmt, day } = useBook()
  const [params, setParams] = useSearchParams()
  const trash = params.has('trash')
  const [f, set] = useState(initial),
    [page, go] = useState(0),
    [more, toggle] = useState(false),
    [exporting, busy] = useState(false)
  const { sorting, order } = useOrdering()
  const change = (patch: Partial<typeof f>) => {
    set({ ...f, ...patch })
    go(0)
  }
  const filters = { ...f, search: useDebounce(f.search), trash, ...sorting }
  const invalid =
    (f.start && f.end && f.start > f.end) ||
    [f.start, f.end].some((d) => d && (d < '1900-01-01' || d > day)) ||
    [f.min, f.max].some((a) => a && !amountPattern.test(a)) ||
    (f.min && f.max && new Decimal(f.min).gt(f.max))
  const result = useData<Report>('list', { ...filters, offset: page * 25 }, !invalid)
  const active = Object.values(f).filter(Boolean).length
  async function exportAll() {
    busy(true)
    try {
      const parts: BlobPart[] = [
        csvText([
          ['Business', biz.name],
          ['Currency', biz.currency],
          ['Generated', new Date().toISOString()],
          ['Selection', JSON.stringify(filters)],
          ['Date', 'Direction', 'Category', 'Description', 'Amount'],
        ]),
      ]
      let offset = 0
      let cursor: Filters = {}
      const count = result.data?.n ?? 0
      while (offset < count) {
        const { rows } = await read<Pick<Report, 'rows'>>(biz.id, 'list', {
          ...filters,
          ...cursor,
          limit: 500,
          exportRevision: biz.revision,
        })
        const last = rows.at(-1)
        if (!last) throw Error()
        const batch = rows.map((t) => [t.day, t.direction, t.category_name, t.description, t.amount])
        parts.push(new Blob(['\r\n', csvText(batch).slice(1)]))
        offset += rows.length
        cursor =
          filters.sort === 'day' && !filters.asc
            ? { afterDay: last.day, afterTime: last.created_at, afterId: last.id }
            : { offset }
      }
      if (offset !== count) throw Error()
      const latest = await read<{ revision: number }>(biz.id, 'home')
      if (latest.revision !== biz.revision) throw Error()
      downloadCsv(trash ? 'deleted' : 'transactions', parts)
    } catch {
      toast.error('Export interrupted. Refresh and retry.')
    } finally {
      busy(false)
    }
  }
  return (
    <div className="stack">
      <div className="between wrap">
        <div className="seg">
          {['History', 'Deleted'].map((label, i) => (
            <button
              key={label}
              aria-pressed={trash === !!i}
              onClick={() => {
                go(0)
                setParams(i ? { trash: '1' } : {})
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          disabled={!result.data?.n || exporting || filters.search !== f.search}
          onClick={exportAll}
        >
          <Download />
          {exporting ? 'Exporting…' : 'Export CSV'}
        </button>
      </div>
      <div className="toolbar">
        <input
          type="search"
          aria-label="Search"
          placeholder="Search category or description"
          value={f.search}
          onChange={(e) => change({ search: e.target.value })}
        />
        <button onClick={() => toggle(!more)} aria-expanded={more}>
          <SlidersHorizontal /> Filters {active || ''}
        </button>
        {!!active && (
          <button className="link" onClick={() => change(initial)}>
            Clear all
          </button>
        )}
      </div>
      {more && (
        <section className="panel pad filters">
          <Filter value={f} change={change} />
          <Dates start={f.start} end={f.end} change={(start, end) => change({ start, end })} />
          {(['min', 'max'] as const).map((k) => (
            <label key={k}>
              {k === 'min' ? 'Minimum' : 'Maximum'} amount
              <input
                inputMode="decimal"
                value={f[k]}
                onChange={(e) => change({ [k]: e.target.value })}
              />
            </label>
          ))}
        </section>
      )}
      {trash && (
        <p>
          Deleted entries are excluded from financial reports.{' '}
          {!biz.read_only && 'Select one to restore it.'}
        </p>
      )}
      {invalid ? (
        <small role="alert">Check your date range and amount limits.</small>
      ) : result.isPending ? (
        <Loading />
      ) : result.isError ? (
        <Failure retry={result.refetch} />
      ) : (
        <>
          <div className="mini panel pad">
            {metrics.map((k) => (
              <div key={k}>
                <p>{labels[k]}</p>
                <strong className={k}>{fmt(result.data[k])}</strong>
              </div>
            ))}
          </div>
          <section className="panel">
            <div className="between pad">
              <h2>
                {result.data.n} {trash ? 'deleted entries' : 'transactions'}
              </h2>
              <p>Select to {biz.read_only ? 'view details' : trash ? 'restore' : 'view or edit'}</p>
            </div>
            <Rows
              data={result.data}
              sort={(sort) => {
                order({ sort, asc: sorting.sort === sort ? !sorting.asc : true })
                go(0)
              }}
            />
            <Pager count={Math.ceil(result.data.n / 25)} page={page} set={go} />
          </section>
        </>
      )}
    </div>
  )
}
