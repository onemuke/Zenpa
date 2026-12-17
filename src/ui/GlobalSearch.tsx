import { useDisplayMoney } from '../native/preferences'
import { useContext, useMemo, useState } from 'react'
import { monthLabel, shortDate, summarize } from '../data/format'
import { searchBills, searchKey } from '../data/global-search'
import { itemOf } from '../data/model'
import type { Bill, BillType, Snapshot } from '../data/model'
import { triggerFeedback } from '../native/feedback'
import { DialogPresence } from './animation'
import { BillToastTarget, Confirm, Empty, Sheet, useAction } from './controls'
import { DateField } from './DatePicker'
import { OptionField } from './OptionPicker'
import { CategoryBadge, Icon, IconBadge } from './icons'
import { useRepository } from './RepositoryProvider'

const pageSize = 40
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

export function GlobalSearch({ data, today, close, openBill, notify }: {
  data: Snapshot; today: string; close: () => void; openBill: (bill: Bill) => void
  notify?: (text: string, undoId?: string, failed?: boolean) => void
}) {
  const toastTarget = useContext(BillToastTarget)
  const { compactMoney, privacy } = useDisplayMoney()
  const repository = useRepository()
  const [query, setQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState<'all' | BillType>('all')
  const [period, setPeriod] = useState('all')
  const [start, setStart] = useState(today.slice(0, 7) + '-01')
  const [end, setEnd] = useState(today)
  const [limit, setLimit] = useState(pageSize)
  const [selecting, setSelecting] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [batchPanel, setBatchPanel] = useState<'category' | 'note' | 'delete'>()
  const [batchNote, setBatchNote] = useState('')
  const task = useAction()

  const index = useMemo(() => {
    const categories = new Map(data.categories.map(row => [row.id, row]))
    return [...data.bills].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
      .map(bill => {
        const category = categories.get(bill.categoryId)
        const item = itemOf(category, bill.itemId)
        return { row: { bill, category, item }, fields: [bill.note, item?.name ?? '', category?.name ?? ''].map(searchKey) }
      })
  }, [data.bills, data.categories])

  const matches = useMemo(() => searchBills(index, query, { type: typeFilter, period, start, end, today }),
    [index, query, typeFilter, period, start, end, today])
  const groups = useMemo(() => {
    const months = new Map<string, typeof matches>()
    for (const row of matches.slice(0, limit)) {
      const month = row.bill.date.slice(0, 7)
      const rows = months.get(month)
      if (rows) rows.push(row)
      else months.set(month, [row])
    }
    return [...months]
  }, [matches, limit])
  const summary = useMemo(() => summarize(matches.map(row => row.bill)), [matches])
  const selectedRows = useMemo(() => matches.filter(({ bill }) => selectedIds.has(bill.id)), [matches, selectedIds])
  const selectedBillIds = useMemo(() => selectedRows.map(({ bill }) => bill.id), [selectedRows])
  const selectedTypes = useMemo(() => new Set(selectedRows.map(({ bill }) => bill.type)), [selectedRows])
  const singleType = selectedTypes.size === 1 ? [...selectedTypes][0] : undefined

  function resetResults() {
    setLimit(pageSize)
    exitSelect()
  }

  function exitSelect() {
    setSelecting(false)
    setSelectedIds(new Set())
    setBatchPanel(undefined)
  }

  function toggleRow(id: string) {
    setSelectedIds(current => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleAll() {
    if (selectedBillIds.length === matches.length) setSelectedIds(new Set())
    else setSelectedIds(new Set(matches.map(({ bill }) => bill.id)))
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
        <button type="button" className="search-batch-toggle" aria-pressed={selecting} disabled={!matches.length && !selecting}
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
      <div className="sheet-scroll ledger-search" key={[query, typeFilter, period, start, end].join(':')}>
        {!matches.length ? <Empty icon={<Icon name="search" />} title={data.bills.length ? '没有匹配的账单' : '还没有账单'} /> : <>
          <div className="search-summary" role="status">
            <span>共 <b>{matches.length}</b> 笔</span>
            {summary.expense > 0n && <span className="expense">支出 <b>{compactMoney(summary.expense)}</b></span>}
            {summary.income > 0n && <span className="income">收入 <b>{!privacy && '+'}{compactMoney(summary.income)}</b></span>}
          </div>
          {selecting && <div className="search-select-bar">
            <button type="button" className="secondary-button" onClick={toggleAll}>
              {selectedBillIds.length === matches.length ? '取消全选' : `全选 ${matches.length} 笔`}
            </button>
            <span>已选 <b>{selectedBillIds.length}</b> 笔</span>
          </div>}
          <section className="ledger-days search-results" aria-label="搜索结果">
            {groups.map(([month, rows]) => <section className="search-month" key={month}>
              <h3>{monthLabel(month)}</h3>
              <div className="search-rows">
                {rows.map(({ bill, category, item }) => {
                  const checked = selectedIds.has(bill.id)
                  const title = bill.note || item?.name || category?.name || '账单'
                  const details = [category?.name, item?.name].filter(name => name && name !== title)
                  const amount = compactMoney(bill.amountFen)
                  return <button type="button" key={bill.id} className={'record-row search-result ' + bill.type}
                    data-selected={checked || undefined} aria-pressed={selecting ? checked : undefined}
                    onClick={() => selecting ? toggleRow(bill.id) : openBill(bill)}>
                    {selecting && <span className="search-check" aria-hidden="true">
                      {checked && <Icon name="check" size={14} />}
                    </span>}
                    <span className="ledger-row-category">
                      {item?.icon ? <IconBadge appearance={item} /> : <CategoryBadge category={category} type={bill.type} />}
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
            {matches.length > limit && <button type="button" className="secondary-button search-more" onClick={() => setLimit(value => value + pageSize)}>
              显示更多（还有 {matches.length - limit} 笔）
            </button>}
          </section>
        </>}
        {task.error && <p className="form-error" role="alert">{task.error}</p>}
      </div>
      {selecting && <footer className="sheet-footer search-batch-footer">
        <button type="button" className="secondary-button" disabled={!selectedBillIds.length || !singleType || task.busy}
          title={!singleType && selectedBillIds.length ? '请只选支出或只选收入后再改分类' : undefined}
          onClick={() => setBatchPanel('category')}>改分类</button>
        <button type="button" className="secondary-button" disabled={!selectedBillIds.length || task.busy}
          onClick={() => { setBatchNote(selectedRows[0]?.bill.note ?? ''); setBatchPanel('note') }}>改备注</button>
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
