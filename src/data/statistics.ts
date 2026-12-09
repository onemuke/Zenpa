import { daysBetween, daysInMonth, monthLabel, shiftDate, shiftMonth, shortDate } from './format'
import { categoryIconFallback, resolveIcon } from './icon-catalog'
import type { Bill, BillType, Category } from './model'

export type StatsGranularity = 'week' | 'month' | 'year'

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

export function periodOptions(granularity: StatsGranularity, bills: readonly Bill[], today: string) {
  const current = periodKeyFor(granularity, today)
  const year = Number(today.slice(0, 4))
  const month = Number(today.slice(5, 7))
  const recent = granularity === 'week'
    ? Array.from({ length: Math.min(8, daysBetween(firstDate, current) / 7 + 1) }, (_, index) => shiftDate(current, -index * 7))
    : granularity === 'month'
      ? Array.from({ length: Math.min(12, (year - 1) * 12 + month) }, (_, index) => shiftMonth(current, -index))
      : Array.from({ length: Math.min(2, year) }, (_, index) => String(year - index).padStart(4, '0'))
  const keys = new Set(recent)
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

  for (const bill of bills) {
    if (bill.type !== type || bill.date < start || bill.date > end) continue
    const amount = BigInt(bill.amountFen)
    totalFen += amount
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
    return { key, label, shortLabel, amountFen, yuan: Number(amountFen) / 100, topBills, count: rows.length }
  })

  const categoryById = new Map(categories.map(category => [category.id, category]))
  const ranked = [...byCategory].sort(([, a], [, b]) => a.amountFen === b.amountFen ? 0 : a.amountFen > b.amountFen ? -1 : 1)
  const topFen = ranked[0]?.[1].amountFen ?? 0n
  const ranking = ranked.map(([categoryId, { amountFen, bills }]) => {
    const category = categoryById.get(categoryId)
    return {
      categoryId, name: category?.name ?? '其他', category, amountFen, yuan: Number(amountFen) / 100,
      percentage: totalFen ? Number((amountFen * 1000n + totalFen / 2n) / totalFen) / 10 : 0,
      shareOfTop: topFen ? Number(amountFen) / Number(topFen) * 100 : 0,
      color: resolveIcon(category, categoryIconFallback(type)).palette.chart, bills,
    }
  })

  const divisor = BigInt(!weekly && !yearly && today >= start && today <= end ? Number(today.slice(8)) : pointCount)
  return { totalFen, averageFen: (totalFen + divisor / 2n) / divisor, maxPointFen, points, ranking }
}
