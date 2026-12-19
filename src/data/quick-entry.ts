import { localDate, MAX_AMOUNT, money, parseAmount } from './format'
import { searchKey } from './global-search'
import { itemOf } from './model'
import type { Bill, BillInput, Category, GearInput, GearItem, MonthlyReminder, Period, Snapshot, Subscription, Template } from './model'

export interface CategoryNoteSummary {
  itemId?: string
  text: string
  key: string
  count: number
  latest: string
  previous?: string
}

export function entryNoteHistory(templates: Template[], rows: CategoryNoteSummary[], categoryId: string, itemId?: string, exclude?: Bill) {
  const saved = templates.filter(row => row.categoryId === categoryId && (!itemId || row.itemId === itemId))
  const savedNotes = new Set(saved.flatMap(row => [row.note.trim(), row.name.trim()]))
  const history = new Map<string, { text: string; count: number; latest: string }>()
  for (const row of rows) {
    if ((itemId && row.itemId !== itemId) || savedNotes.has(row.text)) continue
    const skip = exclude?.categoryId === categoryId && exclude.itemId === row.itemId && exclude.note.trim() === row.text
    const count = row.count - Number(skip)
    if (!count) continue
    const latest = skip && row.latest === (exclude.source === 'import' ? exclude.date : exclude.createdAt)
      ? row.previous! : row.latest
    const prev = history.get(row.key)
    if (!prev) history.set(row.key, { text: row.text, latest, count })
    else {
      prev.count += count
      if (latest > prev.latest) { prev.latest = latest; prev.text = row.text }
    }
  }
  return [...history.entries()].sort(([, a], [, b]) => (a.latest < b.latest ? 1 : a.latest > b.latest ? -1 : 0) || b.count - a.count)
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

export type TemplateUsage = Map<string, { count: number; latest: string }>

export function orderTemplates<T extends Template>(templates: T[], usage: TemplateUsage) {
  return [...templates].sort((a, b) => {
    const first = usage.get(a.id)
    const second = usage.get(b.id)
    return Number(!!b.pinned) - Number(!!a.pinned)
      || (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER)
      || (second?.count ?? 0) - (first?.count ?? 0)
      || ((first?.latest ?? '') < (second?.latest ?? '') ? 1 : (first?.latest ?? '') > (second?.latest ?? '') ? -1 : 0)
      || a.name.localeCompare(b.name, 'zh-CN')
      || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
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
      || ((first?.latest ?? '') < (second?.latest ?? '') ? 1 : (first?.latest ?? '') > (second?.latest ?? '') ? -1 : 0)
      || a.order - b.order
      || a.name.localeCompare(b.name, 'zh-CN')
      || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  })
}

export function entryFrom(source: Bill | Template, today = localDate()): Omit<BillInput, 'amountFen'> & { amountFen?: number } {
  return {
    type: source.type, date: today, categoryId: source.categoryId, itemId: source.itemId,
    note: source.note, ...('excludeBudget' in source && source.excludeBudget ? { excludeBudget: true } : {}),
    amountFen: source.amountFen,
  }
}

export type EntryLink =
  | { type: 'purchase'; gear: GearInput }
  | { type: 'sale'; gear: GearItem }
  | { type: 'renew'; subscription: Subscription }
  | { type: 'subscribe'; name: string; period: Period }
  | { type: 'schedule'; schedule: MonthlyReminder }

export function usableTemplate(data: Pick<Snapshot, 'categories'>, row: Template) {
  return data.categories.some(category => category.id === row.categoryId && category.type === row.type
    && !category.disabled && !itemOf(category, row.itemId)?.disabled)
}

export function entryTemplates(data: Pick<Snapshot, 'categories' | 'templates'>, usage: TemplateUsage) {
  return orderTemplates(data.templates.filter(row => usableTemplate(data, row)), usage)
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
    .sort(([, a], [, b]) => b.count - a.count || (a.latest < b.latest ? 1 : a.latest > b.latest ? -1 : 0))
    .slice(0, 4).map(([amount]) => amount)
}
