import { useDisplayMoney } from '../native/preferences'
import { useCallback, useContext, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { monthLabel, shiftMonth, shortDate } from '../data/format'
import { parseSearchTerms, searchKey } from '../data/global-search'
import { itemOf } from '../data/model'
import type { Bill, BillType, BookData, Category, DayStat } from '../data/model'
import { triggerFeedback } from '../native/feedback'
import { DialogPresence } from './animation'
import { BillToastTarget, Confirm, Empty, Sheet, errorText, useAction } from './controls'
import { DateField } from './DatePicker'
import { OptionField } from './OptionPicker'
import { CategoryBadge, Icon, IconBadge } from './icons'
import { repository } from '../data/repository'

const pageSize = 40
const batchSize = 1500
const cachedBatches = 4
const typeFilters = [
  { id: 'all', label: '全部' },
  { id: 'expense', label: '支出' },
  { id: 'income', label: '收入' },
] as const

const periods = [
  { value: 'all', label: '全部时间' },
  { value: 'month', label: '本月' },
  { value: 'previous', label: '上月' },
  { value: 'year', label: '今年' },
  { value: 'custom', label: '自定义日期' },
]

type Match = Pick<Bill, 'id' | 'type' | 'note'>
const matchInfo = ({ id, type, note }: Match): Match => ({ id, type, note })

interface SearchState {
  rows: Bill[]
  totalCount: number
  expense: bigint
  income: bigint
  matches?: Match[]
  nextDay: number
  spare: Bill[]
  ready: boolean
}

function periodBounds(period: string, start: string, end: string, today: string) {
  const month = today.slice(0, 7)
  if (period === 'month') return { start: month + '-01', end: month + '-31' }
  if (period === 'previous') {
    const prev = shiftMonth(month, -1)
    return { start: prev + '-01', end: prev + '-31' }
  }
  if (period === 'year') {
    const year = today.slice(0, 4)
    return { start: year + '-01-01', end: year + '-12-31' }
  }
  if (period === 'custom') return { start, end }
  return { start: '', end: '\uffff' }
}

const emptyResult: SearchState = {
  rows: [], totalCount: 0, expense: 0n, income: 0n, nextDay: 0, spare: [], ready: false,
}

// 按整天取数，避免同一日期跨批次时遗漏更晚创建的账单。
async function readDays(days: DayStat[], end: number, count: number, amount?: number) {
  let start = end
  while (start > 0 && count > 0) count -= days[--start].count
  if (start === end) return { bills: [], nextDay: end }
  const from = days[start].date
  const through = days[end - 1].date
  const bills = amount === undefined ? await repository.readBillsInRange(from, through)
    : await repository.readBillsByAmount(amount, from, through)
  return {
    bills: [...bills].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)
      || (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0)),
    nextDay: start,
  }
}

export function GlobalSearch({ data, today, close, openBill, notify }: {
  data: BookData; today: string; close: () => void; openBill: (bill: Bill) => void
  notify?: (text: string, undoId?: string, failed?: boolean) => void
}) {
  const toastTarget = useContext(BillToastTarget)
  const { compactMoney, privacy } = useDisplayMoney()
  const [query, setQuery] = useState('')
  const deferredQuery = useDeferredValue(query)
  const [typeFilter, setTypeFilter] = useState<'all' | BillType>('all')
  const [period, setPeriod] = useState('all')
  const [start, setStart] = useState(today.slice(0, 7) + '-01')
  const [end, setEnd] = useState(today)
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState(() => new Map<string, Match>())
  const [batchPanel, setBatchPanel] = useState<'category' | 'note' | 'delete'>()
  const [batchNote, setBatchNote] = useState('')
  const [revision, setRevision] = useState(0)
  const scrollRef = useRef<HTMLDivElement>(null)
  const task = useAction()

  // 多次后台写入和中断的大账本扫描，回前台时合并为一次刷新。
  const refresh = useCallback(function refresh() {
    if (document.hidden) document.addEventListener('visibilitychange', refresh, { once: true })
    else setRevision(v => v + 1)
  }, [])
  useEffect(() => {
    const stop = repository.subscribeChanges(refresh)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [refresh])

  const categoryIndex = useMemo(() => {
    const byId = new Map<string, Category>()
    const catName = new Map<string, string>()
    const itemName = new Map<string, string>()
    for (const cat of data.categories) {
      byId.set(cat.id, cat)
      catName.set(cat.id, searchKey(cat.name))
      for (const item of cat.items ?? []) {
        const key = cat.id + '\0' + item.id
        itemName.set(key, searchKey(item.name))
      }
    }
    return { byId, catName, itemName }
  }, [data.categories])

  const bounds = useMemo(() => periodBounds(period, start, end, today), [period, start, end, today])
  const terms = useMemo(() => parseSearchTerms(deferredQuery), [deferredQuery])
  const isUnfiltered = terms.length === 0 && typeFilter === 'all'

  const days = useMemo(() => data.dayStats.filter(day => day.date >= bounds.start && day.date <= bounds.end),
    [data.dayStats, bounds.start, bounds.end])
  const [result, setResult] = useState(emptyResult)
  const [readError, setReadError] = useState('')
  const generation = useRef(0)
  // 只在搜索弹窗内复用最近四批。切换日期或写入账单时丢弃，避免长期持有整个账本。
  const cache = useMemo(() => ({
    batches: new Map<number, ReturnType<typeof readDays>>(),
    notes: new WeakMap<Bill, string>(),
  }), [days, revision])

  useEffect(() => {
    if (document.hidden) return refresh()
    const current = ++generation.current
    setResult(emptyResult)
    setReadError('')
    exitSelect()
    const search = async () => {
      if (isUnfiltered) {
        let totalCount = 0
        let income = 0n
        let expense = 0n
        for (const day of days) {
          totalCount += day.count
          income += BigInt(day.incomeFen)
          expense += BigInt(day.expenseFen)
        }
        const { bills, nextDay } = await readDays(days, days.length, pageSize)
        if (current === generation.current) setResult({
          rows: bills.slice(0, pageSize), spare: bills.slice(pageSize), nextDay, totalCount, income, expense, ready: true,
        })
        return
      }

      // 裸数字仍可能出现在备注、分类和项目里。只有明确带符号或货币单位的词才能缩小候选集。
      const exact = terms.find(t => t.amount !== null && (t.sign || t.currency))?.amount ?? undefined
      const needsTextMatch = terms.some(t => !(t.amount !== null && (t.sign || t.currency)))
      const matchesBill = (bill: Bill) => {
        if (typeFilter !== 'all' && bill.type !== typeFilter) return false
        if (!terms.length) return true
        let noteNorm: string | undefined
        const catNorm = needsTextMatch ? (categoryIndex.catName.get(bill.categoryId) ?? '') : ''
        const itemNorm = needsTextMatch && bill.itemId ? (categoryIndex.itemName.get(bill.categoryId + '\0' + bill.itemId) ?? '') : ''
        return terms.every(({ text, sign, amount, currency }) => {
          if (amount !== null && (sign || currency)) return (!sign || bill.type === sign) && bill.amountFen === amount
          if (bill.amountFen === amount) return true
          if (catNorm.includes(text) || itemNorm.includes(text)) return true
          if (noteNorm === undefined) {
            noteNorm = cache.notes.get(bill)
            if (noteNorm === undefined) {
              noteNorm = searchKey(bill.note)
              cache.notes.set(bill, noteNorm)
            }
          }
          return noteNorm.includes(text)
        })
      }

      const matches: Match[] = []
      const rows: Bill[] = []
      let expense = 0n
      let income = 0n
      let firstPage = false
      let end = days.length
      while (end > 0) {
        // 精确金额只读命中的账单，允许每批覆盖更多日期。
        const cached = exact === undefined ? cache.batches.get(end) : undefined
        const pending = cached ?? readDays(days, end, exact === undefined ? batchSize : batchSize * 8, exact)
        if (!cached && exact === undefined && cache.batches.size < cachedBatches) {
          const key = end
          cache.batches.set(key, pending)
          void pending.then(batch => {
            if (batch.bills.length > batchSize * 2) cache.batches.delete(key)
          }, () => cache.batches.delete(key))
        }
        const batch = await pending
        if (current !== generation.current) return
        if (document.hidden) return refresh()
        end = batch.nextDay
        for (const bill of batch.bills) {
          if (!matchesBill(bill)) continue
          if (bill.type === 'income') income += BigInt(bill.amountFen)
          else expense += BigInt(bill.amountFen)
          matches.push(matchInfo(bill))
          if (rows.length < pageSize) rows.push(bill)
        }
        if (!firstPage && rows.length === pageSize && end) {
          firstPage = true
          setResult({ ...emptyResult, rows, totalCount: matches.length })
        }
      }
      setResult({ ...emptyResult, rows, matches, totalCount: matches.length, expense, income, ready: true })
    }
    void search().catch(cause => {
      if (current === generation.current) setReadError(errorText(cause))
    })
    return () => { generation.current++ }
  }, [days, isUnfiltered, terms, typeFilter, categoryIndex, cache, refresh])

  async function loadMore() {
    if (result.matches) {
      const ids = result.matches.slice(result.rows.length, result.rows.length + pageSize).map(row => row.id)
      const rows = await repository.readBillsByIds(ids)
      setResult(prev => prev === result ? { ...prev, rows: [...prev.rows, ...rows] } : prev)
    } else {
      const { bills, nextDay } = await readDays(days, result.nextDay, pageSize - result.spare.length)
      const page = [...result.spare, ...bills]
      setResult(prev => prev === result ? {
        ...prev, rows: [...prev.rows, ...page.slice(0, pageSize)], spare: page.slice(pageSize), nextDay,
      } : prev)
    }
  }

  const groups = useMemo(() => {
    const months = new Map<string, Bill[]>()
    for (const row of result.rows) {
      const month = row.date.slice(0, 7)
      const rows = months.get(month)
      if (rows) rows.push(row)
      else months.set(month, [row])
    }
    return [...months]
  }, [result.rows])

  const selectedBillIds = useMemo(() => [...selected.keys()], [selected])
  const selectedTypes = useMemo(() => new Set([...selected.values()].map(row => row.type)), [selected])
  const singleType = selectedTypes.size === 1 ? [...selectedTypes][0] : undefined

  function resetResults() {
    exitSelect()
    if (scrollRef.current) scrollRef.current.scrollTop = 0
  }

  function exitSelect() {
    setSelecting(false)
    setSelected(new Map())
    setBatchPanel(undefined)
  }

  function toggleRow(bill: Bill) {
    setSelected(current => {
      const next = new Map(current)
      if (next.has(bill.id)) next.delete(bill.id)
      else next.set(bill.id, matchInfo(bill))
      return next
    })
  }

  async function toggleAll() {
    if (selectedBillIds.length === result.totalCount && result.totalCount > 0) {
      setSelected(new Map())
      return
    }
    let matches = result.matches ?? result.rows
    if (matches.length < result.totalCount) {
      const current = generation.current
      matches = await repository.readBillsInRange(bounds.start, bounds.end)
      if (generation.current !== current) return
    }
    const all = new Map<string, Match>()
    for (const row of matches) all.set(row.id, matchInfo(row))
    setSelected(all)
  }

  return <>
    <Sheet title="搜索账单" close={close} busy={task.busy}
      onBack={() => { if (!selecting) return false; exitSelect(); return true }}>
      <form className="search-field ledger-search-input" role="search" onSubmit={event => event.preventDefault()}>
        <Icon name="search" size={19} />
        <input type="search" value={query} autoFocus maxLength={80} aria-label="搜索账单" enterKeyHint="search"
          onKeyDown={event => {
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
            event.preventDefault()
            event.currentTarget.blur()
          }}
          placeholder="搜索备注、分类或金额" onChange={event => { setQuery(event.currentTarget.value); resetResults() }} />
        {query && <button type="button" className="icon-button" aria-label="清除搜索条件" onClick={() => { setQuery(''); resetResults() }}><Icon name="close" size={17} /></button>}
      </form>
      <div className="search-toolbar">
        <div className="search-type-chips" role="group" aria-label="收支筛选">
          {typeFilters.map(option => <button type="button" key={option.id} aria-pressed={typeFilter === option.id}
            onClick={() => { setTypeFilter(option.id); resetResults() }}>{option.label}</button>)}
        </div>
        <OptionField title="选择时间" options={periods} value={period}
          onChange={value => { setPeriod(value); resetResults() }} />
        <button type="button" className="search-batch-toggle" aria-pressed={selecting} disabled={task.busy || !result.ready || query !== deferredQuery || !result.totalCount}
          onClick={() => selecting ? exitSelect() : setSelecting(true)}>
          {selecting ? '完成' : '批量'}
        </button>
      </div>
      {period === 'custom' && <div className="search-range">
        <DateField title="开始日期" value={start} max={today}
          onChange={value => { setStart(value); if (value > end) setEnd(value); resetResults() }} />
        <span>至</span>
        <DateField title="结束日期" value={end} max={today}
          onChange={value => { setEnd(value); if (value < start) setStart(value); resetResults() }} />
      </div>}
      <div ref={scrollRef} className="sheet-scroll ledger-search">
        {result.ready && !result.totalCount ? <Empty art="search" size={88} title={data.billCount ? '没有匹配的账单' : '还没有账单'} /> : result.totalCount > 0 ? <>
          <div className="search-summary" role="status" style={result.ready ? undefined : { visibility: 'hidden' }}>
            <span>共 <b>{result.totalCount}</b> 笔</span>
            {result.expense > 0n && <span className="expense">支出 <b>{compactMoney(result.expense)}</b></span>}
            {result.income > 0n && <span className="income">收入 <b>{!privacy && '+'}{compactMoney(result.income)}</b></span>}
          </div>
          {selecting && <div className="search-select-bar">
            <button type="button" className="secondary-button" disabled={task.busy} onClick={() => void task.run(toggleAll)}>
              {selectedBillIds.length === result.totalCount ? '取消全选' : `全选 ${result.totalCount} 笔`}
            </button>
            <span>已选 <b>{selectedBillIds.length}</b> 笔</span>
          </div>}
          <section className="ledger-days search-results" aria-label="搜索结果">
            {groups.map(([month, rows]) => <section className="search-month" key={month}>
              <h3>{monthLabel(month)}</h3>
              <div className="search-rows">
                {rows.map(bill => {
                  const category = categoryIndex.byId.get(bill.categoryId)
                  const checked = selected.has(bill.id)
                  const resolvedItem = itemOf(category, bill.itemId)
                  const title = bill.note || resolvedItem?.name || category?.name || '账单'
                  const details = [category?.name, resolvedItem?.name].filter(name => name && name !== title)
                  const amount = compactMoney(bill.amountFen)
                  return <button type="button" key={bill.id} className={'record-row search-result ' + bill.type}
                    data-selected={checked || undefined} aria-pressed={selecting ? checked : undefined}
                    disabled={task.busy && selecting} onClick={() => selecting ? toggleRow(bill) : openBill(bill)}>
                    {selecting && <span className="search-check" aria-hidden="true">
                      {checked && <Icon name="check" size={14} />}
                    </span>}
                    <span className="ledger-row-category">
                      {resolvedItem?.icon ? <IconBadge appearance={resolvedItem} /> : <CategoryBadge category={category} type={bill.type} />}
                    </span>
                    <span className="row-copy"><strong>{title}</strong>
                      <small>{[shortDate(bill.date), ...new Set(details)].join(' · ')}</small>
                    </span>
                    <strong className="row-money" data-long={amount.length > 12 || undefined}>
                      <bdi>{!privacy && <span>{bill.type === 'income' ? '+¥' : '−¥'}</span>}{privacy ? amount : amount.slice(1)}</bdi>
                    </strong>
                  </button>
                })}
              </div>
            </section>)}
            {result.ready && result.totalCount > result.rows.length && <button type="button" className="secondary-button search-more" disabled={task.busy} onClick={() => void task.run(loadMore)}>
              显示更多（还有 {result.totalCount - result.rows.length} 笔）
            </button>}
          </section>
        </> : null}
        {(readError || task.error) && <p className="form-error" role="alert">{readError || task.error}</p>}
      </div>
      {selecting && <footer className="sheet-footer search-batch-footer">
        <button type="button" className="secondary-button" disabled={!selectedBillIds.length || !singleType || task.busy}
          title={!singleType && selectedBillIds.length ? '请只选支出或只选收入后再改分类' : undefined}
          onClick={() => setBatchPanel('category')}>改分类</button>
        <button type="button" className="secondary-button" disabled={!selectedBillIds.length || task.busy}
          onClick={() => { setBatchNote(selected.values().next().value?.note ?? ''); setBatchPanel('note') }}>改备注</button>
        <button type="button" className="danger-button" disabled={!selectedBillIds.length || task.busy}
          onClick={() => setBatchPanel('delete')}>删除</button>
      </footer>}
      <div ref={toastTarget} />
    </Sheet>
    <DialogPresence>
      {batchPanel === 'category' && singleType && <Sheet key="batch-cat" title={`修改 ${selectedBillIds.length} 笔分类`} compact
        busy={task.busy} close={() => setBatchPanel(undefined)}>
        <div className="sheet-scroll quick-bill-edit">
          <div className="editor-category-grid">
            {data.categories.filter(row => !row.disabled && row.type === singleType).map(row => <button type="button" key={row.id}
              disabled={task.busy} onClick={() => void task.run(async () => {
                const change = await repository.changeBillCategory(selectedBillIds, row.id)
                triggerFeedback('success')
                setBatchPanel(undefined)
                exitSelect()
                notify?.(change ? `已将 ${change.count} 笔改到「${row.name}」` : '所选账单已在该分类下', change?.id)
              })}>
              <CategoryBadge category={row} size={27} />
              <span className="editor-category-label">{row.name}</span>
            </button>)}
          </div>
          {task.error && <p className="form-error" role="alert">{task.error}</p>}
        </div>
      </Sheet>}
      {batchPanel === 'note' && <Sheet key="batch-note" title={`统一 ${selectedBillIds.length} 笔备注`} compact
        busy={task.busy} close={() => setBatchPanel(undefined)}>
        <form className="sheet-form" onSubmit={event => {
          event.preventDefault()
          void task.run(async () => {
            const change = await repository.updateBillNotes(selectedBillIds, batchNote)
            triggerFeedback('success')
            setBatchPanel(undefined)
            exitSelect()
            notify?.(change ? `已更新 ${change.count} 笔备注` : '备注没有变化', change?.id)
          })
        }}>
          <div className="sheet-scroll field-grid">
            <label className="field full-field">统一后的备注
              <input maxLength={200} placeholder="留空将清空所选账单备注" value={batchNote} autoFocus
                onChange={event => setBatchNote(event.currentTarget.value)} />
            </label>
            {task.error && <p className="form-error full-field" role="alert">{task.error}</p>}
          </div>
          <footer className="sheet-footer">
            <button type="submit" className="primary-button" disabled={task.busy}>
              {task.busy ? '更新中…' : '应用到 ' + selectedBillIds.length + ' 笔'}
            </button>
          </footer>
        </form>
      </Sheet>}
      {batchPanel === 'delete' && <Confirm key="batch-delete" title={`删除选中的 ${selectedBillIds.length} 笔账单？`}
        description="删除后可通过顶部提示条撤销。" actionLabel={`删除 ${selectedBillIds.length} 笔`}
        close={() => setBatchPanel(undefined)} action={async () => {
          const change = await repository.deleteBills(selectedBillIds)
          triggerFeedback('danger')
          exitSelect()
          notify?.(`已删除 ${change?.count ?? selectedBillIds.length} 笔账单`, change?.id)
        }} />}
    </DialogPresence>
  </>
}
