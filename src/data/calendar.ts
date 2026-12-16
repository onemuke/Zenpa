import { daysInMonth, summarize } from './format'
import type { Bill } from './model'

export function monthDates(month: string) {
  const weekday = new Date(month + '-01T00:00:00Z').getUTCDay()
  const offset = (weekday + 6) % 7
  const days = Array.from({ length: daysInMonth(month) }, (_, index) => ({
    date: month + '-' + String(index + 1).padStart(2, '0'), day: index + 1,
  }))
  return { offset, days }
}

export function calendarMonth(month: string, bills: Bill[]) {
  const calendar = monthDates(month)
  const byDate = new Map<string, Bill[]>()
  for (const bill of bills) {
    if (!bill.date.startsWith(month)) continue
    const rows = byDate.get(bill.date)
    if (rows) rows.push(bill)
    else byDate.set(bill.date, [bill])
  }
  const days = calendar.days.map(({ date, day }) => {
    const records = (byDate.get(date) ?? []).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    return { date, day, records, ...summarize(records) }
  })
  return { offset: calendar.offset, days, totals: summarize(days.flatMap(row => row.records)) }
}

export function calendarSpending(calendar: ReturnType<typeof calendarMonth>, today: string) {
  const { days, totals } = calendar
  const elapsed = BigInt(days.find(row => row.date === today)?.day ?? days.length)
  const spending = days.filter(row => row.expense > 0n)
  const peak = spending.reduce((max, row) => row.expense > max ? row.expense : max, 0n)
  return {
    peak, days: spending.length,
    count: spending.reduce((count, row) => count + row.records.filter(bill => bill.type === 'expense').length, 0),
    average: (totals.expense + elapsed / 2n) / elapsed,
  }
}
