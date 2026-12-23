import { useDisplayMoney } from '../native/preferences'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useBackHandler } from '../native/back-stack'
import type { CSSProperties } from 'react'
import { LayoutGroup, m } from 'motion/react'
import { monthLabel, shortDate } from '../data/format'
import { billTypeLabels, itemOf } from '../data/model'
import type { Bill, BillType, BookData, Category } from '../data/model'
import { periodFocus, periodOptions, periodStatistics, previousPeriodRange, radarCategories, radarRank, radarStatus, radarSurgeKey } from '../data/statistics'
import type { CategoryBreakdown, StatsGranularity } from '../data/statistics'
import { triggerFeedback } from '../native/feedback'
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
const radarCenter = { x: 170, y: 160 }
const radarRadius = 150
const radarDataRadius = 114
const radarStarRatio = 0.44
const radarTilt = -5.5 * Math.PI / 180
const radarEchoTilt = -1.5 * Math.PI / 180
const radarTickLevels = [0.34, 0.5, 0.66, 0.82, 0.98]

function starPoint(index: number, radius: number, valley = false, tilt = radarTilt) {
  const angle = ((index + (valley ? 0.5 : 0)) * 2 / 5 - 0.5) * Math.PI + tilt
  return { x: radarCenter.x + Math.cos(angle) * radius, y: radarCenter.y + Math.sin(angle) * radius }
}

const polygon = (points: { x: number; y: number }[]) => points.map(({ x, y }) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ')

function starPolygon(outerRadius: number, innerRadius: number, tilt = radarTilt) {
  const points: { x: number; y: number }[] = []
  for (const index of radarSlots) {
    points.push(starPoint(index, outerRadius, false, tilt))
    points.push(starPoint(index, innerRadius, true, tilt))
  }
  return polygon(points)
}

const bgStarTips = radarSlots.map(index => starPoint(index, radarRadius))
const bgStarValleys = radarSlots.map(index => starPoint(index, radarRadius * radarStarRatio, true))
const bgStar = starPolygon(radarRadius, radarRadius * radarStarRatio)
const echoStar = starPolygon(radarRadius * 0.99, radarRadius * 0.99 * radarStarRatio, radarEchoTilt)
const innerStageStar = starPolygon(radarRadius * 0.72, radarRadius * 0.72 * radarStarRatio)
const radarAreas = radarSlots.map(index => polygon([
  radarCenter, bgStarValleys[(index + 4) % 5], bgStarTips[index], bgStarValleys[index],
]))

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
  const prevRange = useMemo(() => previousPeriodRange(granularity, period.key), [granularity, period.key])
  const prevBills = useBillsInRange(prevRange?.start ?? '', prevRange?.end ?? '', !showTrend && !!prevRange)
  const stats = useMemo(() => periodStatistics(granularity, period.key, type, periodBills, data.categories, today),
    [granularity, period.key, type, periodBills, data.categories, today])
  const radar = useMemo(() => radarCategories(stats, type, data.categories, periodBills), [stats, type, data.categories, periodBills])
  const surgeKey = useMemo(() => radarSurgeKey(radar, stats.totalFen, prevBills, type), [radar, stats.totalFen, prevBills, type])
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
          {showTrend ? <svg viewBox="0 0 48 48" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round">
            <polygon points="24,4 29.8,16.8 43.5,18.2 33.2,27.5 36.1,41.2 24,34.2 11.9,41.2 14.8,27.5 4.5,18.2 18.2,16.8" />
            <polygon points="24,13 27.1,19.8 34.4,20.6 28.9,25.5 30.4,32.7 24,29 17.6,32.7 19.1,25.5 13.6,20.6 20.9,19.8" fill="currentColor" stroke="none" />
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
        : <Radar key={granularity + period.key + type} rows={radar} total={stats.totalFen} surgeKey={surgeKey} open={openCategory} />}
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
      <div><dt>{averageLabel}</dt><dd style={{ '--digits': average.length } as CSSProperties}>{average}</dd></div>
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

function Radar({ rows, total, surgeKey, open }: {
  rows: CategoryBreakdown[]; total: bigint; surgeKey?: string; open: (row: CategoryBreakdown) => void
}) {
  const { compactMoney, privacy } = useDisplayMoney()
  const { reduced } = useAnimationPreference()
  const stageId = useId()
  const lightId = useId()
  const darkId = useId()
  const leader = total ? rows.reduce((best, row, index) => row.amountFen > rows[best].amountFen ? index : best, 0) : -1
  const tipRadii = rows.map(row => {
    if (row.amountFen <= 0n || total <= 0n) return radarDataRadius * 0.34
    const share = Number(row.amountFen) / Number(total)
    return radarDataRadius * (0.4 + 0.6 * Math.pow(share, 0.48))
  })
  const valleyRadii = radarSlots.map(index => {
    const a = tipRadii[index]
    const b = tipRadii[(index + 1) % 5]
    return Math.min(Math.min(a, b) * 0.5, Math.sqrt(a * b) * 0.42)
  })
  const tips = radarSlots.map(index => starPoint(index, tipRadii[index]))
  const valleys = radarSlots.map(index => starPoint(index, valleyRadii[index], true))
  const dataOutline = polygon(radarSlots.flatMap(index => [tips[index], valleys[index]]))
  const handleOpen = (row: CategoryBreakdown) => {
    triggerFeedback('select')
    open(row)
  }

  return <div className="stats-radar">
    <svg className="stats-radar-web" viewBox="0 0 340 304" aria-hidden="true">
      <defs>
        <linearGradient id={stageId} x1="12%" y1="0%" x2="88%" y2="100%">
          <stop offset="0%" stopColor="var(--star-stage-top)" />
          <stop offset="100%" stopColor="var(--star-stage-end)" />
        </linearGradient>
        <linearGradient id={lightId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="var(--star-light-top)" />
          <stop offset="100%" stopColor="var(--star-light-end)" />
        </linearGradient>
        <linearGradient id={darkId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="var(--star-dark-top)" />
          <stop offset="100%" stopColor="var(--star-dark-end)" />
        </linearGradient>
      </defs>
      <polygon className="stats-radar-echo" points={echoStar} transform="translate(5 5)" />
      <polygon className="stats-radar-stage" fill={`url(#${stageId})`} points={bgStar} />
      <polygon className="stats-radar-stage-inner" points={innerStageStar} />
      {bgStarTips.map(({ x, y }, index) => (
        <line className="stats-radar-axis" key={index} x1={radarCenter.x} y1={radarCenter.y} x2={x} y2={y} />
      ))}
      <m.g
        style={{ transformOrigin: `${radarCenter.x}px ${radarCenter.y}px` }}
        initial={reduced ? false : { scale: 0.24, rotate: -20, opacity: 0 }}
        animate={{ scale: 1, rotate: 0, opacity: 1 }}
        transition={reduced ? { duration: 0 } : motionSpring}>
        <polygon className="stats-radar-data-shadow" points={dataOutline} transform="translate(3.5 4)" />
        {radarSlots.map(index => (
          <g key={index}>
            <polygon className="stats-radar-facet" fill={`url(#${lightId})`}
              points={polygon([radarCenter, valleys[(index + 4) % 5], tips[index]])} />
            <polygon className="stats-radar-facet" fill={`url(#${darkId})`}
              points={polygon([radarCenter, tips[index], valleys[index]])} />
            <line className="stats-radar-ridge" x1={radarCenter.x} y1={radarCenter.y} x2={tips[index].x} y2={tips[index].y} />
          </g>
        ))}
        <polygon className="stats-radar-area-rim" points={dataOutline} />
        {leader >= 0 && (
          <path className="stats-radar-spark"
            transform={`translate(${tips[leader].x.toFixed(2)} ${tips[leader].y.toFixed(2)})`}
            d="M0 -8.5 2.4 -2.4 8.5 0 2.4 2.4 0 8.5 -2.4 2.4 -8.5 0 -2.4 -2.4Z" />
        )}
      </m.g>
      {radarSlots.map(index => radarTickLevels.map(level => {
        const radius = radarDataRadius * level
        const pt = starPoint(index, radius)
        const covered = rows[index].amountFen > 0n && radius <= tipRadii[index] - 3
        return <circle key={`${index}-${level}`} className="stats-radar-tick"
          data-covered={covered || undefined} cx={pt.x} cy={pt.y} r={2} />
      }))}
      {rows.map((row, index) => row.amountFen > 0n && <polygon className="stats-radar-hit"
        key={row.key} points={radarAreas[index]} onClick={() => handleOpen(row)} />)}
    </svg>
    {rows.map((row, index) => {
      if (!row.name) return null
      const isLeader = index === leader
      const isSurge = row.key === surgeKey
      const rank = radarRank(row, isLeader)
      const amount = privacy || row.amountFen ? compactMoney(row.amountFen) : '¥0'
      const share = shareLabel(row, total)
      const enter = reduced ? false : { opacity: 0, y: 6, scale: 0.92 }
      const enterTransition = reduced ? { duration: 0 } : { duration: 0.18, delay: 0.03 + index * 0.032, ease: motionEase }
      const content = <>
        {row.amountFen > 0n && (
          <span className="stats-radar-emblem" aria-hidden="true">
            <IconBadge appearance={row.category} fallback="more" size={38} />
          </span>
        )}
        <span className="stats-radar-category">
          <IconBadge appearance={row.category} fallback="more" size={isLeader ? 22 : 20} />
          <span className="stats-radar-plate">
            <strong>{row.name}</strong>
            {rank && <em className="stats-radar-rank" data-max={rank.max || undefined}>{rank.label}</em>}
          </span>
        </span>
        <span className="stats-radar-values">
          <b>{share}</b><span data-long={amount.length > 11 || undefined}>{amount}</span>
        </span>
        {isSurge && <span className="stats-radar-surge" aria-label="较上期显著增长">UP!!</span>}
      </>
      return row.amountFen > 0n
        ? <m.button className="stats-radar-label" data-leader={isLeader || undefined} data-surge={isSurge || undefined}
          data-axis={index} key={row.key} type="button"
          initial={enter} animate={{ opacity: 1, y: 0, scale: 1 }} transition={enterTransition}
          aria-label={`${row.name}${rank ? ' ' + rank.label : ''} ${share} ${amount}${isSurge ? ' 较上期增长' : ''}`}
          onClick={() => handleOpen(row)}>{content}</m.button>
        : <m.div className="stats-radar-label" data-axis={index} key={row.key}
          initial={enter} animate={{ opacity: 0.46, y: 0, scale: 1 }} transition={enterTransition}>{content}</m.div>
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
