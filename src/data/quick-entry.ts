import { localDate, MAX_AMOUNT, parseAmount } from './format'
import { searchKey } from './global-search'
import type { Bill, BillInput, BillType, Category, Template } from './model'

interface EntrySuggestion {
  id: string
  label: string
  type: BillType
  categoryId: string
  accountId: string
  amountFen?: number
  note: string
  fromTemplate: boolean
  templateId?: string
}

export function suggestEntryTemplates(templates: Template[], bills: Bill[], query: {
  type: BillType; categoryId?: string; amountFen?: number; note?: string
}): EntrySuggestion[] {
  const amount = query.amountFen && query.amountFen > 0 ? query.amountFen : undefined
  const note = searchKey(query.note ?? '')
  if (amount === undefined && !query.categoryId && !note) return []

  function matches(row: Template | Bill) {
    return row.type === query.type && (amount !== undefined ? row.amountFen === amount
      : !query.categoryId || row.categoryId === query.categoryId)
  }

  function noteRank(...values: string[]) {
    if (!note) return 0
    return Math.max(...values.map(value => {
      const text = searchKey(value)
      return text === note ? 3 : text.startsWith(note) ? 2 : text.includes(note) ? 1 : -1
    }))
  }

  const keyFor = (row: Template | Bill) => JSON.stringify([row.type, row.categoryId, row.amountFen, row.note.trim()])
  const saved = orderTemplates(templates.filter(matches), bills).flatMap(row => {
    const rank = noteRank(row.note, row.name)
    return rank < 0 ? [] : [{ row, rank }]
  }).sort((a, b) => b.rank - a.rank
    || Number(b.row.categoryId === query.categoryId) - Number(a.row.categoryId === query.categoryId))
  const savedKeys = new Set(saved.map(({ row }) => keyFor(row)))
  const history = new Map<string, { row: Bill; count: number; latest: string; rank: number }>()
  for (const bill of bills) {
    if (!bill.note.trim() || !matches(bill)) continue
    const rank = noteRank(bill.note)
    if (rank < 0) continue
    const key = keyFor(bill)
    if (savedKeys.has(key)) continue
    const previous = history.get(key)
    const latest = bill.source === 'import' ? bill.date : bill.createdAt
    history.set(key, {
      row: previous && previous.latest >= latest ? previous.row : bill,
      latest: previous && previous.latest >= latest ? previous.latest : latest,
      count: (previous?.count ?? 0) + 1, rank,
    })
  }

  function candidate(row: Template | Bill, label: string, templateId?: string): EntrySuggestion {
    return {
      id: row.id, label, type: row.type, categoryId: row.categoryId, accountId: row.accountId,
      amountFen: row.amountFen, note: row.note, fromTemplate: templateId !== undefined,
      ...(templateId !== undefined ? { templateId } : {}),
    }
  }

  return [
    ...saved.map(({ row }) => candidate(row, row.name, row.id)),
    ...[...history.values()].filter(({ count }) => amount !== undefined || count >= 2)
      .sort((a, b) => b.rank - a.rank
        || Number(b.row.categoryId === query.categoryId) - Number(a.row.categoryId === query.categoryId)
        || b.count - a.count || b.latest.localeCompare(a.latest))
      .map(({ row }) => candidate(row, row.note.trim())),
  ].slice(0, 6)
}

export function evaluateAmountExpression(expr: string): number | null {
  const parts = expr.trim().split(/\s*([+-])\s*/)
  let total = 0n
  for (let index = 0; index < parts.length; index += 2) {
    const term = parts[index]
    const amount = parseAmount(term.startsWith('.') ? '0' + term : term)
    if (amount === null || !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(term)) return null
    total += (parts[index - 1] === '-' ? -1n : 1n) * BigInt(amount)
  }
  return total > 0n && total <= BigInt(MAX_AMOUNT) ? Number(total) : null
}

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
