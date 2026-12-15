import { daysInMonth } from './format'
import type { Bill, Budget } from './model'

export function monthlySpending(bills: Bill[], month: string) {
  const spending = new Map<string, bigint>([['', 0n]])
  for (const bill of bills) {
    if (bill.type !== 'expense' || bill.excludeBudget || !bill.date.startsWith(month)) continue
    const amount = BigInt(bill.amountFen)
    spending.set('', (spending.get('') ?? 0n) + amount)
    spending.set(bill.categoryId, (spending.get(bill.categoryId) ?? 0n) + amount)
  }
  return spending
}

export function budgetsForMonth(budgets: Budget[], month: string) {
  const latest = new Map<string, Budget>()
  for (const row of budgets) {
    if (row.month > month || (row.month < month && row.recurringFen === null)) continue
    const prior = latest.get(row.categoryId)
    if (prior && prior.month >= row.month) continue
    const amountFen = row.month === month ? row.amountFen : row.recurringFen ?? row.amountFen
    latest.set(row.categoryId, { ...row, amountFen })
  }
  return [...latest.values()].filter(row => row.amountFen > 0)
}

export function budgetPace(today: string) {
  const days = daysInMonth(today.slice(0, 7))
  const day = Number(today.slice(8))
  return { percent: day * 100 / days, daysLeft: days - day + 1 }
}

export function budgetUsage(budget: Budget, spending: Map<string, bigint>, timePercent?: number) {
  const limit = BigInt(budget.amountFen)
  const used = spending.get(budget.categoryId) ?? 0n
  const remaining = limit - used
  const rate = (used * 1000n + limit / 2n) / limit
  const percent = Number(rate) / 10
  const warning = remaining >= 0n && (percent >= 80 || (timePercent !== undefined && percent > timePercent + 10))
  return { limit, used, remaining, rate: percent, over: remaining < 0n, warning }
}

export function dailyAllowance(remaining: bigint, today: string) {
  return remaining / BigInt(budgetPace(today).daysLeft)
}
