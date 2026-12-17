import { useState } from 'react'
import { inputAmount } from '../data/format'
import { itemOf, billTypeLabels, type Bill, type Snapshot } from '../data/model'
import { appendAmountKey, evaluateAmountExpression } from '../data/quick-entry'
import { AmountDigits, AmountKeys, type AmountAction } from './AmountKeys'
import { BillDateSheet, billDateLabel } from './BillDateSheet'
import { DialogPresence, quickEditMotion } from './animation'
import { Sheet, useAction, useEventCallback } from './controls'
import { CategoryBadge, Icon } from './icons'

export function QuickBillEdit({ bill, data, close, save }: {
  bill: Bill; data: Snapshot; close: () => void
  save: (changes: Pick<Bill, 'amountFen' | 'date'>) => Promise<void>
}) {
  const task = useAction()
  const category = data.categories.find(row => row.id === bill.categoryId)
  const title = bill.note || itemOf(category, bill.itemId)?.name || category?.name || billTypeLabels[bill.type]
  const gear = data.gear.find(row => row.soldBillId === bill.id || row.purchaseBillIds?.includes(bill.id))
  const link = bill.source === 'subscription' ? '契约扣款' : gear ? gear.soldBillId === bill.id ? '装备出售' : '装备买入' : ''
  const [expression, setExpression] = useState(() => inputAmount(bill.amountFen))
  const [feedback, setFeedback] = useState<AmountAction>()
  const [fresh, setFresh] = useState(true)
  const [date, setDate] = useState(bill.date)
  const [dateOpen, setDateOpen] = useState(false)
  const amount = evaluateAmountExpression(expression)
  const needsCalculation = /[+-]/.test(expression)
  const dateLabel = billDateLabel(date)

  const press = useEventCallback((key: string) => {
    if (key === 'Enter') {
      if (needsCalculation && amount !== null) {
        setFeedback({ action: 'result' })
        setExpression(inputAmount(amount).replace(/\.00$/, ''))
        return
      }
      if (amount !== null) void task.run(() => save({ amountFen: amount, date }))
      return
    }
    task.clearError()
    setFresh(false)
    const next = key === 'clear' ? '' : appendAmountKey(fresh && /^[\d.]$/.test(key) ? '' : expression, key, 8)
    if (next === expression) return
    setFeedback(key === 'clear' ? undefined : key === 'Backspace' ? { action: 'erase', removed: expression.slice(-1) } : { action: 'type' })
    setExpression(next)
  })

  return <>
    <Sheet title="快速改金额" close={close} busy={task.busy} compact variants={quickEditMotion}>
      <div className="sheet-scroll quick-bill-edit">
        <div className="quick-bill-identity">
          <CategoryBadge category={category} type={bill.type} size={32} />
          <strong>{title}</strong>
          {link && <small>{link}</small>}
        </div>
        <div className="quick-bill-heading">
          <button type="button" className="secondary-button quick-bill-date" aria-label={'账单日期，' + dateLabel}
            disabled={task.busy} onClick={() => setDateOpen(true)}><Icon name="calendar" size={16} />{dateLabel}</button>
          <output className="quick-bill-amount" aria-label="金额">{bill.type === 'income' ? '+¥ ' : '¥ '}<AmountDigits value={expression || '0.00'} feedback={feedback} /></output>
        </div>
        <AmountKeys press={press} busy={task.busy} calculate={needsCalculation} canComplete={amount !== null} />
        {task.error && <p className="form-error" role="alert">{task.error}</p>}
      </div>
    </Sheet>
    <DialogPresence>{dateOpen && <BillDateSheet key="quick-bill-date" date={date} selectDate={setDate} close={() => setDateOpen(false)} />}</DialogPresence>
  </>
}
