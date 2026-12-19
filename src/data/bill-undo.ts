import type { Bill, GearItem, Subscription } from './model'

export interface BillUndoInfo {
  id: string
  kind: 'save' | 'delete' | 'category' | 'note'
  count: number
}

export interface BillUndoRecord extends BillUndoInfo {
  key: 'latest'
  before: Bill[]
  after: Bill[]
  link?: { type: 'purchase' | 'sale'; item: GearItem }
    | { type: 'gearSync'; items: Array<{ before: GearItem; after: GearItem }> }
    | { type: 'renew' | 'subscribe'; item: Subscription; dueDate: string; previousStatus?: Subscription['status'] }
    | { type: 'schedule'; id: string; month: string; previous?: string }
}

export function billFingerprint(bill?: Bill) {
  return bill && JSON.stringify([
    bill.id, bill.amountFen, bill.type, bill.categoryId, bill.itemId, bill.date, bill.note,
    bill.source, bill.createdAt, bill.subscriptionId, bill.templateId, bill.imageId || undefined,
    bill.excludeBudget || undefined,
  ])
}
