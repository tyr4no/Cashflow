import { useState } from 'react'
import { toast } from 'sonner'
import { Plus } from 'lucide-react'
import { useData, useBook } from './api'
import type { Category } from './model'
import { Empty, Badge, Failure, Loading, Modal } from './ui'
import { actions } from './Editor'
export default function Categories() {
  const { biz, busy, open, write, fmt } = useBook()
  const result = useData<Category[]>('categories')
  const [q, search] = useState(''),
    [archived, set] = useState(false),
    [remove, confirm] = useState<Category>(),
    [error, fail] = useState('')
  if (result.isPending) return <Loading />
  if (result.isError) return <Failure retry={result.refetch} />
  const list = result.data.filter(
    (c) => c.archived === archived && c.name.toLowerCase().includes(q.toLowerCase().trim()),
  )
  async function act(action: string, c: Category) {
    if (action === 'edit') return open({ type: 'category', cat: c })
    if (action === 'remove' && !remove) {
      fail('')
      confirm(c)
      return
    }
    try {
      if (
        await write(
          action === 'restore' ? 'archive' : ['up', 'down'].includes(action) ? 'move' : action,
          { id: c.id, move: action },
        )
      )
        confirm(undefined)
    } catch (e) {
      if (remove) fail((e as Error).message)
      else toast.error((e as Error).message)
    }
  }
  return (
    <div className="stack">
      <div className="between wrap">
        <div>
          <h2>Organize your cashbook</h2>
          <p>All-time activity · Archived categories keep their history.</p>
        </div>
        {!biz.read_only && (
          <button className="primary" onClick={() => open({ type: 'category' })}>
            <Plus />
            New category
          </button>
        )}
      </div>
      <section className="panel">
        <div className="between pad wrap">
          <input
            className="search"
            type="search"
            placeholder="Search categories"
            aria-label="Search categories"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
          <div className="seg">
            <button aria-pressed={!archived} onClick={() => set(false)}>
              Active
            </button>
            <button aria-pressed={archived} onClick={() => set(true)}>
              Archived
            </button>
          </div>
        </div>
        {!list.length && <Empty>No categories here</Empty>}
        {list.map((c, i) => (
          <div className="catrow" key={c.id}>
            <Badge cat={c} />
            <div className="grow">
              <strong>{c.name}</strong>
              <p>{c.count} transactions</p>
            </div>
            <strong className={c.direction}>
              {c.direction === 'credit' ? '+' : '−'}
              {fmt(c.total ?? '0')}
            </strong>
            {!biz.read_only && (
              <div className="row tools">
                {Object.entries(actions)
                  .filter(([k]) =>
                    k === 'archive'
                      ? !archived
                      : k === 'restore'
                        ? archived
                        : k === 'remove'
                          ? !c.used
                          : true,
                  )
                  .map(([k, Icon]) => (
                    <button
                      key={k}
                      className="icon"
                      aria-label={k + ' ' + c.name}
                      title={k}
                      disabled={
                        busy ||
                        (k === 'up' && (!!q || i === 0)) ||
                        (k === 'down' && (!!q || i === list.length - 1))
                      }
                      onClick={() => act(k, c)}
                    >
                      <Icon />
                    </button>
                  ))}
              </div>
            )}
          </div>
        ))}
      </section>
      {!biz.read_only && remove && (
        <Modal title="Delete unused category?" close={() => confirm(undefined)} busy={busy}>
          <div className="pad stack">
            Permanently delete {remove.name}?<small role="alert">{error}</small>
            <button disabled={busy} className="danger" onClick={() => act('remove', remove)}>
              Delete category
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
