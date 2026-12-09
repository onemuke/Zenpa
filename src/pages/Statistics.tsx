import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { m } from 'motion/react'
import { amountText, money, monthLabel, shortDate } from '../data/format'
import { billTypeLabels, billTypes } from '../data/model'
import type { Bill, BillType, Category, Snapshot } from '../data/model'
import { periodOptions, periodStatistics } from '../data/statistics'
import type { StatsGranularity } from '../data/statistics'
import { DialogPresence, motionEase, motionTime, useAnimationPreference } from '../ui/animation'
import { Empty, Sheet } from '../ui/controls'
import { CategoryBadge, Icon } from '../ui/icons'

const granularities = { week: '周', month: '月', year: '年' } as const
type StatisticsData = ReturnType<typeof periodStatistics>
type Ranking = StatisticsData['ranking'][number]

export default function Statistics({ data, today, editBill }: {
  data: Snapshot; today: string; editBill: (bill: Bill) => void
}) {
  const [type, setType] = useState<BillType>('expense')
  const [granularity, setGranularity] = useState<StatsGranularity>('month')
  const [selectedPeriods, setSelectedPeriods] = useState<Partial<Record<StatsGranularity, string>>>({})
  const [showDonut, setShowDonut] = useState(false)
  const [categoryId, setCategoryId] = useState<string>()
  const { reduced } = useAnimationPreference()
  const rail = useRef<HTMLDivElement>(null)
  const lastGranularity = useRef<StatsGranularity>(undefined)
  const periods = useMemo(() => periodOptions(granularity, data.bills, today), [granularity, data.bills, today])
  const period = periods.find(option => option.key === selectedPeriods[granularity])
    ?? periods.find(option => option.start <= today && option.end >= today)!
  const stats = useMemo(() => periodStatistics(granularity, period.key, type, data.bills, data.categories, today),
    [granularity, period.key, type, data.bills, data.categories, today])
  const categories = useMemo(() => new Map(data.categories.map(category => [category.id, category])), [data.categories])
  const category = stats.ranking.find(row => row.categoryId === categoryId)
  const typeLabel = billTypeLabels[type]

  useLayoutEffect(() => {
    const strip = rail.current
    const selected = strip?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
    if (!strip || !selected) return
    const behavior = reduced || lastGranularity.current !== granularity ? 'instant' : 'smooth'
    strip.scrollTo({ left: selected.offsetLeft - (strip.clientWidth - selected.offsetWidth) / 2, behavior })
    lastGranularity.current = granularity
  }, [granularity, periods, period.key, reduced])

  return <div className="stats-page">
    <header className="stats-header">
      <div className="stats-headline">
        <h1 className="stats-type">
          <select aria-label="收支类型" value={type} onChange={event => setType(event.currentTarget.value as BillType)}>
            {billTypes.map(value => <option key={value} value={value}>{billTypeLabels[value]}</option>)}
          </select>
          <Icon name="caret-down" size={15} />
        </h1>
        <button type="button" className="icon-button" aria-label="分类占比环形图" aria-pressed={showDonut}
          title={showDonut ? '查看趋势' : '查看分类占比'}
          onClick={() => setShowDonut(value => !value)}><Icon name={showDonut ? 'chart' : 'pie'} size={23} /></button>
      </div>
      <div className="stats-granularity" role="group" aria-label="统计周期">
        {(Object.keys(granularities) as StatsGranularity[]).map(value => <button key={value} type="button"
          aria-pressed={value === granularity} onClick={() => setGranularity(value)}>{granularities[value]}</button>)}
      </div>
    </header>
    <div className="stats-periods" role="group" aria-label="选择周期" ref={rail}>
      {periods.map(option => {
        const date = granularity === 'week' ? shortDate(option.start) + '至' + shortDate(option.end)
          : granularity === 'month' ? monthLabel(option.key) : Number(option.key) + '年'
        return <button type="button" key={option.key} aria-pressed={option.key === period.key}
          title={date} onClick={() => setSelectedPeriods(previous => ({ ...previous, [granularity]: option.key }))}>{option.label}</button>
      })}
    </div>
    <m.section key={showDonut ? 'donut' : 'trend'} className="stats-visual"
      initial={reduced ? false : { opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduced ? 0 : motionTime.micro, ease: motionEase }}>
      {showDonut ? <CategoryDonut stats={stats} type={type} /> : <>
        <div className="stats-overview">
          <dl>
            <div><dt>总{typeLabel}</dt><dd>{money(stats.totalFen)}</dd></div>
            <div><dt>平均值</dt><dd>{money(stats.averageFen)}</dd></div>
          </dl>
          <span className="stats-peak"><span>峰值</span> {money(stats.maxPointFen)}</span>
        </div>
        <Trend key={granularity + period.key + type} stats={stats} yearly={granularity === 'year'}
          type={type} categories={categories} editBill={editBill} />
      </>}
    </m.section>
    <section className="stats-ranking" aria-label={typeLabel + '排行榜'}>
      <h2>{typeLabel}排行榜</h2>
      {stats.ranking.length ? stats.ranking.map(row => <button className="stats-rank-row"
        type="button" key={row.categoryId} onClick={() => setCategoryId(row.categoryId)}>
        <CategoryBadge category={row.category} type={type} />
        <span className="stats-rank-detail">
          <span className="stats-rank-line">
            <span className="stats-rank-name"><strong>{row.name}</strong><small>{row.percentage.toFixed(1)}%</small></span>
            <strong className="row-money">{money(row.amountFen)}</strong>
          </span>
          <span className="stats-rank-track"><span style={{ width: row.shareOfTop + '%' }} /></span>
        </span>
      </button>) : <Empty icon={<Icon name="chart" />} title={'这段时间还没有' + typeLabel} />}
    </section>
    <DialogPresence>{category && <CategoryBills key={category.categoryId} category={category} type={type} close={() => setCategoryId(undefined)}
      editBill={bill => { setCategoryId(undefined); editBill(bill) }} />}</DialogPresence>
  </div>
}

function Trend({ stats, yearly, type, categories, editBill }: {
  stats: StatisticsData; yearly: boolean; type: BillType
  categories: Map<string, Category>; editBill: (bill: Bill) => void
}) {
  const [active, setActive] = useState<number>()
  const [focusIndex, setFocusIndex] = useState(0)
  const plot = useRef<HTMLDivElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const { points, maxPointFen } = stats
  const coordinates = points.map((point, index) => ({
    x: (index + .5) / points.length * 100,
    y: 93 - (maxPointFen ? Number(point.amountFen) / Number(maxPointFen) : 0) * 86,
  }))
  const selected = active === undefined ? undefined : points[active]
  const point = active === undefined ? undefined : coordinates[active]
  const labelCount = yearly ? 12 : Math.min(points.length, 8)
  const labels = Array.from({ length: labelCount }, (_, index) => Math.round(index * (points.length - 1) / (labelCount - 1)))
  const typeLabel = billTypeLabels[type]

  useLayoutEffect(() => {
    const card = popup.current
    if (!card) return
    card.removeAttribute('data-below')
    card.toggleAttribute('data-below', card.getBoundingClientRect().top < 115)
  }, [selected])

  useEffect(() => {
    if (!selected) return
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !plot.current?.contains(event.target)) setActive(undefined)
    }
    const closeWithEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setActive(undefined)
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeWithEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeWithEscape)
    }
  }, [selected])

  return <div className="stats-trend">
    <div className="stats-plot" ref={plot} role="group" aria-label={typeLabel + '趋势'}>
      <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
        <path className="stats-gridline" d="M0 7H1000 M0 93H1000" />
        <path className="stats-gridline stats-gridline-mid" d="M0 50H1000" />
        <polyline className="stats-line" points={coordinates.map(({ x, y }) => `${x * 10},${y}`).join(' ')} />
      </svg>
      <div className="stats-node-controls" style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}>
        {points.map((row, index) => <button key={row.key} type="button" className="stats-node"
          aria-label={row.label + ' ' + money(row.amountFen)} aria-pressed={index === active}
          tabIndex={index === focusIndex ? 0 : -1} onFocus={() => setFocusIndex(index)}
          onClick={() => { setFocusIndex(index); setActive(current => current === index ? undefined : index) }}
          onKeyDown={event => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
            event.preventDefault()
            const next = Math.min(points.length - 1, Math.max(0, index + (event.key === 'ArrowLeft' ? -1 : 1)))
            event.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus()
            setActive(next)
          }}>
          <span className="stats-dot" style={{ top: coordinates[index].y + '%' }} />
        </button>)}
      </div>
      {point && selected && <div className="stats-popup-anchor"
        style={{ '--point-x': point.x + '%', '--point-y': point.y + '%' } as CSSProperties}>
        <div className="stats-popup" ref={popup} role="group" aria-label={selected.label + '交易'}>
          {selected.count > 0 ? <>
            <div className="stats-popup-heading"><strong>最大 {selected.topBills.length} 笔交易</strong>
              <button type="button" className="icon-button" aria-label="收起交易" onClick={() => setActive(undefined)}><Icon name="close" size={17} /></button>
            </div>
            {selected.topBills.map(bill => {
              const category = categories.get(bill.categoryId)
              return <button className="stats-popup-bill" type="button" key={bill.id}
                onClick={() => { setActive(undefined); editBill(bill) }}>
                <CategoryBadge category={category} type={type} size={14} />
                <time dateTime={bill.date}>{bill.date.slice(2).replaceAll('-', '/')}</time>
                <span>{bill.note || category?.name || '其他'}</span>
                <strong>{amountText(bill.amountFen, 2, true)}</strong>
              </button>
            })}
          </> : <div className="stats-popup-heading"><strong>{yearly ? '当月无记录' : '当天无记录'}</strong>
            <button type="button" className="icon-button" aria-label="收起交易" onClick={() => setActive(undefined)}><Icon name="close" size={17} /></button>
          </div>}
          <p className="stats-popup-total">当{yearly ? '月' : '日'}总{typeLabel} <strong>{money(selected.amountFen)}</strong></p>
        </div>
        <span className="stats-popup-tip" aria-hidden="true" />
      </div>}
    </div>
    <div className="stats-axis" aria-hidden="true">
      {labels.map(index => <span key={index} style={{ left: coordinates[index].x + '%' }}>{points[index].shortLabel}</span>)}
    </div>
  </div>
}

function CategoryDonut({ stats, type }: { stats: StatisticsData; type: BillType }) {
  const { ranking, totalFen } = stats
  let accumulated = 0n
  const stops = totalFen ? ranking.map(({ color, amountFen }) => {
    const start = Number(accumulated) / Number(totalFen) * 100
    accumulated += amountFen
    const end = Number(accumulated) / Number(totalFen) * 100
    const gap = ranking.length > 1 ? Math.min(.35, (end - start) / 3) : 0
    return `${color} ${start}% ${end - gap}%, var(--surface) ${end - gap}% ${end}%`
  }) : []
  return <div className="stats-donut" aria-label={billTypeLabels[type] + '分类占比'}
    style={{ background: stops.length ? `conic-gradient(${stops.join(', ')})` : undefined }}>
    <div>
      <span>总{billTypeLabels[type]}</span>
      <strong>{money(totalFen)}</strong>
      <span>{ranking.length} 个分类</span>
    </div>
  </div>
}

function CategoryBills({ category, type, close, editBill }: {
  category: Ranking; type: BillType; close: () => void; editBill: (bill: Bill) => void
}) {
  const [sort, setSort] = useState<'amount' | 'date'>('amount')
  const rows = [...category.bills].sort((a, b) => (sort === 'amount' ? b.amountFen - a.amountFen : 0)
    || b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
  return <Sheet title={category.name + '明细'} close={close} compact>
    <div className="stats-detail-toolbar">
      <span>{rows.length} 笔 · {money(category.amountFen)}</span>
      <div className="segmented" role="group" aria-label="明细排序">
        <button type="button" aria-pressed={sort === 'amount'} onClick={() => setSort('amount')}>金额</button>
        <button type="button" aria-pressed={sort === 'date'} onClick={() => setSort('date')}>日期</button>
      </div>
    </div>
    <div className="sheet-scroll stats-detail-list">
      {rows.map(bill => <button type="button" className="record-row" key={bill.id} onClick={() => editBill(bill)}>
        <CategoryBadge category={category.category} type={type} />
        <span className="row-copy"><strong>{bill.note || category.name}</strong><small><time dateTime={bill.date}>{bill.date.replaceAll('-', '/')}</time></small></span>
        <strong className="row-money">{money(bill.amountFen)}</strong>
      </button>)}
    </div>
  </Sheet>
}
