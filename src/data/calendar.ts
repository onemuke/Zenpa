import { daysInMonth, summarize } from './format'
import type { Bill } from './model'

export function calendarMonth(month: string, bills: Bill[]) {
  const weekday = new Date(month + '-01T00:00:00Z').getUTCDay()
  const offset = (weekday + 6) % 7
  const byDate = new Map<string, Bill[]>()
  for (const bill of bills) {
    if (!bill.date.startsWith(month)) continue
    const rows = byDate.get(bill.date)
    if (rows) rows.push(bill)
    else byDate.set(bill.date, [bill])
  }
  const days = Array.from({ length: daysInMonth(month) }, (_, index) => {
    const date = month + '-' + String(index + 1).padStart(2, '0')
    const records = (byDate.get(date) ?? []).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    return { date, day: index + 1, records, ...summarize(records) }
  })
  return { offset, days }
}
