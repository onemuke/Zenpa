import { localDate, MAX_AMOUNT, parseAmount } from './format'
import { searchKey } from './global-search'
import type { Bill, BillInput, BillType, Category, Template } from './model'

export function suggestEntryNotes(templates: Template[], bills: Bill[], query: {
  type: BillType; categoryId: string; note: string
}) {
  const note = searchKey(query.note)

  function matches(row: Template | Bill) {
    return row.type === query.type && row.categoryId === query.categoryId
  }

  const saved = templates.filter(matches)
  const savedNotes = new Set(saved.flatMap(row => [row.note.trim(), row.name.trim()]))
  const history = new Map<string, { text: string; count: number; latest: string; rank: number }>()
  for (const bill of bills) {
    if (!matches(bill)) continue
    const text = bill.note.trim()
    const key = searchKey(text)
    if (!key || savedNotes.has(text)) continue
    const rank = !note ? 0 : key === note ? 3 : key.startsWith(note) ? 2 : key.includes(note) ? 1 : -1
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

  return [...history.values()]
    .sort((a, b) => b.rank - a.rank || b.latest.localeCompare(a.latest) || b.count - a.count)
    .slice(0, 6)
    .map(row => row.text)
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

export function appendAmountKey(value: string, key: string, wholeDigits: number) {
  if (key === 'Backspace') return value.slice(0, -1)
  if (key === '+' || key === '-') return value ? value.replace(/[+-]$/, '') + key : ''
  const term = value.split(/[+-]/).at(-1) ?? ''
  if (key === '.') return term.includes('.') ? value : value + (term ? '.' : '0.')
  if (term === '0') return value.slice(0, -1) + key
  const [whole, decimals] = term.split('.')
  if (decimals === undefined ? whole.length >= wholeDigits : decimals.length >= 2) return value
  return value + key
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

export function entryFrom(source: Bill | Template, today = localDate()): Omit<BillInput, 'amountFen'> & { amountFen?: number } {
  return {
    type: source.type, date: today, categoryId: source.categoryId, accountId: source.accountId,
    note: source.note, tagIds: [...(source.tagIds ?? [])], amountFen: source.amountFen,
  }
}
