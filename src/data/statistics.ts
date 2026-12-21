import { daysBetween, daysInMonth, monthLabel, shiftDate, shiftMonth, shortDate } from './format'
import type { Bill, BillType, Category } from './model'
import { orderQuickCategories } from './quick-entry'

export type StatsGranularity = 'week' | 'month' | 'year'

export interface CategoryBreakdown {
  key: string
  name: string
  category?: Category
  amountFen: bigint
  bills: Bill[]
  percentage: number
}

const firstDate = '0001-01-01'
const lastDate = '9999-12-31'
const weekdays = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
const pad = (value: number) => String(value).padStart(2, '0')
const numericDate = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8))}`

function periodKeyFor(granularity: StatsGranularity, date: string) {
  if (granularity === 'year') return date.slice(0, 4)
  if (granularity === 'month') return date.slice(0, 7)
  const weekday = new Date(date + 'T00:00:00Z').getUTCDay()
  return shiftDate(date, -((weekday + 6) % 7))
}

function periodRange(granularity: StatsGranularity, key: string) {
  if (granularity === 'year') return { start: key + '-01-01', end: key + '-12-31' }
  if (granularity === 'month') return { start: key + '-01', end: key + '-' + daysInMonth(key) }
  return { start: key, end: shiftDate(key, Math.min(6, daysBetween(key, lastDate))) }
}

export function periodFocus(granularity: StatsGranularity, key: string, bills: readonly { date: string }[], today: string) {
  const { start, end } = periodRange(granularity, key)
  if (today >= start && today <= end) return today
  let latest = ''
  for (const bill of bills) {
    if (bill.date >= start && bill.date <= end && bill.date > latest) latest = bill.date
  }
  return latest || end
}

export function periodOptions(granularity: StatsGranularity, bills: readonly { date: string }[], today: string, selectedDate = today) {
  const current = periodKeyFor(granularity, today)
  const year = Number(today.slice(0, 4))
  const month = Number(today.slice(5, 7))
  const recent = granularity === 'week'
    ? Array.from({ length: Math.min(8, daysBetween(firstDate, current) / 7 + 1) }, (_, index) => shiftDate(current, -index * 7))
    : granularity === 'month'
      ? Array.from({ length: Math.min(12, (year - 1) * 12 + month) }, (_, index) => shiftMonth(current, -index))
      : Array.from({ length: Math.min(2, year) }, (_, index) => String(year - index).padStart(4, '0'))
  const keys = new Set(recent)
  keys.add(periodKeyFor(granularity, selectedDate))
  for (const bill of bills) keys.add(periodKeyFor(granularity, bill.date))
  return [...keys].sort().map(key => {
    const { start, end } = periodRange(granularity, key)
    let label: string
    if (granularity === 'week') {
      const range = `${numericDate(start)}–${numericDate(end)}`
      label = start.slice(0, 4) === today.slice(0, 4) ? range : `${Number(start.slice(0, 4))}/${range}`
    } else if (granularity === 'month') {
      label = key.slice(0, 4) === today.slice(0, 4) ? `${Number(key.slice(5))}月` : monthLabel(key)
    } else label = `${Number(key)}年`
    return { key, label, start, end }
  })
}

export function periodAverage(totalFen: bigint, granularity: StatsGranularity, key: string, today: string) {
  const { start, end } = periodRange(granularity, key)
  const through = today >= start && today <= end ? today : end
  const elapsed = granularity === 'year' ? Number(through.slice(5, 7))
    : granularity === 'month' ? Number(through.slice(8)) : daysBetween(start, through) + 1
  const divisor = BigInt(elapsed)
  return (totalFen + divisor / 2n) / divisor
}

export function periodStatistics(
  granularity: StatsGranularity, periodKey: string, type: BillType, bills: readonly Bill[], categories: readonly Category[], today: string,
) {
  const { start, end } = periodRange(granularity, periodKey)
  const yearly = granularity === 'year'
  const weekly = granularity === 'week'
  const pointCount = yearly ? 12 : weekly ? 7 : daysInMonth(periodKey)
  const byPoint = new Map<string, Bill[]>()
  const byCategory = new Map<string, { amountFen: bigint; bills: Bill[] }>()
  let totalFen = 0n
  let count = 0

  for (const bill of bills) {
    if (bill.type !== type || bill.date < start || bill.date > end) continue
    const amount = BigInt(bill.amountFen)
    totalFen += amount
    count++
    const key = yearly ? bill.date.slice(0, 7) : bill.date
    const point = byPoint.get(key)
    if (point) point.push(bill)
    else byPoint.set(key, [bill])
    const category = byCategory.get(bill.categoryId)
    if (category) {
      category.bills.push(bill)
      category.amountFen += amount
    } else byCategory.set(bill.categoryId, { amountFen: amount, bills: [bill] })
  }

  let maxPointFen = 0n
  const points = Array.from({ length: pointCount }, (_, index) => {
    const unit = pad(index + 1)
    const key = weekly ? new Date(Date.parse(start + 'T00:00:00Z') + index * 86_400_000).toISOString().split('T')[0]
      : `${periodKey}-${unit}`
    const rows = byPoint.get(key) ?? []
    const amountFen = rows.reduce((sum, bill) => sum + BigInt(bill.amountFen), 0n)
    if (amountFen > maxPointFen) maxPointFen = amountFen
    const shortLabel = weekly ? weekdays[index] : yearly ? `${index + 1}月` : unit
    const label = weekly ? `${shortLabel} ${shortDate(key.slice(-10))}` : yearly ? shortLabel : shortDate(key)
    const topBills = rows.sort((a, b) => b.amountFen - a.amountFen || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).slice(0, 3)
    return { key, label, shortLabel, amountFen, topBills, count: rows.length }
  })

  const categoryById = new Map(categories.map(category => [category.id, category]))
  const ranked = [...byCategory].sort(([, a], [, b]) => a.amountFen === b.amountFen ? 0 : a.amountFen > b.amountFen ? -1 : 1)
  const ranking = ranked.map(([categoryId, { amountFen, bills }]) => {
    const category = categoryById.get(categoryId)
    return {
      key: 'category:' + categoryId, name: category?.name ?? '其他', category, amountFen, bills,
      percentage: percentageOf(amountFen, totalFen),
    }
  })

  return { totalFen, averageFen: periodAverage(totalFen, granularity, periodKey, today), maxPointFen, count, points, ranking }
}

export function categoryMonthlyTrend(
  bills: readonly Bill[], type: BillType, categoryIds: ReadonlySet<string>, endMonth: string, count = 12,
) {
  const available = Math.min(count, (Number(endMonth.slice(0, 4)) - 1) * 12 + Number(endMonth.slice(5)))
  const months = Array.from({ length: available }, (_, index) => shiftMonth(endMonth, index - available + 1))
  const totals = new Map<string, bigint>(months.map(month => [month, 0n]))
  for (const bill of bills) {
    if (bill.type !== type || !categoryIds.has(bill.categoryId)) continue
    const month = bill.date.slice(0, 7)
    const current = totals.get(month)
    if (current !== undefined) totals.set(month, current + BigInt(bill.amountFen))
  }
  let maxFen = 0n
  const rows = months.map(month => {
    const amountFen = totals.get(month) ?? 0n
    if (amountFen > maxFen) maxFen = amountFen
    return { month, label: `${Number(month.slice(5))}月`, amountFen }
  })
  return { rows, maxFen }
}

function percentageOf(amountFen: bigint, totalFen: bigint) {
  return totalFen ? Number((amountFen * 1000n + totalFen / 2n) / totalFen) / 10 : 0
}

export function radarCategories(stats: ReturnType<typeof periodStatistics>, type: BillType,
  categories: readonly Category[], history: readonly Bill[]): CategoryBreakdown[] {
  const { ranking, totalFen } = stats
  if (ranking.length > 5) {
    const remainder = ranking.slice(4)
    const amountFen = remainder.reduce((sum, row) => sum + row.amountFen, 0n)
    return [...ranking.slice(0, 4), {
      key: 'remaining', name: ranking.slice(0, 4).some(row => row.name === '其他') ? '其余分类' : '其他', amountFen, bills: remainder.flatMap(row => row.bills),
      percentage: percentageOf(amountFen, totalFen),
    }]
  }
  if (ranking.length === 5) return ranking

  const rows: CategoryBreakdown[] = [...ranking]
  const names = new Set(ranking.map(row => row.name))
  const common = orderQuickCategories(categories.filter(row => row.type === type && !row.disabled), [...history])
  for (const category of common) {
    if (rows.length === 5) break
    if (names.has(category.name)) continue
    names.add(category.name)
    rows.push({
      key: 'empty:' + rows.length, name: category.name, category, amountFen: 0n, bills: [], percentage: 0,
    })
  }
  while (rows.length < 5) rows.push({ key: 'empty:' + rows.length, name: '', amountFen: 0n, bills: [], percentage: 0 })
  return rows
}

export interface RadarRank {
  label: string
  level: 1 | 2 | 3 | 4 | 5
  max: boolean
}

export function previousPeriodRange(granularity: StatsGranularity, key: string) {
  if (granularity === 'year') {
    const year = Number(key)
    if (year <= 1) return undefined
    return periodRange('year', String(year - 1).padStart(4, '0'))
  }
  if (granularity === 'month') {
    if (key <= '0001-01') return undefined
    return periodRange('month', shiftMonth(key, -1))
  }
  if (daysBetween(firstDate, key) < 7) return undefined
  return periodRange('week', shiftDate(key, -7))
}

export function radarRank(row: CategoryBreakdown, isLeader: boolean): RadarRank | undefined {
  if (row.amountFen <= 0n) return undefined
  if ((isLeader && row.percentage >= 35) || row.percentage >= 45) return { label: 'MAX', level: 5, max: true }
  if (row.percentage >= 30) return { label: 'LV.4', level: 4, max: false }
  if (row.percentage >= 18) return { label: 'LV.3', level: 3, max: false }
  if (row.percentage >= 8) return { label: 'LV.2', level: 2, max: false }
  return { label: 'LV.1', level: 1, max: false }
}

export function radarSurgeKey(
  rows: readonly CategoryBreakdown[], totalFen: bigint, prevBills: readonly Bill[], type: BillType,
) {
  if (totalFen <= 0n) return undefined
  const prevByCategory = new Map<string, bigint>()
  let prevTotal = 0n
  for (const bill of prevBills) {
    if (bill.type !== type) continue
    const amount = BigInt(bill.amountFen)
    prevTotal += amount
    prevByCategory.set(bill.categoryId, (prevByCategory.get(bill.categoryId) ?? 0n) + amount)
  }
  if (prevTotal <= 0n) return undefined

  for (let index = 0; index < rows.length; index++) {
    const row = rows[index]
    if (!row.category || row.amountFen <= 0n) continue
    const prevAmount = prevByCategory.get(row.category.id) ?? 0n
    if (index === 0) {
      if (prevAmount > 0n && row.amountFen * 100n >= prevAmount * 150n) return row.key
      if (prevAmount === 0n && row.amountFen * 100n >= totalFen * 30n) return row.key
    } else if (row.percentage >= 15 && prevAmount > 0n && row.amountFen * 100n >= prevAmount * 180n) {
      return row.key
    }
  }
  return undefined
}

export function radarStatus(stats: ReturnType<typeof periodStatistics>) {
  const { totalFen, ranking } = stats
  const top = ranking[0]
  if (totalFen <= 0n || !top) return '休养生息…'
  const second = ranking[1]
  if (top.percentage >= 60) return top.name + ' 破表!!'
  if (top.percentage >= 48) return top.name + ' 独大!'
  if (second && top.percentage + second.percentage >= 68 && second.percentage >= 22) {
    return top.name.length + second.name.length <= 6 ? `双核·${top.name}×${second.name}` : '双雄争霸!'
  }
  if (ranking.length >= 5 && top.percentage < 32) return '五维均衡!'
  if (top.percentage >= 35) return top.name + ' 偏科'
  return '稳扎稳打'
}

export function itemBreakdown(category: CategoryBreakdown) {
  const byItem = new Map<string, Bill[]>()
  for (const bill of category.bills) {
    if (!bill.itemId) continue
    const entries = byItem.get(bill.itemId)
    if (entries) entries.push(bill)
    else byItem.set(bill.itemId, [bill])
  }
  return (category.category?.items ?? []).flatMap(item => {
    const bills = byItem.get(item.id)
    if (!bills) return []
    const amountFen = bills.reduce((sum, bill) => sum + BigInt(bill.amountFen), 0n)
    return [{ ...item, bills, amountFen }]
  }).sort((a, b) => Number(b.amountFen - a.amountFen))
}
