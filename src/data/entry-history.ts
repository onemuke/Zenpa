import type { Snapshot } from './model'

export function recentAccountId(data: Snapshot) {
  const active = new Set(data.accounts.filter(account => !account.disabled).map(account => account.id))
  let latest: { id: string; timestamp: number } | undefined
  for (const bill of data.bills) {
    if (bill.source !== 'manual' || !active.has(bill.accountId)) continue
    const timestamp = Date.parse(bill.createdAt)
    if (!latest || timestamp > latest.timestamp) latest = { id: bill.accountId, timestamp }
  }
  return latest?.id
}
