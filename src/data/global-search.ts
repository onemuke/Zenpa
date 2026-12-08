import { parseAmount } from './format'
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

export function indexSearchBills(rows: SearchBill[]) {
  return rows.map(row => ({
    row, fields: [row.bill.note, row.book.name, row.category?.name ?? '', row.account?.name ?? '',
      ...row.tags.map(tag => tag.name)].map(searchKey),
  }))
}

export function searchBills<Row extends { bill: Bill }>(index: { row: Row; fields: string[] }[], query: string) {
  const terms = searchKey(query).split(/\s+/).filter(Boolean).map(text => ({
    text, amount: parseAmount(text.replace(/^[¥￥]/, '').replace(/[,]/g, '').replace(/元$/, ''), 2, true),
  }))
  if (!terms.length) return []
  return index.filter(({ row: { bill }, fields }) => {
    return terms.every(({ text, amount }) =>
      fields.some(field => field.includes(text)) ||
      (amount !== null && (amount < 0 ? bill.type === 'expense' && bill.amountFen === -amount : bill.amountFen === amount)),
    )
  }).map(({ row }) => row)
}
