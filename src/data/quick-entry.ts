import { localDate } from './format'
import type { Bill, BillInput, Category, Template } from './model'

export function orderTemplates(templates: Template[], bills: Bill[]) {
  const usage = new Map<string, { count: number; latest: string }>()
  for (const bill of bills) {
    if (!bill.templateId) continue
    const previous = usage.get(bill.templateId)
    usage.set(bill.templateId, {
      count: (previous?.count ?? 0) + 1,
      latest: previous && previous.latest > bill.createdAt ? previous.latest : bill.createdAt,
    })
  }
  return [...templates].sort((a, b) => {
    const first = usage.get(a.id)
    const second = usage.get(b.id)
    return Number(!!b.pinned) - Number(!!a.pinned)
      || (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER)
      || (second?.count ?? 0) - (first?.count ?? 0)
      || (second?.latest ?? '').localeCompare(first?.latest ?? '')
      || a.name.localeCompare(b.name, 'zh-CN')
      || a.id.localeCompare(b.id)
  })
}

export function orderQuickCategories(categories: Category[], bills: Bill[]) {
  const usage = new Map<string, { count: number; latest: string }>()
  for (const bill of bills) {
    const previous = usage.get(bill.categoryId)
    const date = bill.source === 'import' ? bill.date : bill.createdAt
    usage.set(bill.categoryId, {
      count: (previous?.count ?? 0) + 1, latest: previous && previous.latest > date ? previous.latest : date,
    })
  }
  return [...categories].sort((a, b) => {
    const first = usage.get(a.id)
    const second = usage.get(b.id)
    return Number(!!a.quickHidden) - Number(!!b.quickHidden)
      || Number(!!b.quickPinned) - Number(!!a.quickPinned)
      || (a.quickOrder ?? Number.MAX_SAFE_INTEGER) - (b.quickOrder ?? Number.MAX_SAFE_INTEGER)
      || (second?.count ?? 0) - (first?.count ?? 0)
      || (second?.latest ?? '').localeCompare(first?.latest ?? '')
      || a.order - b.order
      || a.name.localeCompare(b.name, 'zh-CN')
      || a.id.localeCompare(b.id)
  })
}

export function recentBills(bills: Bill[]) {
  return [...bills].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.date.localeCompare(a.date) || a.id.localeCompare(b.id)).slice(0, 8)
}

export function entryFrom(source: Bill | Template, today = localDate()): Omit<BillInput, 'amountFen'> & { amountFen?: number } {
  return {
    type: source.type, date: today, categoryId: source.categoryId, accountId: source.accountId,
    note: source.note, tagIds: [...(source.tagIds ?? [])], amountFen: source.amountFen,
  }
}

export function quickAmounts(saved: number[], bills: Bill[], categoryId: string) {
  const usage = new Map<number, { count: number; latest: string }>()
  const custom = new Set(saved)
  for (const bill of bills) {
    if (bill.categoryId !== categoryId || custom.has(bill.amountFen)) continue
    const previous = usage.get(bill.amountFen)
    const date = bill.source === 'import' ? bill.date : bill.createdAt
    usage.set(bill.amountFen, {
      count: (previous?.count ?? 0) + 1, latest: previous && previous.latest > date ? previous.latest : date,
    })
  }
  const suggested = [...usage].sort(([, a], [, b]) => b.count - a.count || b.latest.localeCompare(a.latest))
    .slice(0, 3).map(([amount]) => amount)
  return [...saved, ...suggested]
}
