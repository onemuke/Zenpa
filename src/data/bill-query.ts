import { parseAmount, validDate } from './format'
import type { Bill, BillType } from './model'

export const emptyFilters = {
  type: 'all' as BillType | 'all', categoryId: '', accountId: '', tagId: '',
  start: '', end: '', minimum: '', maximum: '', note: '',
}
export type BillFilters = typeof emptyFilters

export function queryBills(bills: Bill[], month: string, filters: BillFilters) {
  const { type, categoryId, accountId, tagId, start, end } = filters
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
    && (!accountId || bill.accountId === accountId)
    && (!tagId || bill.tagIds?.includes(tagId))
    && (minimum == null || bill.amountFen >= minimum)
    && (maximum == null || bill.amountFen <= maximum)
    && (!note || bill.note.toLocaleLowerCase().includes(note)),
  ).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
  return { results, error }
}
