import { compactMoney, daysBetween, daysInMonth, shiftDate, shiftMonth } from './format'
import type { Bill, BookData, DayStat } from './model'
import { periodStatistics } from './statistics'
import { monthSubscriptionEvents } from './subscriptions'

function streak(days: DayStat[], today: string) {
  let count = 0
  for (let i = days.length - 1; i >= 0; i--) {
    const date = days[i].date
    if (date > today) continue
    if (daysBetween(date, today) !== count) break
    count++
  }
  return count
}

// 同一项统计在跑马灯中读作一句话，在热敏小票上分成名称和值。
export type LedgerHeadline = { text: string; label: string; value: string; lead?: boolean }

export function ledgerNews(data: BookData, bills: Bill[], month: string, today: string, privacy: boolean, remaining?: bigint) {
  const news: LedgerHeadline[] = []
  const current = month === today.slice(0, 7)
  if (month > today.slice(0, 7)) return news
  const label = current ? '本月' : Number(month.slice(5)) + '月'
  const { dayStats, subscriptions, renewals } = data
  const stats = periodStatistics('month', month, 'expense', bills, data.categories, today)

  if (!privacy && remaining !== undefined) {
    const value = compactMoney(remaining < 0n ? -remaining : remaining)
    const status = remaining < 0n ? '预算已超出' : '预算还剩'
    news.push({ text: `${label}${status} ${value}`, label: status, value })
  }

  if (!privacy && month > '0001-01' && stats.totalFen > 0n) {
    const previous = shiftMonth(month, -1)
    const lastDay = current ? Math.min(Number(today.slice(8)), daysInMonth(previous)) : daysInMonth(previous)
    const previousEnd = previous + '-' + String(lastDay).padStart(2, '0')
    const previousTotal = dayStats.reduce((sum, day) =>
      day.date.startsWith(previous) && day.date <= previousEnd ? sum + BigInt(day.expenseFen) : sum, 0n)
    const difference = stats.totalFen - previousTotal
    if (previousTotal && difference) {
      const change = (current ? '比上月同期' : '比上月') + (difference < 0n ? '少花' : '多花')
      const value = compactMoney(difference < 0n ? -difference : difference)
      news.push({ text: `${label}${change} ${value}`, label: change, value })
    }
  }

  const [top, second] = stats.ranking
  if (top && top.amountFen !== second?.amountFen) {
    news.push({ text: `${label}${top.name}支出占比最高`, label: '支出占比最高', value: top.name })
  }
  if (!privacy && stats.totalFen) {
    const value = compactMoney(stats.averageFen)
    news.push({ text: `${label}平均每天花费 ${value}`, label: '日均支出', value, lead: true })
  }

  if (current) {
    const end = shiftDate(today, 6)
    const months = new Set([month, end.slice(0, 7)])
    const upcoming = [...months].flatMap(key => monthSubscriptionEvents(subscriptions, renewals, key, today))
      .filter(event => !event.paid && event.date >= today && event.date <= end)
    if (upcoming.length) news.push({ text: `未来 7 天有 ${upcoming.length} 笔续费`, label: '未来 7 天续费', value: `${upcoming.length} 笔` })
    const consecutive = streak(dayStats, today)
    if (consecutive > 1) news.push({ text: `已连续记账 ${consecutive} 天`, label: '连续记账', value: `${consecutive} 天` })
  }

  // 从第一笔账开始统计，今天尚未结束。
  const first = dayStats[0]?.date
  if (first && bills.length) {
    const days = stats.points.filter(day => day.key >= first && day.key < today && !day.amountFen).length
    if (days) news.push({ text: `${label}有 ${days} 天没记支出`, label: '未记支出', value: `${days} 天` })
  }
  return news
}
