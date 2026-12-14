import type { Bill, GearItem, Subscription } from './model'

export interface BillUndoInfo {
  id: string
  kind: 'save' | 'delete' | 'category' | 'note'
  count: number
}

export interface BillUndoRecord extends BillUndoInfo {
  bookId: string
  before: Bill[]
  after: Bill[]
  link?: { type: 'purchase' | 'sale'; item: GearItem }
    | { type: 'renew' | 'subscribe'; item: Subscription; dueDate: string }
    | { type: 'schedule'; id: string; month: string; previous?: string }
}

export function billFingerprint(bill?: Bill) {
  return bill && JSON.stringify([
    bill.id, bill.amountFen, bill.type, bill.categoryId, bill.itemId, bill.accountId, bill.date, bill.note,
    bill.source, bill.createdAt, bill.subscriptionId, bill.templateId, bill.tagIds ?? [], bill.imageData || undefined,
    bill.excludeBudget || undefined,
  ])
}
