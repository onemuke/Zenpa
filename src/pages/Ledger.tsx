import { Icon } from '../ui/icons'
import { AnimatePresence, LayoutGroup, m } from 'motion/react'
import { useMemo, useState } from 'react'
import { assetPositions } from '../data/assets'
import { budgetUsage, monthlySpending } from '../data/budgets'
import { emptyFilters, queryBills } from '../data/bill-query'
import type { BillFilters } from '../data/bill-query'
import type { HomeModule } from '../data/home-preferences'
import { summarize } from '../data/format'
import { billTypeLabels, billTypes } from '../data/model'
import type { Bill, Snapshot } from '../data/model'
import { Confirm, Empty, MonthControl, PageHeader, Select, TypeSwitch, useAction } from '../ui/controls'
import { DialogPresence, motionEase, motionTime, rowMotion, useAnimationPreference } from '../ui/animation'
import { AnimatedMoney } from '../ui/animated-data'
import { CategoryPicker } from '../ui/QuickEntryControls'
import { useRepository } from '../ui/RepositoryProvider'
import { BillDay } from '../ui/BillDay'

export function Ledger({ data, month, today, onMonth, newBill, editBill, shortcut, noticeCount, filters, setFilters, expanded, setExpanded, notify, undo }: {
  data: Snapshot; month: string; today: string; onMonth: (value: string) => void; newBill: () => void
  editBill: (bill: Bill) => void; shortcut: (value: 'accounts' | 'assets' | 'budgets' | 'calendar' | 'subscriptions') => void
  noticeCount: number
  filters: BillFilters; setFilters: React.Dispatch<React.SetStateAction<BillFilters>>
  expanded: boolean; setExpanded: React.Dispatch<React.SetStateAction<boolean>>
  notify: (text: string, undoId?: string) => void
  undo: { id?: string; busy: boolean; action: (undoId: string) => void }
}) {
  const [selection, setSelection] = useState<Set<string>>()
  const [batch, setBatch] = useState<{ kind: 'delete' | 'category'; ids: string[]; type?: Bill['type'] }>()
  const batchTask = useAction()
  const maskTask = useAction()
  const { order, hidden, maskAmounts } = data.settings.home
  const showAsset = !hidden.includes('assets')
  const assets = useMemo(() => showAsset ? assetPositions(data, today) : undefined, [showAsset, data, today])
  const repository = useRepository()
  const monthBills = useMemo(() => data.bills.filter(bill => bill.date.startsWith(month)), [data.bills, month])
  const { income, expense, balance } = useMemo(() => summarize(monthBills), [monthBills])
  const overBudgets = useMemo(() => {
    const spending = monthlySpending(monthBills, month)
    return data.budgets.filter(row => row.month === month && budgetUsage(row, spending).over).length
  }, [data.budgets, monthBills, month])
  const categories = data.categories.filter(category => filters.type === 'all' || category.type === filters.type)
  const selectedCategory = categories.some(category => category.id === filters.categoryId) ? filters.categoryId : ''
  const searching = Object.keys(filters).some(key => filters[key as keyof BillFilters] !== emptyFilters[key as keyof BillFilters])
  const activeAdvanced = [filters.accountId, filters.tagId, filters.start, filters.end, filters.minimum, filters.maximum].filter(Boolean).length
  const { groups, count, error } = useMemo(() => {
    const { results, error } = queryBills(data.bills, month, { ...filters, categoryId: selectedCategory })
    const days = new Map<string, Bill[]>()
    for (const bill of results) {
      const existing = days.get(bill.date)
      if (existing) existing.push(bill)
      else days.set(bill.date, [bill])
    }
    return { groups: [...days], count: results.length, error }
  }, [data.bills, month, filters, selectedCategory])

  function update(partial: Partial<BillFilters>) { setFilters(value => ({ ...value, ...partial })) }

  const visible = groups.flatMap(([, bills]) => bills)
  const selected = visible.filter(bill => selection?.has(bill.id))
  const selectType = selected[0]?.type
  const sameType = selectType && selected.every(bill => bill.type === selectType)
  const batchIds = selected.map(bill => bill.id)
  const todayOnly = filters.start === today && filters.end === today

  function toggleBill(id: string) {
    setSelection(previous => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const displayMoney = (amount: bigint, className?: string) => maskAmounts
    ? <span className={className} aria-label="金额已隐藏">••••</span>
    : <AnimatedMoney className={className} amount={amount} />
  const modules: Record<HomeModule, React.ReactNode> = {
    cashflow: <section key="cashflow" className="balance-card" aria-label="月度账单汇总">
        <div className="balance-top">
          <div><span className="balance-label">当月结余</span>{displayMoney(balance, 'balance-value')}</div>
          <span className="balance-mark"><Icon name="receipt" size={28} /></span>
        </div>
        <div className="balance-pair">
          <div><span><Icon name="arrow-down-left" size={17} /> 收入</span>{displayMoney(income)}</div>
          <div><span><Icon name="arrow-up-right" size={17} /> 支出</span>{displayMoney(expense)}</div>
        </div>
      </section>,
    assets: <button key="assets" type="button" className="card record-row home-assets" onClick={() => shortcut('assets')}>
      <span className="record-icon"><Icon name="chart" size={21} /></span>
      <span className="row-copy"><strong>当前净资产</strong><small>总资产 {displayMoney(assets?.totalAssets ?? 0n)}</small></span>
      {displayMoney(assets?.net ?? 0n, 'row-money')}
      <Icon name="caret-right" className="row-chevron" size={16} />
    </button>,
    shortcuts: <div key="shortcuts" className="shortcuts" aria-label="快捷入口">
        <button type="button" onClick={() => shortcut('accounts')}><Icon name="wallet" size={20} />账户</button>
        <button type="button" onClick={() => shortcut('budgets')} aria-label={overBudgets ? '预算，' + overBudgets + ' 项已超出' : undefined}>
          <Icon name="gauge" size={19} />预算{overBudgets > 0 && <span className="count-badge budget-badge" aria-hidden="true">{overBudgets}</span>}
        </button>
        <button type="button" onClick={() => shortcut('calendar')}><Icon name="calendar" size={19} />日历</button>
        <button type="button" onClick={() => shortcut('subscriptions')}>
          <Icon name="repeat" size={20} />{noticeCount ? '订阅提醒' : '订阅'}
          {!!noticeCount && <span className="count-badge">{noticeCount}</span>}
        </button>
      </div>,
  }
  return (
    <>
      <PageHeader title="账单" action={<div className="home-header-actions">
        <button type="button" className="icon-button" aria-label={maskAmounts ? '显示首页金额' : '隐藏首页金额'}
          aria-pressed={maskAmounts} disabled={maskTask.busy}
          onClick={() => void maskTask.run(() => repository.saveHome({ maskAmounts: !maskAmounts }))}>
          <Icon name={maskAmounts ? 'hide' : 'show'} size={19} />
        </button>
        <MonthControl month={month} onChange={onMonth} />
      </div>} />
      {maskTask.error && <p className="form-error" role="alert">{maskTask.error}</p>}
      {order.filter(module => !hidden.includes(module)).map(module => modules[module])}
      <section className="ledger-section" aria-label="账单明细">
        <div className="section-heading ledger-heading"><h2>账单明细</h2>
          <div className="ledger-actions">
            {undo.id && <button type="button" className="text-action" onClick={() => { if (undo.id) undo.action(undo.id) }} disabled={undo.busy}>撤销</button>}
            <button type="button" className="text-action" aria-pressed={todayOnly}
              onClick={() => {
                if (!todayOnly) onMonth(today.slice(0, 7))
                update({ start: todayOnly ? '' : today, end: todayOnly ? '' : today })
              }}>今天</button>
            {!!count && <button type="button" className="text-action" onClick={() => setSelection(selection ? undefined : new Set())}>
              {selection ? '取消多选' : '多选'}
            </button>}
            <span aria-live="polite">{searching ? '找到 ' : ''}{count} 笔</span>
          </div>
        </div>
        <div className="filters">
          <label className="search-field">
            <Icon name="search" size={17} />
            <input type="search" aria-label="搜索备注" placeholder="搜索备注" value={filters.note}
              onChange={event => update({ note: event.currentTarget.value })} />
          </label>
          <div className="filter-row">
            <TypeSwitch value={filters.type} onChange={type => update({ type, categoryId: '' })} all />
            <div className="category-filter">
              <Select aria-label="按分类筛选" value={selectedCategory} onChange={event => update({ categoryId: event.currentTarget.value })}>
                <option value="">所有分类</option>
                {filters.type === 'all' ? billTypes.map(type => <optgroup key={type} label={billTypeLabels[type]}>
                  {categories.filter(category => category.type === type).map(category =>
                    <option key={category.id} value={category.id}>{category.name}</option>)}
                </optgroup>) : categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
              </Select>
            </div>
            <button className="secondary-button advanced-toggle" type="button" aria-label="高级筛选"
              aria-expanded={expanded} aria-controls="advanced-filters" onClick={() => setExpanded(value => !value)}>
              <Icon name="filter" size={16} />{activeAdvanced ? <span className="count-badge">{activeAdvanced}</span> : null}
            </button>
          </div>
        </div>
        {expanded && <div id="advanced-filters" className="card advanced-filters field-grid" aria-label="高级筛选条件">
          <label className="field">起始日期<input type="date" min="0001-01-01" max="9999-12-31" value={filters.start}
            onChange={event => update({ start: event.currentTarget.value })} /></label>
          <label className="field">结束日期<input type="date" min="0001-01-01" max="9999-12-31" value={filters.end}
            onChange={event => update({ end: event.currentTarget.value })} /></label>
          <label className="field">最低金额（元）<input inputMode="decimal" placeholder="不限" value={filters.minimum}
            onChange={event => update({ minimum: event.currentTarget.value })} /></label>
          <label className="field">最高金额（元）<input inputMode="decimal" placeholder="不限" value={filters.maximum}
            onChange={event => update({ maximum: event.currentTarget.value })} /></label>
          <label className="field full-field">账户<Select value={filters.accountId} onChange={event => update({ accountId: event.currentTarget.value })}>
            <option value="">所有账户</option>{data.accounts.map(account => <option key={account.id} value={account.id}>{account.name}</option>)}
          </Select></label>
          {data.tags.length > 0 && <label className="field full-field">标签<Select value={filters.tagId} onChange={event => update({ tagId: event.currentTarget.value })}>
            <option value="">所有标签</option>{data.tags.map(tag => <option key={tag.id} value={tag.id}>{tag.name}</option>)}
          </Select></label>}
        </div>}
        {searching && <div className="filter-info">
          {(filters.start || filters.end) && <span>日期范围 {filters.start || '最早'} ～ {filters.end || '最晚'}</span>}
          <button type="button" className="secondary-button" onClick={() => setFilters(emptyFilters)}>清空筛选</button>
        </div>}
        {error && <p className="form-error" role="alert">{error}</p>}
        {selection && <div className="card ledger-selection">
          <span role="status">已选 {selected.length} 笔</span>
          <button type="button" className="text-action"
            onClick={() => setSelection(new Set(selected.length === visible.length ? [] : visible.map(bill => bill.id)))}>
            {selected.length && selected.length === visible.length ? '取消全选' : '全选'}
          </button>
          <button type="button" className="secondary-button" disabled={!sameType || batchTask.busy}
            onClick={() => setBatch({ kind: 'category', ids: batchIds, type: selectType })}>改分类</button>
          <button type="button" className="secondary-button danger-text" disabled={!selected.length || batchTask.busy}
            onClick={() => setBatch({ kind: 'delete', ids: batchIds })}>删除</button>
        </div>}
        {batchTask.error && <p className="form-error" role="alert">{batchTask.error}</p>}
        <DialogPresence>{batch?.kind === 'delete' && <Confirm key="batch" title={'删除选中的 ' + batch.ids.length + ' 笔账单？'}
          description="删除后可撤销本次操作。" actionLabel="删除账单" close={() => setBatch(undefined)} action={async () => {
            const change = await repository.deleteBills(batch.ids)
            setSelection(undefined)
            if (change) notify('已删除 ' + change.count + ' 笔账单', change.id)
          }} />}</DialogPresence>
        <DialogPresence>{batch?.kind === 'category' && <CategoryPicker key="category" categories={data.categories.filter(row => row.type === batch.type)}
          selected="" close={() => setBatch(undefined)} choose={category => void batchTask.run(async () => {
            const change = await repository.changeBillCategory(batch.ids, category)
            setSelection(undefined)
            if (change) notify('已修改 ' + change.count + ' 笔账单的分类', change.id)
          })} />}</DialogPresence>
        <LedgerDays key={JSON.stringify([month, filters, selectedCategory])} groups={groups} data={data} editBill={editBill} today={today} mask={maskAmounts} selection={selection && { ids: selection, toggle: toggleBill }} />
        {!groups.length && <div className="card">
          <Empty icon={searching ? <Icon name="search" /> : <Icon name="receipt" />} title={searching ? '没有匹配的账单' : '这个月还没有账单'}>
            {!searching && <button type="button" className="secondary-button" onClick={newBill}><Icon name="plus" size={17} />记一笔</button>}
          </Empty>
        </div>}
      </section>
    </>
  )
}

function LedgerDays({ groups, data, editBill, today, selection, mask }: {
  groups: [string, Bill[]][]; data: Snapshot; editBill: (bill: Bill) => void; today: string; mask: boolean
  selection?: { ids: Set<string>; toggle: (id: string) => void }
}) {
  const { reduced } = useAnimationPreference()
  return <LayoutGroup><div className="bill-days">
    <AnimatePresence initial={false} mode="popLayout">
      {groups.map(([date, bills], index) => {
        const animated = !reduced && index < 6
        return <m.div key={date} className="bill-group" layout={animated ? 'position' : false}
          {...(animated && rowMotion)} exit={animated ? { ...rowMotion.exit, pointerEvents: 'none' } : undefined}
          transition={{ duration: animated ? motionTime.row : 0, ease: motionEase }}>
          <BillDay date={date} bills={bills} data={data} editBill={editBill} animateRows={animated} today={today} mask={mask} selection={selection} />
        </m.div>
      })}
    </AnimatePresence>
  </div></LayoutGroup>
}
