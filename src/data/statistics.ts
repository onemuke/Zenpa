import { daysBetween, daysInMonth, money, monthLabel, shiftDate, shiftMonth, shortDate } from './format'
import { defaultCategories } from './model'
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

export function periodOptions(granularity: StatsGranularity, bills: readonly Bill[], today: string, selectedMonth?: string) {
  const current = periodKeyFor(granularity, today)
  const year = Number(today.slice(0, 4))
  const month = Number(today.slice(5, 7))
  const recent = granularity === 'week'
    ? Array.from({ length: Math.min(8, daysBetween(firstDate, current) / 7 + 1) }, (_, index) => shiftDate(current, -index * 7))
    : granularity === 'month'
      ? Array.from({ length: Math.min(12, (year - 1) * 12 + month) }, (_, index) => shiftMonth(current, -index))
      : Array.from({ length: Math.min(2, year) }, (_, index) => String(year - index).padStart(4, '0'))
  const keys = new Set(recent)
  if (granularity === 'month' && selectedMonth) keys.add(selectedMonth)
  for (const bill of bills) keys.add(periodKeyFor(granularity, bill.date))
  return [...keys].sort().map(key => {
    const { start, end } = periodRange(granularity, key)
    let label: string
    if (granularity === 'week') {
      const range = `${numericDate(start)}–${numericDate(end)}`
      label = key === current ? '本周' : key === recent[1] ? '上周'
        : start.slice(0, 4) === today.slice(0, 4) ? range : `${Number(start.slice(0, 4))}/${range}`
    } else if (granularity === 'month') label = key === current ? '本月' : key === recent[1] ? '上月'
      : key.slice(0, 4) === today.slice(0, 4) ? `${Number(key.slice(5))}月` : monthLabel(key)
    else label = key === current ? '今年' : key === recent[1] ? '去年' : `${Number(key)}年`
    return { key, label, start, end }
  })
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
    const topBills = rows.sort((a, b) => b.amountFen - a.amountFen || b.date.localeCompare(a.date)).slice(0, 3)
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

  const currentPeriod = today >= start && today <= end
  const elapsed = !currentPeriod ? pointCount
    : yearly ? Number(today.slice(5, 7))
      : weekly ? Math.max(1, Math.min(7, daysBetween(start, today) + 1))
        : Number(today.slice(8))
  const divisor = BigInt(Math.max(1, elapsed))
  return { totalFen, averageFen: (totalFen + divisor / 2n) / divisor, maxPointFen, count, points, ranking }
}

export function categoryMonthlyTrend(
  bills: readonly Bill[], type: BillType, categoryIds: ReadonlySet<string>, endMonth: string, count = 12,
) {
  const months = Array.from({ length: count }, (_, index) => shiftMonth(endMonth, index - count + 1))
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
      key: 'remaining', name: '其他', amountFen, bills: remainder.flatMap(row => row.bills),
      percentage: percentageOf(amountFen, totalFen),
    }]
  }
  if (ranking.length === 5) return ranking

  const rows: CategoryBreakdown[] = [...ranking]
  const names = new Set(ranking.map(row => row.name))
  const common = orderQuickCategories(categories.filter(row => row.type === type), [...history])
  for (const category of [...common, ...defaultCategories.filter(row => row.type === type)]) {
    if (rows.length === 5) break
    if (names.has(category.name)) continue
    names.add(category.name)
    rows.push({
      key: 'empty:' + rows.length, name: category.name, category, amountFen: 0n, bills: [], percentage: 0,
    })
  }
  return rows
}

export function radarStatus(stats: ReturnType<typeof periodStatistics>, granularity: StatsGranularity, key: string,
  type: BillType, bills: readonly Bill[]) {
  const { totalFen, ranking } = stats
  const top = ranking[0]
  if (top && top.amountFen * 100n >= totalFen * 65n) return top.name + ' 破表！'

  const { start } = periodRange(granularity, key)
  if (totalFen && start > firstDate) {
    const previousKey = periodKeyFor(granularity, shiftDate(start, -1))
    const previous = periodRange(granularity, previousKey)
    const priorFen = bills.reduce((sum, bill) => bill.type === type && bill.date >= previous.start && bill.date <= previous.end
      ? sum + BigInt(bill.amountFen) : sum, 0n)
    if (priorFen && totalFen !== priorFen) {
      if (type === 'expense' && priorFen > totalFen) return '比上期省了 ' + money(priorFen - totalFen)
      if (type === 'income' && priorFen < totalFen) return '比上期多了 ' + money(totalFen - priorFen)
    }
  }
  return '风平浪静…'
}

export function itemBreakdown(category: CategoryBreakdown) {
  if (!category.category?.items?.length) return []
  const groups = new Map<string, { count: number; amountFen: bigint }>()
  for (const bill of category.bills) {
    const key = bill.itemId ?? ''
    const group = groups.get(key) ?? { count: 0, amountFen: 0n }
    group.count++
    group.amountFen += BigInt(bill.amountFen)
    groups.set(key, group)
  }
  if (groups.size === 1 && groups.has('')) return []
  return [...groups].map(([id, group]) => {
    const item = category.category?.items?.find(row => row.id === id)
    return { ...group, id, name: item?.name ?? '未选项目', icon: item?.icon }
  }).sort((a, b) => Number(b.amountFen - a.amountFen))
}
