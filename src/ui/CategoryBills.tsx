import '../styles/statistics.css'
import { useDisplayMoney } from '../native/preferences'
import { type CSSProperties, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { daysInMonth, monthLabel, shiftMonth, shortDate } from '../data/format'
import { itemOf } from '../data/model'
import type { Bill, BillType, Category } from '../data/model'
import { categoryMonthlyTrend, itemBreakdown } from '../data/statistics'
import type { CategoryBreakdown, StatsGranularity, periodOptions } from '../data/statistics'
import { BillToastTarget, Empty, Sheet } from './controls'
import { CategoryBadge, Icon, IconBadge, RecordIcon } from './icons'
import { useRepository } from './RepositoryProvider'

const detailPageSize = 60

function CategoryItems({ groups, itemId, select }: {
  groups: ReturnType<typeof itemBreakdown>; itemId?: string; select: (id?: string) => void
}) {
  const { compactMoney } = useDisplayMoney()
  const rail = useRef<HTMLDivElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [overflow, setOverflow] = useState(false)
  useLayoutEffect(() => {
    const strip = rail.current
    if (!strip || expanded) return
    const measure = () => {
      setOverflow(strip.scrollWidth > strip.clientWidth)
      const active = strip.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
      strip.scrollLeft = active ? active.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2 : 0
    }
    const observer = new ResizeObserver(measure)
    observer.observe(strip)
    measure()
    return () => observer.disconnect()
  }, [expanded, itemId, groups])
  function choose(id?: string) {
    select(id === itemId ? undefined : id)
    setExpanded(false)
  }
  return <div className="stats-items" role="group" aria-label="项目筛选">
    <button type="button" className="stats-items-all" aria-pressed={!itemId} onClick={() => choose()}>全部</button>
    <div className="item-chips" data-expanded={expanded || undefined} ref={rail}>
      {groups.map(row => <button type="button" key={row.id} aria-pressed={itemId === row.id}
        onClick={() => choose(row.id)}>
        {row.icon && <RecordIcon name={row.icon} size={23} />}
        <span>{row.name}<small>{compactMoney(row.amountFen)}</small></span>
      </button>)}
    </div>
    {overflow && <button type="button" className="stats-items-toggle" aria-expanded={expanded}
      aria-label={expanded ? '收起项目' : '展开全部项目'} onClick={() => setExpanded(!expanded)}>
      <Icon name="caret-down" size={20} />
    </button>}
  </div>
}

function CategoryTrend({ trend }: { trend: ReturnType<typeof categoryMonthlyTrend> }) {
  const { compactMoney } = useDisplayMoney()
  const [index, setIndex] = useState(trend.rows.length - 1)
  const active = trend.rows[index]
  const peak = trend.rows.findIndex(row => row.amountFen === trend.maxFen)
  return <section className="stats-cat-trend">
    <header><span>近 {trend.rows.length} 个月趋势</span>
      <span>{monthLabel(active.month)} <strong>{compactMoney(active.amountFen)}</strong></span>
    </header>
    <div className="stats-cat-bars" style={{ '--months': trend.rows.length } as CSSProperties}>
      {trend.rows.map((bar, i) => {
        const pct = Number(bar.amountFen * 100n / trend.maxFen)
        return <div key={bar.month} className="stats-cat-bar" data-active={i === index || undefined} aria-hidden="true">
          <span className="stats-cat-track">
            <i style={{ height: bar.amountFen ? Math.max(5, pct) + '%' : 0 }} />
            {i === peak && <b>峰</b>}
          </span>
          <small>{bar.label.replace('月', '')}</small>
        </div>
      })}
      <input type="range" min={0} max={trend.rows.length - 1} value={index} aria-label="查看月份金额"
        aria-valuetext={monthLabel(active.month) + ' ' + compactMoney(active.amountFen)}
        onChange={event => setIndex(event.currentTarget.valueAsNumber)} />
    </div>
  </section>
}

export function CategoryBills({ budget = false, allowance, category, categories, endMonth, period, granularity, type, close, editBill }: {
  budget?: boolean; allowance?: bigint; category: CategoryBreakdown; categories: Map<string, Category>; endMonth: string
  period: ReturnType<typeof periodOptions>[number]; granularity: StatsGranularity
  type: BillType; close: () => void; editBill: (bill: Bill) => void
}) {
  const repository = useRepository()
  const toastTarget = useContext(BillToastTarget)
  const { compactMoney, privacy } = useDisplayMoney()
  const [sort, setSort] = useState<'amount' | 'date'>('date')
  const [descending, setDescending] = useState(true)
  const [grouped, setGrouped] = useState(false)
  const [limit, setLimit] = useState(detailPageSize)
  const [trendBills, setTrendBills] = useState<Bill[]>([])
  const panel = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const list = panel.current
    // 以全部流水的初始高度为准，筛选和折叠时保持弹窗位置。
    if (list) list.style.height = list.scrollHeight + 'px'
  }, [])
  const [itemId, setItemId] = useState<string>()
  const groups = useMemo(() => itemBreakdown(category), [category])
  const selected = groups.find(row => row.id === itemId)
  const rows = selected?.bills ?? category.bills
  const canGroup = !selected && groups.length > 0
  const showGroups = canGroup && grouped
  const categoryIds = useMemo(
    () => [...new Set(category.category ? [category.category.id] : category.bills.map(row => row.categoryId))],
    [category.category, category.bills],
  )
  const categoryIdsKey = categoryIds.join('\0')
  useEffect(() => {
    if (!categoryIds.length) { setTrendBills([]); return }
    let active = true
    const available = Math.min(12, (Number(endMonth.slice(0, 4)) - 1) * 12 + Number(endMonth.slice(5)))
    const start = shiftMonth(endMonth, 1 - available) + '-01'
    const end = endMonth + '-' + daysInMonth(endMonth)
    void repository.readBillsByCategories(categoryIds, start, end).then(fetched => {
      if (!active) return
      setTrendBills(budget ? fetched.filter(row => row.type === 'expense' && !row.excludeBudget) : fetched)
    })
    return () => { active = false }
  }, [repository, categoryIdsKey, endMonth, budget])

  const sortBills = useMemo(() => {
    return (bills: Bill[]) => [...bills].sort((a, b) => {
      const byDate = (a.date < b.date ? 1 : a.date > b.date ? -1 : 0) || (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0)
      const difference = sort === 'amount' ? b.amountFen - a.amountFen : byDate
      return (descending ? difference : -difference) || byDate
    })
  }, [sort, descending])
  const sortedRows = useMemo(() => sortBills(rows), [rows, sortBills])
  const ungroupedRows = useMemo(
    () => showGroups ? sortBills(rows.filter(bill => !itemOf(category.category, bill.itemId))) : [],
    [showGroups, rows, category.category, sortBills],
  )

  const dateLabel = (date: string) => (granularity === 'week' ? Number(date.slice(0, 4)) + '年' : '') + shortDate(date)
  function renderRows(bills: Bill[], inGroup = false) {
    return bills.map(bill => {
      const parent = categories.get(bill.categoryId)
      const item = itemOf(parent, bill.itemId)
      const date = <><time dateTime={bill.date}>{dateLabel(bill.date)}</time>{bill.excludeBudget && ' · 不计预算'}</>
      const title = inGroup ? bill.note : [item?.name, bill.note].filter(Boolean).join(' · ') || parent?.name || category.name
      return <button type="button" className="record-row" key={bill.id} onClick={() => editBill(bill)}>
        {!inGroup && (item?.icon ? <IconBadge appearance={item} /> : <CategoryBadge category={parent} type={type} />)}
        <span className="row-copy"><strong>{title || date}</strong>{title && <small>{date}</small>}</span>
        <strong className="row-money">{!privacy && (bill.type === 'income' ? '+' : '−')}{compactMoney(bill.amountFen)}</strong>
      </button>
    })
  }
  const trend = useMemo(() => {
    const ids = new Set(categoryIds)
    const source = selected ? trendBills.filter(bill => bill.itemId === selected.id) : trendBills
    return categoryMonthlyTrend(source, type, ids, endMonth)
  }, [trendBills, type, categoryIds, endMonth, selected])
  const scope = granularity === 'year' ? period.label : granularity === 'month' ? monthLabel(period.key)
    : dateLabel(period.start) + ' – ' + dateLabel(period.end)
  return <Sheet title={category.name + (budget ? '预算明细' : '明细')} close={close} compact>
    <div ref={panel} className="sheet-scroll stats-detail-list">
      <div className="stats-detail-summary">
        <span>{scope} · {rows.length} 笔</span>
        <strong>{compactMoney(selected?.amountFen ?? category.amountFen)}</strong>
      </div>
      {allowance !== undefined && <div className="budget-detail-daily">日均可花 <strong>{compactMoney(allowance)}</strong></div>}
      {!!groups.length && <CategoryItems groups={groups} itemId={selected?.id} select={id => { setItemId(id); setLimit(detailPageSize) }} />}
      {trend.maxFen > 0n && <CategoryTrend key={selected?.id} trend={trend} />}
      <div className="stats-detail-toolbar">
        <strong>明细</strong>
        <div role="group" aria-label="分组和排序">
          {canGroup && <button type="button" aria-pressed={grouped}
            onClick={() => setGrouped(value => !value)}>分组</button>}
          {(['date', 'amount'] as const).map(field => <button type="button" key={field}
            aria-pressed={sort === field} onClick={() => {
              setDescending(field !== sort || !descending)
              setSort(field)
            }}>
            {field === 'date' ? '日期' : '金额'}
            {sort === field && <span aria-label={descending ? '降序' : '升序'}>
              <Icon name={descending ? 'arrow-down' : 'arrow-up'} size={15} />
            </span>}
          </button>)}
        </div>
      </div>
      <div className="stats-detail-rows" key={'rows-' + (selected?.id ?? 'all')}>
        {!rows.length && <Empty art="budget" size={82} title="当月还没有计入预算的支出" />}
        {showGroups ? <>
          {groups.map(group => <details className="stats-bill-group" key={group.id} open>
            <summary>
              {group.icon && <RecordIcon name={group.icon} size={23} />}
              <strong>{group.name}</strong><small>{group.bills.length} 笔</small>
              <b>{compactMoney(group.amountFen)}</b><Icon name="caret-down" size={16} />
            </summary>
            {renderRows(sortBills(group.bills), true)}
          </details>)}
          {renderRows(ungroupedRows)}
        </> : <>
          {renderRows(sortedRows.slice(0, limit))}
          {sortedRows.length > limit && <button type="button" className="secondary-button search-more"
            onClick={() => setLimit(value => value + detailPageSize)}>
            显示更多（还有 {sortedRows.length - limit} 笔）
          </button>}
        </>}
      </div>
    </div>
    <div ref={toastTarget} />
  </Sheet>
}
