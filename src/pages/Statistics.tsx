import { useDisplayMoney } from '../native/preferences'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useBackHandler } from '../native/back-stack'
import type { CSSProperties } from 'react'
import { LayoutGroup, m } from 'motion/react'
import { monthLabel, shortDate } from '../data/format'
import { billTypeLabels, itemOf } from '../data/model'
import type { Bill, BillType, BookData, Category } from '../data/model'
import { periodFocus, periodOptions, periodStatistics, radarCategories, radarStatus } from '../data/statistics'
import type { CategoryBreakdown, StatsGranularity } from '../data/statistics'
import { DialogPresence, motionEase, motionSpring, motionTime, useAnimationPreference } from '../ui/animation'
import { MonthControl } from '../ui/DatePicker'
import { Empty } from '../ui/controls'
import { EmptyArt } from '../ui/EmptyArt'
import { CategoryBadge, Icon, IconBadge } from '../ui/icons'
import { CategoryBills } from '../ui/CategoryBills'
import { LedgerBackButton, SwitchTabs } from '../ui/p4'
import { useBillsInRange } from '../ui/use-bills'

const granularities = { week: '周', month: '月', year: '年' } as const
type StatisticsData = ReturnType<typeof periodStatistics>
const radarSlots = [0, 1, 2, 3, 4]
const radarCenter = { x: 175, y: 130 }
const radarRadius = 114
const radarFloor = .16

function radarPoint(index: number, scale = 1) {
  const angle = (index * 2 / 5 - .5) * Math.PI
  return { x: radarCenter.x + Math.cos(angle) * radarRadius * scale, y: radarCenter.y + Math.sin(angle) * radarRadius * scale }
}

const vertices = radarSlots.map(index => radarPoint(index))
const polygon = (points: { x: number; y: number }[]) => points.map(({ x, y }) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ')
const outerWeb = polygon(vertices)
const baseWeb = polygon(radarSlots.map(index => radarPoint(index, radarFloor)))
const webLevels = [.78, .57, .36].map(level => polygon(radarSlots.map(index => radarPoint(index, level))))
const radarAreas = vertices.map((vertex, index) => {
  const midpoint = (other: { x: number; y: number }) => ({ x: (vertex.x + other.x) / 2, y: (vertex.y + other.y) / 2 })
  return polygon([radarCenter, midpoint(vertices[(index + 4) % 5]), vertex, midpoint(vertices[(index + 1) % 5])])
})

function shareLabel(row: CategoryBreakdown, total: bigint) {
  if (row.amountFen > 0n && row.percentage === 0) return '<0.1%'
  if (row.amountFen < total && row.percentage === 100) return '>99.9%'
  return row.percentage.toFixed(1) + '%'
}

function amountSize(text: string) {
  return text.length > 14 ? 'long' : text.length > 10 ? 'medium' : undefined
}

export default function Statistics({ data, today, back, editBill, initial }: {
  data: BookData; today: string; back: () => void; editBill: (bill: Bill) => void
  initial?: { month: string; type: BillType }
}) {
  const { compactMoney } = useDisplayMoney()
  const [type, setType] = useState<BillType>(initial?.type ?? 'expense')
  const [granularity, setGranularity] = useState<StatsGranularity>('month')
  const [focus, setFocus] = useState(() => initial ? periodFocus('month', initial.month, data.dayStats, today) : today)
  const [showTrend, setShowTrend] = useState(true)
  const [detailKey, setDetailKey] = useState<string>()
  const { reduced } = useAnimationPreference()
  const rail = useRef<HTMLDivElement>(null)
  const lastGranularity = useRef<StatsGranularity>(undefined)
  const periods = useMemo(() => periodOptions(granularity, data.dayStats, today, focus), [granularity, data.dayStats, today, focus])
  const period = periods.find(option => option.start <= focus && option.end >= focus)!
  function selectPeriod(key: string) {
    if (key !== period.key) setFocus(periodFocus(granularity, key, data.dayStats, today))
  }
  const periodBills = useBillsInRange(period.start, period.end)
  const stats = useMemo(() => periodStatistics(granularity, period.key, type, periodBills, data.categories, today),
    [granularity, period.key, type, periodBills, data.categories, today])
  const radar = useMemo(() => radarCategories(stats, type, data.categories, periodBills), [stats, type, data.categories, periodBills])
  const status = radarStatus(stats)
  const categories = useMemo(() => new Map(data.categories.map(category => [category.id, category])), [data.categories])
  const category = stats.ranking.find(row => row.key === detailKey) ?? radar.find(row => row.key === detailKey)
  const typeLabel = billTypeLabels[type]
  const viewAction = showTrend ? '切换到五维状态图' : '切换到趋势折线图'
  const openCategory = (row: CategoryBreakdown) => setDetailKey(row.key)

  useEffect(() => {
    if (detailKey && !category) setDetailKey(undefined)
  }, [detailKey, category])

  useLayoutEffect(() => {
    const strip = rail.current
    const selected = strip?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
    if (!strip || !selected) return
    const behavior = reduced || lastGranularity.current !== granularity ? 'instant' : 'smooth'
    strip.scrollTo({ left: selected.offsetLeft - (strip.clientWidth - selected.offsetWidth) / 2, behavior })
    lastGranularity.current = granularity
  }, [granularity, periods, period.key, reduced])

  return <div className="stats-page" data-type={type}>
    <header className="stats-header">
      <div className="detail-toolbar">
        <LedgerBackButton back={back} />
        <SwitchTabs label="收支类型" options={{ expense: '支出', income: '收入' }} value={type} onChange={setType} />
        <button type="button" className="icon-button stats-view-toggle" aria-label={viewAction} title={viewAction}
          onClick={() => setShowTrend(value => !value)}>
          {showTrend ? <svg viewBox="0 0 48 48" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="3">
            <polygon points="24,4 43,18 36,40 12,40 5,18" /><polygon points="24,12 33,20 29,34 16,31 13,21" fill="currentColor" />
          </svg> : <Icon name="chart" size={23} />}
        </button>
      </div>
      <LayoutGroup id="stats-granularity"><div className="stats-granularity" role="group" aria-label="统计周期">
        {(Object.keys(granularities) as StatsGranularity[]).map(value => <button key={value} type="button"
          aria-pressed={value === granularity} onClick={() => setGranularity(value)}>
          {value === granularity && <m.span className="stats-granularity-active" aria-hidden="true"
            layoutId={reduced ? undefined : 'active'} transition={motionSpring} />}
          {granularities[value]}
        </button>)}
      </div></LayoutGroup>
      <div className="stats-periods-row">
        <div className="stats-periods" data-period={granularity} role="group" aria-label="选择周期" ref={rail}>
          {periods.map(option => {
            const date = granularity === 'week' ? shortDate(option.start) + '至' + shortDate(option.end)
              : granularity === 'month' ? monthLabel(option.key) : Number(option.key) + '年'
            return <button type="button" key={option.key} aria-pressed={option.key === period.key}
              title={date} onClick={() => selectPeriod(option.key)}>
              {granularity === 'month' && option.label.includes('年')
                ? <><small>{option.key.slice(0, 4)}年</small>{Number(option.key.slice(5))}月</>
                : option.label}
            </button>
          })}
        </div>
        {granularity === 'month' && <MonthControl month={period.key} max={today}
          onChange={selectPeriod}
          trigger={open => <button type="button" className="stats-month-jump" aria-label="快速跳转年月" onClick={open}>
            <Icon name="calendar" size={21} />
          </button>} />}
      </div>
      <StatisticsSummary stats={stats} type={type} granularity={granularity} />
    </header>
    <m.section key={showTrend ? 'trend' : 'radar'} className="stats-visual"
      initial={reduced ? false : { opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduced ? 0 : motionTime.micro, ease: motionEase }}>
      <div className="stats-visual-heading">
        <h2 className="stats-section-title">{showTrend ? typeLabel + '趋势' : '五维' + typeLabel + '状态图'}</h2>
        {!showTrend && <p className="stats-radar-status">{status}</p>}
      </div>
      {showTrend ?
        <Trend key={granularity + period.key + type} stats={stats} today={today} yearly={granularity === 'year'}
          onSelect={key => setFocus(granularity === 'year' ? periodFocus('month', key, data.dayStats, today) : key)}
          type={type} categories={categories} editBill={editBill} />
        : <Radar key={granularity + period.key + type} rows={radar} total={stats.totalFen} open={openCategory} />}
    </m.section>
    <section className="stats-ranking" aria-label={typeLabel + '排行榜'}>
      <h2 className="stats-section-title">{typeLabel}排行榜</h2>
      {stats.ranking.length ? stats.ranking.map((row, index) => <button className="stats-rank-row"
        type="button" key={row.key} onClick={() => openCategory(row)}>
        <span className="stats-rank-index" aria-hidden="true">{index + 1}</span>
        <CategoryBadge category={row.category} type={type} />
        <span className="stats-rank-detail">
          <span className="stats-rank-line">
            <span className="stats-rank-name"><strong>{row.name}</strong><small>{shareLabel(row, stats.totalFen)}</small></span>
            <strong className="stats-rank-amount">{compactMoney(row.amountFen)}</strong>
          </span>
          <span className="stats-rank-track"><span style={{ width: row.percentage + '%' }} /></span>
        </span>
      </button>) : <Empty art={<EmptyArt name="stats" size={104} />} title={'这段时间还没有' + typeLabel} />}
    </section>
    <DialogPresence>{category && <CategoryBills key={category.key} category={category} categories={categories}
      type={type} period={period} granularity={granularity}
      endMonth={(period.start <= today && today <= period.end ? today : period.end).slice(0, 7)}
      close={() => setDetailKey(undefined)} editBill={editBill} />}</DialogPresence>
  </div>
}

function StatisticsSummary({ stats, type, granularity }: { stats: StatisticsData; type: BillType; granularity: StatsGranularity }) {
  const { compactMoney } = useDisplayMoney()
  const average = compactMoney(stats.averageFen)
  const total = compactMoney(stats.totalFen)
  const [whole, fraction] = total.split('.')
  const peak = compactMoney(stats.maxPointFen)
  const averageLabel = (granularity === 'year' ? '月均' : '日均') + billTypeLabels[type]
  return <div className="stats-summary" data-wide={average.length > 11 || peak.length > 13 || undefined}>
    <dl className="stats-average">
      <div><dt>{averageLabel}</dt><dd data-size={amountSize(average)}>{average}</dd></div>
      <div><dt>本期笔数</dt><dd>{stats.count} 笔</dd></div>
    </dl>
    <dl className="stats-total">
      <div className="stats-total-main">
        <dt><span>总{billTypeLabels[type]}</span><i aria-hidden="true">{type === 'expense' ? 'OUT' : 'IN'}</i></dt>
        <dd data-size={amountSize(total)}><strong>{whole}{fraction && <small>.{fraction}</small>}</strong></dd>
      </div>
      <div className="stats-peak">
        <dt>
          <svg width="16" height="12" viewBox="0 0 16 12" aria-hidden="true">
            <path d="M0 11 7 1 10 6 12 4 16 11Z" fill="currentColor" />
          </svg>峰值
        </dt>
        <dd data-size={amountSize(peak)}>{peak}</dd>
      </div>
    </dl>
  </div>
}

function Radar({ rows, total, open }: { rows: CategoryBreakdown[]; total: bigint; open: (row: CategoryBreakdown) => void }) {
  const { compactMoney, privacy } = useDisplayMoney()
  const { reduced } = useAnimationPreference()
  const fillId = useId()
  const leader = total ? rows.reduce((best, row, index) => row.amountFen > rows[best].amountFen ? index : best, 0) : -1
  const plotted = rows.map((row, index) => {
    const share = total ? Number(row.amountFen) / Number(total) : 0
    return radarPoint(index, radarFloor + (1 - radarFloor) * Math.pow(share, .55))
  })
  const transition = { duration: reduced ? 0 : motionTime.data, ease: motionEase }
  return <div className="stats-radar">
    <svg className="stats-radar-web" viewBox="0 0 350 244" aria-hidden="true">
      <defs>
        <radialGradient id={fillId} cx="50%" cy="53%" r="54%">
          <stop offset="0%" stopColor="var(--chart-color)" stopOpacity="0.42" />
          <stop offset="100%" stopColor="var(--chart-color)" stopOpacity="0.78" />
        </radialGradient>
      </defs>
      <polygon className="stats-radar-outline" points={outerWeb} />
      {webLevels.map(level => <polygon className="stats-radar-grid" key={level} points={level} />)}
      {vertices.map(({ x, y }, index) => <line className="stats-radar-axis" key={index} x1={radarCenter.x} y1={radarCenter.y} x2={x} y2={y} />)}
      <circle className="stats-radar-grid" cx={radarCenter.x} cy={radarCenter.y} r={radarRadius * radarFloor} />
      <m.polygon className="stats-radar-area" fill={`url(#${fillId})`} initial={reduced ? false : { points: baseWeb }}
        animate={{ points: polygon(plotted) }} transition={transition} />
      {plotted.map(({ x, y }, index) => {
        const base = radarPoint(index, radarFloor)
        return <m.g key={index} initial={reduced ? false : { x: base.x, y: base.y }} animate={{ x, y }} transition={transition}>
          <path className="stats-radar-dot" d="M0 -6 6 0 0 6 -6 0Z"
            data-leader={index === leader || undefined} data-zero={rows[index].amountFen === 0n || undefined} />
        </m.g>
      })}
      {rows.map((row, index) => row.amountFen > 0n && <polygon className="stats-radar-hit"
        key={row.key} points={radarAreas[index]} onClick={() => open(row)} />)}
    </svg>
    {rows.map((row, index) => {
      if (!row.name) return null
      const amount = privacy || row.amountFen ? compactMoney(row.amountFen) : '¥0'
      const share = shareLabel(row, total)
      const label = <>
        <span className="stats-radar-category"><IconBadge appearance={row.category} fallback="more" size={22} /><strong>{row.name}</strong></span>
        <span className="stats-radar-values">
          <b>{share}</b><span data-long={amount.length > 11 || undefined}>{amount}</span>
        </span>
      </>
      return row.amountFen > 0n
        ? <button className="stats-radar-label" data-leader={index === leader || undefined} data-axis={index} key={row.key} type="button"
          aria-label={`${row.name} ${share} ${amount}`} onClick={() => open(row)}>{label}</button>
        : <div className="stats-radar-label" data-axis={index} key={row.key}>{label}</div>
    })}
  </div>
}

function axisTicks(points: StatisticsData['points'], yearly: boolean) {
  const count = points.length
  if (count <= 7) return points.map((point, index) => ({ index, text: point.shortLabel }))
  if (yearly) return points.map((_, index) => ({ index, text: index === count - 1 ? `${index + 1}月` : String(index + 1) }))
  const days = [1, 5, 10, 15, 20]
  if (count - 25 >= 4) days.push(25)
  days.push(count)
  return days.map(day => ({ index: day - 1, text: `${day}日` }))
}

function Trend({ stats, today, yearly, type, categories, editBill, onSelect }: {
  onSelect: (key: string) => void
  stats: StatisticsData; today: string; yearly: boolean; type: BillType
  categories: Map<string, Category>; editBill: (bill: Bill) => void
}) {
  const { compactMoney, privacy } = useDisplayMoney()
  const { maxPointFen, averageFen } = stats
  const points = stats.points.filter(row => row.key <= today)
  const last = points.length - 1
  const areaId = useId()
  const [active, setActive] = useState<number>()
  const trend = useRef<HTMLDivElement>(null)
  const plot = useRef<HTMLDivElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: number; x: number; y: number; startIndex: number; scrubbing: boolean }>(undefined)
  const dense = stats.points.length > 12
  const coordinates = stats.points.map((point, index) => ({
    x: 2 + (index / (stats.points.length - 1)) * 96,
    y: 90 - (maxPointFen ? Number(point.amountFen) / Number(maxPointFen) : 0) * 78,
  }))
  const hasAverage = maxPointFen > 0n && averageFen > 0n
  const averageY = hasAverage ? 90 - Math.min(1, Number(averageFen) / Number(maxPointFen)) * 78 : undefined
  const averageText = hasAverage ? compactMoney(averageFen) : ''
  const ticks = axisTicks(stats.points, yearly)
  const linePoints = coordinates.slice(0, points.length).map(({ x, y }) => `${(x * 10).toFixed(1)},${y.toFixed(1)}`).join(' ')
  const areaPoints = points.length
    ? `${(coordinates[0].x * 10).toFixed(1)},90 ${linePoints} ${(coordinates[last].x * 10).toFixed(1)},90`
    : ''
  const selected = active === undefined ? undefined : points[active]
  const point = active === undefined ? undefined : coordinates[active]
  const typeLabel = billTypeLabels[type]
  useBackHandler(!!selected, () => setActive(undefined))

  function indexAt(clientX: number) {
    const rect = plot.current?.getBoundingClientRect()
    if (!rect || !rect.width) return 0
    const ratio = (clientX - rect.left) / rect.width
    const normalized = (ratio - 0.02) / 0.96
    const index = Math.max(0, Math.round(normalized * (stats.points.length - 1)))
    return index <= last ? index : undefined
  }

  useLayoutEffect(() => {
    const card = popup.current
    if (!card || !point) return
    card.removeAttribute('data-below')
    card.toggleAttribute('data-below', card.getBoundingClientRect().top < 70)
  }, [active, point])

  useEffect(() => {
    if (!selected) return
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !trend.current?.contains(event.target)) setActive(undefined)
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

  return <div className="stats-trend" ref={trend}>
    <div className="stats-plot" ref={plot} tabIndex={0} role="application"
      aria-label={typeLabel + '趋势，点击或左右滑动查看各期明细'}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return
        const target = indexAt(event.clientX)
        if (target === undefined) { setActive(undefined); return }
        drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, startIndex: target, scrubbing: false }
      }}
      onPointerMove={event => {
        const state = drag.current
        if (!state || state.id !== event.pointerId) return
        const dx = event.clientX - state.x
        const dy = event.clientY - state.y
        if (!state.scrubbing) {
          if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { drag.current = undefined; return }
          if (Math.abs(dx) < 8) return
          state.scrubbing = true
          event.currentTarget.setPointerCapture(event.pointerId)
        }
        setActive(indexAt(event.clientX) ?? last)
      }}
      onPointerUp={event => {
        const state = drag.current
        if (!state || state.id !== event.pointerId) return
        drag.current = undefined
        const index = state.scrubbing ? indexAt(event.clientX) ?? last : state.startIndex
        setActive(!state.scrubbing && active === index ? undefined : index)
        onSelect(points[index].key)
      }}
      onPointerCancel={event => {
        if (drag.current?.id === event.pointerId) drag.current = undefined
      }}
      onKeyDown={event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
        event.preventDefault()
        const step = event.key === 'ArrowLeft' ? -1 : 1
        if (!points.length) return
        const base = active ?? Math.max(0, points.findIndex(row => row.amountFen === maxPointFen))
        const index = Math.min(last, Math.max(0, base + step))
        setActive(index)
        onSelect(points[index].key)
      }}>
      <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id={areaId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-color)" stopOpacity="0.56" />
            <stop offset="100%" stopColor="var(--chart-color)" stopOpacity="0.06" />
          </linearGradient>
        </defs>
        <path className="stats-gridline" d="M0 12H1000 M0 90H1000" />
        <path className="stats-gridline stats-gridline-mid" d="M0 51H1000" />
        {maxPointFen > 0n && <polygon className="stats-area" fill={`url(#${areaId})`} points={areaPoints} />}
        {averageY !== undefined && <line className="stats-avg-line" x1="0" y1={averageY} x2="1000" y2={averageY} />}
        <polyline className="stats-line" data-dense={dense || undefined} points={linePoints} />
      </svg>
      {averageY !== undefined && <span className="stats-avg-tag" style={{ top: averageY + '%' }}
        data-below={averageY < 24 || undefined}>均 {averageText}</span>}
      {point && <span className="stats-crosshair" style={{ left: point.x + '%' }} aria-hidden="true" />}
      <div className="stats-dots" aria-hidden="true">
        {points.map((row, index) => {
          const isActive = index === active
          const isPeak = maxPointFen > 0n && row.amountFen === maxPointFen
          if (dense && row.amountFen === 0n && !isActive && index !== last) return null
          return <span key={row.key} className="stats-dot"
            data-dense={dense || undefined}
            data-zero={row.amountFen === 0n || undefined}
            data-end={index === last && points.length < stats.points.length || undefined}
            data-peak={isPeak || undefined}
            data-active={isActive || undefined}
            style={{ left: coordinates[index].x + '%', top: coordinates[index].y + '%' }} />
        })}
      </div>
    </div>
    <div className="stats-axis" aria-hidden="true">
      {ticks.map(({ index, text }, order) => <span key={index}
        data-edge={order === 0 ? 'start' : order === ticks.length - 1 ? 'end' : undefined}
        style={{ left: coordinates[index].x + '%' }}>{text}</span>)}
    </div>
    {point && selected && <div className="stats-popup-anchor"
      style={{ '--point-x': point.x, '--point-y': point.y + '%' } as CSSProperties}>
      <div className="stats-popup" ref={popup} role="group" aria-label={selected.label + '交易'}>
        <div className="stats-popup-heading">
          <strong>{selected.label}{selected.count > 0 ? ` · ${selected.count} 笔` : yearly ? ' · 当月无记录' : ' · 当天无记录'}</strong>
          <button type="button" className="icon-button" aria-label="收起交易" onClick={() => setActive(undefined)}><Icon name="close" size={17} /></button>
        </div>
        {selected.count > 0 && selected.topBills.map(bill => {
          const category = categories.get(bill.categoryId)
          return <button className="stats-popup-bill" type="button" key={bill.id}
            onClick={() => { setActive(undefined); editBill(bill) }}>
            <CategoryBadge category={category} type={type} size={14} />
            <time dateTime={bill.date}>{bill.date.slice(2).replaceAll('-', '/')}</time>
            <span>{bill.note || itemOf(category, bill.itemId)?.name || category?.name || '其他'}</span>
            <strong>{!privacy && (bill.type === 'income' ? '+' : '−')}{compactMoney(bill.amountFen)}</strong>
          </button>
        })}
        <p className="stats-popup-total">当{yearly ? '月' : '日'}总{typeLabel} <strong>{compactMoney(selected.amountFen)}</strong></p>
      </div>
      <span className="stats-popup-tip" aria-hidden="true" />
    </div>}
  </div>
}
