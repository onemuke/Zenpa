import { useState } from 'react'
import { inputAmount } from '../data/format'
import type { Bill, Category } from '../data/model'
import { appendAmountKey, evaluateAmountExpression } from '../data/quick-entry'
import { triggerFeedback } from '../native/feedback'
import { AmountKeys } from './AmountKeys'
import { BillDateSheet, billDateLabel } from './BillDateSheet'
import { DialogPresence } from './animation'
import { Sheet, useAction, useEventCallback } from './controls'
import { CategoryBadge, Icon } from './icons'

export function QuickBillEdit({ bill, field, categories, close, save }: {
  bill: Bill; field: 'category' | 'amount'; categories: Category[]; close: () => void
  save: (changes: Partial<Pick<Bill, 'categoryId' | 'amountFen' | 'date'>>) => Promise<void>
}) {
  const task = useAction()
  const [expression, setExpression] = useState(() => inputAmount(bill.amountFen))
  const [fresh, setFresh] = useState(true)
  const [date, setDate] = useState(bill.date)
  const [dateOpen, setDateOpen] = useState(false)
  const amount = evaluateAmountExpression(expression)
  const dateLabel = billDateLabel(date)

  const press = useEventCallback((key: string) => {
    if (key === 'Enter') {
      if (amount !== null) void task.run(() => save({ amountFen: amount, date }))
      return
    }
    triggerFeedback('key')
    setFresh(false)
    setExpression(value => key === 'clear' ? '' : appendAmountKey(fresh && /^[\d.]$/.test(key) ? '' : value, key, 8))
  })

  return <>
    <Sheet title={field === 'category' ? '快速换分类' : '快速改金额'} close={close} busy={task.busy} compact>
      <div className="sheet-scroll quick-bill-edit">
        {field === 'category' ? <div className="editor-category-grid">
          {categories.filter(row => row.type === bill.type).map(row => <button type="button" key={row.id}
            aria-pressed={row.id === bill.categoryId} disabled={task.busy}
            onClick={() => row.id === bill.categoryId ? close() : void task.run(() => save({ categoryId: row.id }))}>
            <CategoryBadge category={row} size={27} active={row.id === bill.categoryId} />
            <span className="editor-category-label">{row.name}</span>
          </button>)}
        </div> : <>
          <div className="quick-bill-heading">
            <button type="button" className="secondary-button quick-bill-date" aria-label={'账单日期，' + dateLabel}
              disabled={task.busy} onClick={() => setDateOpen(true)}><Icon name="calendar" size={16} />{dateLabel}</button>
            <output className="quick-bill-amount" aria-label="金额">¥ {expression || '0.00'}</output>
          </div>
          <AmountKeys press={press} busy={task.busy} canComplete={amount !== null} />
        </>}
        {task.error && <p className="form-error" role="alert">{task.error}</p>}
      </div>
    </Sheet>
    <DialogPresence>{dateOpen && <BillDateSheet key="quick-bill-date" date={date} selectDate={setDate} close={() => setDateOpen(false)} />}</DialogPresence>
  </>
}
