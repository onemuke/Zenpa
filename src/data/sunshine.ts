import { daysBetween, shiftMonth } from './format'
import type { Bill, Category } from './model'

export function fogCategory(categories: readonly Category[]) {
  return categories.find(c => c.type === 'expense' && (c.id === 'fog' || c.name === '迷雾'))
}

export function sunshine(data: { categories: readonly Category[]; bills: readonly Bill[] }, today: string) {
  const fog = fogCategory(data.categories)
  if (!fog) return
  const dates = new Map<string, number>()
  for (const bill of data.bills) {
    if (bill.categoryId === fog.id && bill.date <= today) dates.set(bill.date, (dates.get(bill.date) ?? 0) + 1)
  }
  const days = [...dates.keys()].sort()
  const last = days.at(-1)
  if (!last) return
  const current = daysBetween(last, today)
  let best = current
  for (let i = 1; i < days.length; i++) best = Math.max(best, daysBetween(days[i - 1], days[i]) - 1)
  const counts = new Map<string, number>()
  for (const [day, count] of dates) {
    const month = day.slice(0, 7)
    counts.set(month, (counts.get(month) ?? 0) + count)
  }
  const trend = Array.from({ length: 6 }, (_, index) => shiftMonth(today.slice(0, 7), index - 5))
    .filter(month => month >= days[0].slice(0, 7))
    .map(month => ({ month, count: counts.get(month) ?? 0 }))
  return { current, best, dates, counts, trend, first: days[0], last }
}
