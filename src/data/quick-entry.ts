import { localDate, MAX_AMOUNT, parseAmount } from './format'
import { searchKey } from './global-search'
import type { Bill, BillInput, BillType, Category, Template } from './model'

interface EntrySuggestion {
  id: string
  label: string
  note: string
  amountFen?: number
  templateId?: string
}

export function suggestEntryTemplates(templates: Template[], bills: Bill[], query: {
  type: BillType; categoryId: string; note: string
}): EntrySuggestion[] {
  const note = searchKey(query.note)

  function matches(row: Template | Bill) {
    return row.type === query.type && row.categoryId === query.categoryId
  }

  function noteRank(...values: string[]) {
    if (!note) return 0
    return Math.max(...values.map(value => {
      const text = searchKey(value)
      return text === note ? 3 : text.startsWith(note) ? 2 : text.includes(note) ? 1 : -1
    }))
  }

  const saved = orderTemplates(templates.filter(matches), bills).flatMap(row => {
    const text = row.note.trim() || row.name
    const rank = noteRank(text, row.name)
    return rank < 0 ? [] : [{ row, rank, text }]
  }).sort((a, b) => b.rank - a.rank)
  const savedKeys = new Set(saved.map(({ text }) => searchKey(text)))
  const history = new Map<string, { text: string; count: number; latest: string; rank: number }>()
  for (const bill of bills) {
    if (!matches(bill)) continue
    const text = bill.note.trim()
    const key = searchKey(text)
    if (!key || savedKeys.has(key)) continue
    const rank = noteRank(text)
    if (rank < 0) continue
    const previous = history.get(key)
    const latest = bill.source === 'import' ? bill.date : bill.createdAt
    history.set(key, {
      text: previous && previous.latest > latest ? previous.text : text,
      latest: previous && previous.latest > latest ? previous.latest : latest,
      count: (previous?.count ?? 0) + 1,
      rank,
    })
  }

  return [
    ...saved.map(({ row, text }) => ({ id: 'template:' + row.id, label: row.name, note: text, amountFen: row.amountFen, templateId: row.id })),
    ...[...history].filter(([, row]) => row.count >= 2)
      .sort(([, a], [, b]) => b.rank - a.rank || b.count - a.count || b.latest.localeCompare(a.latest))
      .map(([key, row]) => ({ id: 'note:' + key, label: row.text, note: row.text })),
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

export function orderTemplates<T extends Template>(templates: T[], bills: Bill[]) {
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
