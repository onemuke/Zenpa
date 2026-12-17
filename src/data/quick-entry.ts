import { localDate, MAX_AMOUNT, money, parseAmount } from './format'
import { searchKey } from './global-search'
import { itemOf } from './model'
import type { Bill, BillInput, BillType, Category, GearInput, GearItem, MonthlyReminder, Period, Snapshot, Subscription, Template } from './model'

export function entryNoteHistory(templates: Template[], bills: Bill[], query: {
  type: BillType; categoryId: string; itemId?: string; excludeId?: string
}) {
  function matches(row: Template | Bill) {
    return row.type === query.type && row.categoryId === query.categoryId && (!query.itemId || row.itemId === query.itemId)
  }

  const saved = templates.filter(matches)
  const savedNotes = new Set(saved.flatMap(row => [row.note.trim(), row.name.trim()]))
  const history = new Map<string, { text: string; count: number; latest: string }>()
  for (const bill of bills) {
    if (!matches(bill) || (query.excludeId && bill.id === query.excludeId)) continue
    const text = bill.note.trim()
    const key = searchKey(text)
    if (!key || savedNotes.has(text)) continue
    const previous = history.get(key)
    const latest = bill.source === 'import' ? bill.date : bill.createdAt
    history.set(key, {
      text: previous && previous.latest > latest ? previous.text : text,
      latest: previous && previous.latest > latest ? previous.latest : latest,
      count: (previous?.count ?? 0) + 1,
    })
  }

  return [...history.entries()].sort(([, a], [, b]) => b.latest.localeCompare(a.latest) || b.count - a.count)
}

export function suggestEntryNotes(history: ReturnType<typeof entryNoteHistory>, input: string) {
  const note = searchKey(input)
  if (!note) return history.slice(0, 6).map(([, row]) => row.text)
  const exact: string[] = [], prefixes: string[] = [], others: string[] = []
  for (const [key, row] of history) {
    if (key === note) exact.push(row.text)
    else if (key.startsWith(note)) {
      if (prefixes.length < 6) prefixes.push(row.text)
    } else if (others.length < 6 && key.includes(note)) others.push(row.text)
  }
  return [...exact, ...prefixes, ...others].slice(0, 6)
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
  if (templates.length < 2) return [...templates]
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
    return (second?.count ?? 0) - (first?.count ?? 0)
      || (second?.latest ?? '').localeCompare(first?.latest ?? '')
      || a.order - b.order
      || a.name.localeCompare(b.name, 'zh-CN')
      || a.id.localeCompare(b.id)
  })
}

export function entryFrom(source: Bill | Template, today = localDate()): Omit<BillInput, 'amountFen'> & { amountFen?: number } {
  return {
    type: source.type, date: today, categoryId: source.categoryId, itemId: source.itemId, accountId: source.accountId,
    note: source.note, ...('excludeBudget' in source && source.excludeBudget ? { excludeBudget: true } : {}),
    tagIds: [...(source.tagIds ?? [])], amountFen: source.amountFen,
  }
}

export type EntryLink =
  | { type: 'purchase'; gear: GearInput }
  | { type: 'sale'; gear: GearItem }
  | { type: 'renew'; subscription: Subscription }
  | { type: 'subscribe'; name: string; period: Period }
  | { type: 'schedule'; schedule: MonthlyReminder }

export function usableTemplate(data: Snapshot, row: Template) {
  return data.accounts.some(account => account.id === row.accountId && !account.disabled)
    && data.categories.some(category => category.id === row.categoryId && category.type === row.type
      && !category.disabled && !itemOf(category, row.itemId)?.disabled)
}

export function entryTemplates(data: Snapshot) {
  return orderTemplates(data.templates.filter(row => usableTemplate(data, row)), data.bills)
}

export const templateLimit = 6
export const entryWholeDigits = 5
export const maxEntryAmountFen = 10 ** (entryWholeDigits + 2) - 1
export const entryAmountLimit = '单笔金额最高 ' + money(maxEntryAmountFen)

export function templateIcon(template: Template, category?: Category) {
  return template.icon ?? itemOf(category, template.itemId)?.icon ?? category?.icon
}

export function commonAmounts(bills: Bill[], categoryId: string, today: string, itemId?: string) {
  const counts = new Map<number, { count: number; latest: string }>()
  const start = String(Number(today.slice(0, 4)) - 1) + today.slice(4)
  for (const bill of bills) {
    if (bill.categoryId !== categoryId || (itemId && bill.itemId !== itemId) || bill.date < start || bill.date > today || bill.subscriptionId) continue
    const entry = counts.get(bill.amountFen) ?? { count: 0, latest: '' }
    entry.count++
    if (entry.latest < bill.date) entry.latest = bill.date
    counts.set(bill.amountFen, entry)
  }
  return [...counts].filter(([, row]) => row.count >= 2)
    .sort(([, a], [, b]) => b.count - a.count || b.latest.localeCompare(a.latest))
    .slice(0, 4).map(([amount]) => amount)
}
