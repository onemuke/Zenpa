import type { BillType, Snapshot } from './model'

interface Usage {
  score: number
  latest: number
}
interface UsedNote extends Usage {
  text: string
  key: string
  type: BillType
}

const dayMs = 86_400_000
const normalize = (value: string) => value.normalize('NFKC').toLocaleLowerCase().trim().replace(/\s+/g, ' ')

function recency(timestamp: number, now: number) {
  const days = (now - timestamp) / dayMs
  return days <= 7 ? 4 : days <= 30 ? 2 : 1
}

function addUsage(usage: Usage | undefined, timestamp: number, now: number) {
  const weight = recency(timestamp, now)
  return { score: (usage?.score ?? 0) + weight, latest: Math.max(usage?.latest ?? -Infinity, timestamp) }
}

export function entryHistory(data: Snapshot, excludedId?: string, now = Date.now()) {
  const activeAccounts = new Set(data.accounts.filter(account => !account.disabled).map(account => account.id))
  const categoryIds = new Set(data.categories.map(category => category.id))
  const notes = new Map<string, UsedNote>()
  const recentCategories: Partial<Record<BillType, { id: string; timestamp: number }>> = {}
  let recentAccount: { id: string; timestamp: number } | undefined

  for (const bill of data.bills) {
    if (bill.id === excludedId) continue

    const created = Date.parse(bill.createdAt)
    const usedAt = bill.source === 'import' ? Date.parse(bill.date) : created
    const text = bill.note.trim()
    const key = normalize(text)
    if (key) {
      const noteKey = bill.type + ':' + key
      const current = notes.get(noteKey)
      notes.set(noteKey, {
        ...addUsage(current, usedAt, now), type: bill.type, key,
        text: current && current.latest > usedAt ? current.text : text,
      })
    }

    if (bill.source !== 'manual') continue
    if (activeAccounts.has(bill.accountId) && (!recentAccount || created > recentAccount.timestamp)) {
      recentAccount = { id: bill.accountId, timestamp: created }
    }
    const recent = recentCategories[bill.type]
    if (categoryIds.has(bill.categoryId) && (!recent || created > recent.timestamp)) {
      recentCategories[bill.type] = { id: bill.categoryId, timestamp: created }
    }
  }

  return { notes: [...notes.values()], recentCategories, recentAccount, now }
}
