import { summarize } from './format'
import type { Bill } from './model'

export function statementTotals(bills: Bill[]) {
  const byMonth = new Map<string, Bill[]>()
  const byYear = new Map<string, Bill[]>()
  for (const bill of bills) {
    const month = bill.date.slice(0, 7)
    const year = month.slice(0, 4)
    const monthly = byMonth.get(month)
    if (monthly) monthly.push(bill)
    else byMonth.set(month, [bill])
    const yearly = byYear.get(year)
    if (yearly) yearly.push(bill)
    else byYear.set(year, [bill])
  }
  return {
    total: summarize(bills),
    months: new Map([...byMonth].map(([month, rows]) => [month, summarize(rows)])),
    years: new Map([...byYear].map(([year, rows]) => [year, summarize(rows)])),
  }
}
