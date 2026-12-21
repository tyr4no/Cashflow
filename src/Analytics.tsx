import { useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, CalendarDays, Download, Printer, Scale } from 'lucide-react'
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts'
import { format, parseISO } from 'date-fns'
import Decimal from 'decimal.js'
import { useBook, useData } from './api'
import { Badge, Loading, Empty, Failure } from './ui'
import { Dates, Filter, Recent } from './Records'
import {
  directions,
  metrics,
  range,
  prior,
  periods,
  percent,
  pretty,
  download,
  labels,
  type Direction,
  type Group,
  type Report,
  type Totals,
} from './model'
const symbols = { credit: ArrowDownLeft, debit: ArrowUpRight, net: Scale }
function Cards({ data, prev }: { data: Report; prev?: Totals }) {
  const { fmt } = useBook()
  return (
    <div className="cards">
      {metrics.map((k) => {
        const Icon = symbols[k],
          diff = prev ? new Decimal(data[k]).minus(prev[k]) : null
        const change =
          prev && diff
            ? new Decimal(prev[k]).isZero()
              ? diff.isZero()
                ? '0%'
                : 'New'
              : (diff.gt(0) ? '+' : '') + percent(diff.toString(), prev[k])
            : '—'
        return (
          <section key={k} className={'panel metric ' + k}>
            <div className="row">
              <span className="badge">
                <Icon />
              </span>
              <span>{labels[k]}</span>
            </div>
            <h2>{fmt(data[k])}</h2>
            {prev && (
              <p>
                <b>{change}</b> vs prior period
              </p>
            )}
          </section>
        )
      })}
    </div>
  )
}
function Trends({ groups, group }: { groups: Group[]; group: string }) {
  const { fmt } = useBook()
  let balance = new Decimal(0)
  const rows = groups.map((g) => {
    balance = balance.plus(g.net)
    return {
      ...g,
      label: format(parseISO(g.day), group === 'year' ? 'yyyy' : group === 'month' ? 'MMM yy' : 'MMM d'),
      Credit: Number(g.credit),
      Debit: Number(g.debit),
      Balance: balance.toNumber(),
      exact: balance.toString(),
    }
  })
  function chart(line: boolean) {
    const axes = (
      <>
        <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 5" />
        <XAxis dataKey="label" minTickGap={24} tickLine={false} axisLine={false} tickMargin={10} />
        <YAxis
          width={48}
          tickFormatter={(n) => Intl.NumberFormat('en', { notation: 'compact' }).format(n)}
          tickLine={false}
          axisLine={false}
        />
        <Tooltip
          cursor={{ fill: 'var(--hover)' }}
          content={({ active, payload }) => {
            const r = payload?.[0]?.payload as (typeof rows)[number] | undefined
            return active && r ? (
              <div className="tip">
                {pretty(r.day)}
                {line ? (
                  <p>Balance {fmt(r.exact)}</p>
                ) : (
                  <>
                    <p className="credit">+ {fmt(r.credit)}</p>
                    <p className="debit">− {fmt(r.debit)}</p>
                  </>
                )}
              </div>
            ) : null
          }}
        />
      </>
    )
    return (
      <section className="panel pad stack">
        <div className="between wrap">
          <h2>{line ? 'Balance trend' : 'Credit vs Debit'}</h2>
          {line ? (
            <p>Cumulative in period</p>
          ) : (
            <div className="legend row">
              <span className="credit">+ Credit</span>
              <span className="debit">− Debit</span>
            </div>
          )}
        </div>
        {!rows.length ? (
          <Empty>No activity in this period</Empty>
        ) : (
          <div className="chart">
            <ResponsiveContainer width="100%" height="100%" debounce={70}>
              {line ? (
                <AreaChart data={rows} margin={{ top: 8, right: 14 }}>
                  {axes}
                  <Area
                    dataKey="Balance"
                    type="linear"
                    stroke="var(--info)"
                    strokeWidth={2.4}
                    fill="var(--info)"
                    fillOpacity={0.1}
                    dot={rows.length < 12}
                    isAnimationActive={false}
                  />
                </AreaChart>
              ) : (
                <BarChart data={rows} margin={{ top: 8, right: 8 }}>
                  {axes}
                  {['Credit', 'Debit'].map((k) => (
                    <Bar
                      key={k}
                      dataKey={k}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={32}
                      fill={'var(--' + k.toLowerCase() + ')'}
                      isAnimationActive={false}
                    />
                  ))}
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        )}
      </section>
    )
  }
  return (
    <div className="two">
      {chart(false)}
      {chart(true)}
    </div>
  )
}
function Breakdown({ data, direction }: { data: Report; direction: Direction }) {
  const { lookup, fmt } = useBook()
  const slices = data.categories
    .filter((s) => s.direction === direction)
    .map((s) => ({ ...s, cat: lookup.get(s.category), value: Number(s.total) }))
  return (
    <section className="panel pad stack">
      <h2>{direction === 'credit' ? 'Credit' : 'Debit'} by category</h2>
      {!slices.length ? (
        <Empty>No {direction} entries</Empty>
      ) : (
        <div className="breakdown">
          <div className="donut">
            <PieChart width={136} height={136}>
              <Pie
                data={slices}
                dataKey="value"
                nameKey="category"
                innerRadius={48}
                outerRadius={64}
                stroke="var(--panel)"
                isAnimationActive={false}
              >
                {slices.map((s) => (
                  <Cell key={s.category} fill={s.cat?.color} />
                ))}
              </Pie>
              <Tooltip
                content={({ payload }) => {
                  const s = payload?.[0]?.payload as (typeof slices)[number] | undefined
                  return s ? (
                    <div className="tip">
                      {s.cat?.name} {fmt(s.total)}
                    </div>
                  ) : null
                }}
              />
            </PieChart>
            <b>{slices.length}</b>
          </div>
          <div className="slices">
            {slices.map((s) => (
              <div className="row" key={s.category}>
                <Badge cat={s.cat} />
                <span className="grow">{s.cat?.name}</span>
                <strong>{fmt(s.total)}</strong>
                <p>{percent(s.total, data[direction])}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
function Summary({ data, group }: { data: Report; group: string }) {
  const { fmt } = useBook()
  return (
    <section className="panel">
      <h2 className="pad">Summary by {group}</h2>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Period start</th>
              <th>Entries</th>
              <th>Credit</th>
              <th>Debit</th>
              <th>Net balance</th>
            </tr>
          </thead>
          <tbody>
            {[...data.groups, { ...data, day: 'Total' }].map((g) => (
              <tr key={g.day}>
                <th>{g.day}</th>
                <td>{g.n}</td>
                {metrics.map((k) => (
                  <td key={k}>{fmt(g[k])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
export default function Analytics({ reports = false }: { reports?: boolean }) {
  const { day, biz, open, lookup } = useBook()
  const [period, pick] = useState('This month'),
    [custom, set] = useState(() => range(day, period, biz.week)),
    [selection, change] = useState({ category: '', direction: '' }),
    [groupOverride, groupBy] = useState<string>()
  const lifetime = period === 'Lifetime'
  const group = groupOverride ?? (lifetime ? 'month' : 'day')
  const { start, end } = period === 'Custom' ? custom : range(day, period, biz.week)
  const valid = lifetime || (!!start && !!end && start <= end && end <= day && start >= '1900-01-01')
  const filters = { ...selection, start, end, group, recent: !reports }
  const previous = valid && !lifetime ? prior(start, end) : null
  const report = useData<Report & { previous: Totals }>('report', filters, valid)
  const data = report.data
  const generated = new Date().toISOString()
  const scope = [
    biz.name,
    biz.currency,
    selection.direction || 'Both directions',
    lookup.get(selection.category)?.name || 'All categories',
    group + ' groups',
  ].join(' · ')
  function csv() {
    if (!data) return
    download(lifetime ? 'CashFlow-Lifetime' : 'CashFlow-' + start + '-' + end, [
      ['Business', biz.name],
      ['Currency', biz.currency],
      lifetime ? ['Period', 'Lifetime'] : ['Period', start, end],
      ['Generated', generated],
      ['Direction', selection.direction || 'Both'],
      ['Category', lookup.get(selection.category)?.name || 'All'],
      ['Group', group],
      ['Period start', 'Credit', 'Debit', 'Net balance', 'Count'],
      ...data.groups.map((g) => [g.day, g.credit, g.debit, g.net, g.n]),
      ['Total', data.credit, data.debit, data.net, data.n],
      ...(previous
        ? [
            ['Previous', previous.start, previous.end],
            [
              'Previous totals',
              data.previous.credit,
              data.previous.debit,
              data.previous.net,
              data.previous.n,
            ],
          ]
        : []),
      [],
      ['Category', 'Direction', 'Total', 'Share of direction', 'Count'],
      ...data.categories.map((s) => [
        lookup.get(s.category)?.name ?? '',
        s.direction,
        s.total,
        percent(s.total, data[s.direction]),
        s.n,
      ]),
    ])
  }
  return (
    <div className="stack analytics">
      <div className="between wrap controls">
        <div className="row period">
          <CalendarDays />
          <select aria-label="Period" value={period} onChange={(e) => pick(e.target.value)}>
            {periods.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
          {reports && (
            <select aria-label="Group by" value={group} onChange={(e) => groupBy(e.target.value)}>
              {['day', 'week', 'month', 'year'].map((k) => (
                <option key={k} value={k}>
                  By {k}
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="row quick">
          {reports ? (
            <>
              <button disabled={!data} onClick={csv}>
                <Download />
                CSV
              </button>
              <button disabled={!data} onClick={() => window.print()}>
                <Printer />
                Print / PDF
              </button>
            </>
          ) : (
            !biz.read_only &&
            directions.map((d) => {
              const Icon = symbols[d]
              return (
                <button className={d} key={d} onClick={() => open({ type: 'new', dir: d })}>
                  <Icon />
                  Add {d}
                </button>
              )
            })
          )}
        </div>
      </div>
      {(reports || period === 'Custom') && (
        <div className="filters controls">
          {reports && <Filter value={selection} change={change} />}
          {period === 'Custom' && (
            <Dates start={start} end={end} change={(start, end) => set({ start, end })} />
          )}
        </div>
      )}
      {!valid ? (
        <small role="alert">Choose a valid range through today.</small>
      ) : report.isPending ? (
        <Loading />
      ) : report.isError ? (
        <Failure retry={report.refetch} />
      ) : (
        data && (
          <>
            <div className="printOnly">
              <h1>CashFlow · Financial report</h1>
              {scope}
              <p>Generated {generated}</p>
            </div>
            <div className="between wrap meta">
              <span>{lifetime ? 'Lifetime' : pretty(start) + ' – ' + pretty(end)}</span>
              <span>
                {data.n} transactions · {biz.currency}
              </span>
            </div>
            <Cards data={data} prev={previous ? data.previous : undefined} />
            {previous && (
              <p className="compare">
                Compared with {pretty(previous.start)} – {pretty(previous.end)}
              </p>
            )}
            <Trends group={group} groups={data.groups} />
            <div className="two">
              {directions.map((d) => (
                <Breakdown key={d} data={data} direction={d} />
              ))}
            </div>
            {reports ? <Summary data={data} group={group} /> : <Recent data={data} />}
          </>
        )
      )}
    </div>
  )
}
