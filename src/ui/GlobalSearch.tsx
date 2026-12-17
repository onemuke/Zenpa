import { useDisplayMoney } from '../native/preferences'
import { useMemo, useState } from 'react'
import { shortDate, summarize } from '../data/format'
import { searchBills, searchKey } from '../data/global-search'
import { itemOf } from '../data/model'
import type { Bill, BillType, Snapshot } from '../data/model'
import { triggerFeedback } from '../native/feedback'
import { DialogPresence } from './animation'
import { Confirm, Empty, Sheet, useAction } from './controls'
import { CategoryBadge, Icon } from './icons'
import { useRepository } from './RepositoryProvider'

const pageSize = 40
const typeFilters = [
  { id: 'all', label: '全部' },
  { id: 'expense', label: '支出' },
  { id: 'income', label: '收入' },
] as const

export function GlobalSearch({ data, close, openBill, notify }: {
  data: Snapshot; close: () => void; openBill: (bill: Bill) => void
  notify?: (text: string, undoId?: string, failed?: boolean) => void
}) {
  const { money, compactMoney, privacy } = useDisplayMoney()
  const repository = useRepository()
  const [query, setQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState<'all' | BillType>('all')
  const [limit, setLimit] = useState(pageSize)
  const [selecting, setSelecting] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const [batchPanel, setBatchPanel] = useState<'category' | 'note' | 'delete'>()
  const [batchNote, setBatchNote] = useState('')
  const task = useAction()

  const index = useMemo(() => {
    const categories = new Map(data.categories.map(row => [row.id, row]))
    const accounts = new Map(data.accounts.map(row => [row.id, row.name]))
    return [...data.bills].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
      .map(bill => {
        const category = categories.get(bill.categoryId)
        return { row: { bill, category, account: accounts.get(bill.accountId) }, fields: [bill.note, itemOf(category, bill.itemId)?.name ?? '', category?.name ?? ''].map(searchKey) }
      })
  }, [data.bills, data.categories, data.accounts])

  const matches = useMemo(() => {
    const rows = searchBills(index, query)
    return typeFilter === 'all' ? rows : rows.filter(({ bill }) => bill.type === typeFilter)
  }, [index, query, typeFilter])

  const summary = useMemo(() => summarize(matches.map(row => row.bill)), [matches])
  const selectedRows = useMemo(() => matches.filter(({ bill }) => selectedIds.has(bill.id)), [matches, selectedIds])
  const selectedBillIds = useMemo(() => selectedRows.map(({ bill }) => bill.id), [selectedRows])
  const selectedTypes = useMemo(() => new Set(selectedRows.map(({ bill }) => bill.type)), [selectedRows])
  const singleType = selectedTypes.size === 1 ? [...selectedTypes][0] : undefined

  function update(value: string) {
    setQuery(value)
    setLimit(pageSize)
    setSelectedIds(new Set())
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
      <div className="sheet-scroll ledger-search">
        <form className="search-field" role="search" onSubmit={event => event.preventDefault()}>
          <Icon name="search" size={19} />
          <input type="search" value={query} autoFocus maxLength={80} aria-label="搜索账单" enterKeyHint="search"
            onKeyDown={event => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
              event.preventDefault()
              event.currentTarget.blur()
            }}
            placeholder="搜索备注、分类或金额" onChange={event => update(event.currentTarget.value)} />
          {query && <button type="button" className="icon-button" aria-label="清除搜索条件" onClick={() => update('')}><Icon name="close" size={17} /></button>}
        </form>
        {!!query.trim() && <div className="search-toolbar">
          <div className="search-type-chips" role="group" aria-label="收支筛选">
            {typeFilters.map(option => <button type="button" key={option.id} aria-pressed={typeFilter === option.id}
              onClick={() => { setTypeFilter(option.id); setSelectedIds(new Set()) }}>{option.label}</button>)}
          </div>
          {matches.length > 0 && <button type="button" className="search-batch-toggle" aria-pressed={selecting}
            onClick={() => selecting ? exitSelect() : setSelecting(true)}>
            {selecting ? '完成' : '批量整理'}
          </button>}
        </div>}
        {!!query.trim() && (!matches.length ? <Empty icon={<Icon name="search" />} title="没有匹配的账单" /> : <>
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
          <section aria-label="搜索结果">
            {matches.slice(0, limit).map(({ bill, category }) => {
              const checked = selectedIds.has(bill.id)
              return <button type="button" key={bill.id} className="record-row search-result"
                data-selected={checked || undefined}
                onClick={() => selecting ? toggleRow(bill.id) : openBill(bill)}>
                {selecting && <span className="search-check" aria-hidden="true">
                  {checked && <Icon name="check" size={14} />}
                </span>}
                <CategoryBadge category={category} type={bill.type} />
                <span className="row-copy"><strong>{bill.note || itemOf(category, bill.itemId)?.name || category?.name || '账单'}</strong>
                  <small>{[shortDate(bill.date), category?.name, bill.note && itemOf(category, bill.itemId)?.name].filter(Boolean).join(' · ')}</small>
                </span>
                <strong className={'row-money ' + bill.type}>{privacy ? '••••' : (bill.type === 'income' ? '+' : '−') + money(bill.amountFen)}</strong>
              </button>
            })}
            {matches.length > limit && <button type="button" className="secondary-button search-more" onClick={() => setLimit(value => value + pageSize)}>
              显示更多（还有 {matches.length - limit} 笔）
            </button>}
          </section>
        </>)}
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
