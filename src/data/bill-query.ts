import { parseAmount, validDate } from './format'
import type { Bill, BillType } from './model'

function newestFirst(a: Bill, b: Bill) {
  return (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)
    || (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0)
}

// 同一时间的流水沿用 IndexedDB 日期索引的主键顺序。
function monthOrder(a: Bill, b: Bill) {
  return newestFirst(a, b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
}

function sameBill(a: Bill, b: Bill) {
  return a === b || (a.id === b.id && a.amountFen === b.amountFen && a.type === b.type
    && a.categoryId === b.categoryId && a.itemId === b.itemId && a.date === b.date && a.note === b.note
    && a.createdAt === b.createdAt && a.source === b.source && a.subscriptionId === b.subscriptionId
    && a.templateId === b.templateId && a.imageId === b.imageId && a.excludeBudget === b.excludeBudget)
}

function insertBill(rows: Bill[], bill: Bill) {
  const at = rows.findIndex(row => monthOrder(bill, row) < 0)
  rows.splice(at < 0 ? rows.length : at, 0, bill)
}

// 即时入账与实时查询可能先后到达。保留未变流水的引用和顺序，只有批量变更才重新排序。
export function reconcileMonth(previous: Bill[], incoming: Bill[]) {
  if (!previous.length) return incoming.length ? [...incoming].sort(monthOrder) : previous
  const pending = new Map(incoming.map(row => [row.id, row]))
  const rows = previous.filter(row => {
    const next = pending.get(row.id)
    if (!next || !sameBill(row, next)) return false
    pending.delete(row.id)
    return true
  })
  if (!pending.size) return rows.length === previous.length ? previous : rows
  if (pending.size > 1) return rows.concat([...pending.values()]).sort(monthOrder)
  for (const bill of pending.values()) insertBill(rows, bill)
  return rows
}

export function updateMonth(previous: Bill[], month: string, bill: Bill) {
  const index = previous.findIndex(row => row.id === bill.id)
  const belongs = bill.date.startsWith(month)
  if (index < 0 ? !belongs : sameBill(previous[index], bill)) return previous
  const rows = previous.slice()
  if (index >= 0) rows.splice(index, 1)
  if (belongs) insertBill(rows, bill)
  return rows
}

export const emptyFilters = {
  type: 'all' as BillType | 'all', categoryId: '',
  start: '', end: '', minimum: '', maximum: '', note: '',
}
export type BillFilters = typeof emptyFilters

export function queryBills(bills: Bill[], month: string, filters: BillFilters) {
  const { type, categoryId, start, end } = filters
  const minimum = filters.minimum.trim() ? parseAmount(filters.minimum) : undefined
  const maximum = filters.maximum.trim() ? parseAmount(filters.maximum) : undefined
  const note = filters.note.trim().toLocaleLowerCase()
  const range = start || end
  const error = (start && !validDate(start)) || (end && !validDate(end)) || (start && end && start > end)
    ? '请检查日期范围' : minimum === null || maximum === null || (minimum !== undefined && maximum !== undefined && minimum > maximum)
      ? '请检查金额区间' : ''
  if (error) return { results: [], error }
  const results = bills.filter(bill =>
    (range ? (!start || bill.date >= start) && (!end || bill.date <= end) : bill.date.startsWith(month))
    && (type === 'all' || bill.type === type)
    && (!categoryId || bill.categoryId === categoryId)
    && (minimum == null || bill.amountFen >= minimum)
    && (maximum == null || bill.amountFen <= maximum)
    && (!note || bill.note.toLocaleLowerCase().includes(note)),
  ).sort(newestFirst)
  return { results, error }
}
