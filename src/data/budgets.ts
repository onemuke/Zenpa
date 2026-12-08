import type { Bill, Budget } from './model'

export function monthlySpending(bills: Bill[], month: string) {
  const spending = new Map<string, bigint>([['', 0n]])
  for (const bill of bills) {
    if (bill.type !== 'expense' || !bill.date.startsWith(month)) continue
    const amount = BigInt(bill.amountFen)
    spending.set('', (spending.get('') ?? 0n) + amount)
    spending.set(bill.categoryId, (spending.get(bill.categoryId) ?? 0n) + amount)
  }
  return spending
}

export function budgetUsage(budget: Budget, spending: Map<string, bigint>) {
  const limit = BigInt(budget.amountFen)
  const used = spending.get(budget.categoryId) ?? 0n
  const remaining = limit - used
  const rate = (used * 1000n + limit / 2n) / limit
  return { limit, used, remaining, rate: Number(rate) / 10, over: remaining < 0n }
}
