import { summarize } from './format'
import type { Bill, DayStat } from './model'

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

export function statementTotalsFromDays(dayStats: readonly DayStat[]) {
  type Totals = { income: bigint; expense: bigint; balance: bigint }
  let totalIncome = 0n
  let totalExpense = 0n
  const months = new Map<string, Totals>()
  const years = new Map<string, Totals>()
  for (const day of dayStats) {
    const income = BigInt(day.incomeFen)
    const expense = BigInt(day.expenseFen)
    totalIncome += income
    totalExpense += expense
    const month = day.date.slice(0, 7)
    const year = month.slice(0, 4)
    const m = months.get(month)
    if (m) { m.income += income; m.expense += expense; m.balance = m.income - m.expense }
    else months.set(month, { income, expense, balance: income - expense })
    const y = years.get(year)
    if (y) { y.income += income; y.expense += expense; y.balance = y.income - y.expense }
    else years.set(year, { income, expense, balance: income - expense })
  }
  return {
    total: { income: totalIncome, expense: totalExpense, balance: totalIncome - totalExpense },
    months,
    years,
  }
}
