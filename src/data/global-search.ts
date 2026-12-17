import { parseAmount, shiftMonth } from './format'
import type { Account, Bill, Book, Category, Tag } from './model'

export interface SearchBill {
  bill: Bill
  book: Book
  category?: Category
  account?: Account
  tags: Tag[]
}

export function searchKey(value: string) {
  return value.normalize('NFKC').trim().toLocaleLowerCase('zh-CN')
}

export function searchBills<Row extends { bill: Bill }>(index: { row: Row; fields: string[] }[], query: string,
  filters: { type: 'all' | Bill['type']; period: string; start: string; end: string; today: string }) {
  const { type, period, start, end, today } = filters
  const month = today.slice(0, 7)
  const prefix = period === 'month' ? month : period === 'previous' ? shiftMonth(month, -1)
    : period === 'year' ? today.slice(0, 4) : ''
  const terms = searchKey(query).replace(/−/g, '-').replace(/([+¥-])\s+(?=[¥\d])/g, '$1')
    .replace(/(\d)\s+元/g, '$1元').split(/\s+/).filter(Boolean).map(text => {
      const numeric = text.replace(/^([+-]?)¥/, '$1').replace(/元$/, '').replaceAll(',', '')
      const sign = numeric.startsWith('-') ? 'expense' : numeric.startsWith('+') ? 'income' : undefined
      return { text, sign, amount: parseAmount(numeric.replace(/^[+-]/, '')), currency: /[¥元]/.test(text) }
    })
  return index.filter(({ row: { bill }, fields }) => {
    if (type !== 'all' && bill.type !== type) return false
    if (period === 'custom' ? bill.date < start || bill.date > end : !bill.date.startsWith(prefix)) return false
    return terms.every(({ text, sign, amount, currency }) => {
      if (amount !== null && (sign || currency)) return (!sign || bill.type === sign) && bill.amountFen === amount
      return bill.amountFen === amount || fields.some(field => field.includes(text))
    })
  }).map(({ row }) => row)
}
