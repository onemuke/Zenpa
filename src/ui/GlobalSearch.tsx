import { useEffect, useMemo, useState } from 'react'
import { money, shortDate } from '../data/format'
import { indexSearchBills, searchBills } from '../data/global-search'
import type { SearchBill } from '../data/global-search'
import { workspaceRepository } from '../data/repository'
import { Empty, errorText, Sheet, useAction } from './controls'
import { CategoryBadge, Icon } from './icons'

const pageSize = 40

export function GlobalSearch({ recent, close, openBill }: {
  recent: string[]
  close: () => void
  openBill: (row: SearchBill) => Promise<void>
}) {
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(pageSize)
  const [rows, setRows] = useState<SearchBill[]>()
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const task = useAction()
  useEffect(() => {
    const live = workspaceRepository.observeSearch(setRows, cause => setError(errorText(cause)))
    return () => live.unsubscribe()
  }, [attempt])
  const searchIndex = useMemo(() => rows && indexSearchBills(rows), [rows])
  const matches = useMemo(() => searchIndex && searchBills(searchIndex, query), [query, searchIndex])
  const term = query.trim()
  function update(value: string) {
    setQuery(value)
    setLimit(pageSize)
  }
  return <Sheet title="搜索账单" close={close} busy={task.busy}>
    <div className="sheet-scroll">
      <form className="search-field" role="search" onSubmit={event => {
        event.preventDefault()
        if (term) void task.run(() => workspaceRepository.rememberSearch(term))
      }}>
        <Icon name="search" size={19} />
        <input type="search" value={query} autoFocus maxLength={80} aria-label="搜索所有账本"
          placeholder="备注、分类、账户、标签、金额、项目" onChange={event => update(event.currentTarget.value)} />
        {query && <button type="button" className="icon-button" aria-label="清除搜索条件" onClick={() => update('')}><Icon name="close" size={17} /></button>}
      </form>
      {task.error && <p className="form-error" role="alert">{task.error}</p>}
      {!term && !!recent.length && <section>
        <div className="section-heading search-heading"><h3>最近搜索</h3>
          <button type="button" disabled={task.busy} className="text-action" onClick={() => void task.run(() => workspaceRepository.rememberSearch(''))}>清空</button>
        </div>
        <div className="search-recent">{recent.map(value => <button type="button" className="tag-option" key={value} onClick={() => update(value)}>{value}</button>)}</div>
      </section>}
      {!!term && (error ? <div role="alert">
        <p className="form-error">{error}</p>
        <button type="button" className="secondary-button" onClick={() => { setError(''); setAttempt(value => value + 1) }}>重新加载</button>
      </div> : !matches ? <p className="load-state" role="status">正在查找账单…</p> : !matches.length ?
        <Empty icon={<Icon name="search" />} title="没有匹配的账单" /> :
        <section aria-label="搜索结果">
          <div className="section-heading search-heading"><span aria-live="polite">{matches.length} 笔账单</span></div>
          {matches.slice(0, limit).map(row => {
            const { bill, category, account, book, tags } = row
            return <button type="button" key={bill.id} className="record-row search-result" disabled={task.busy}
              onClick={() => void task.run(async () => {
                await workspaceRepository.rememberSearch(term)
                await openBill(row)
              })}>
              <CategoryBadge category={category} type={bill.type} />
              <span className="row-copy"><strong>{bill.note || category?.name || '账单'}</strong>
                <small>{[book.name, shortDate(bill.date), category?.name, account?.name, ...tags.map(tag => tag.name)].filter(Boolean).join(' · ')}</small>
              </span>
              <strong className={'row-money ' + bill.type}>{bill.type === 'income' ? '+' : '−'}{money(bill.amountFen)}</strong>
            </button>
          })}
          {matches.length > limit && <button type="button" className="secondary-button search-more" onClick={() => setLimit(value => value + pageSize)}>显示更多</button>}
        </section>)}
    </div>
  </Sheet>
}
