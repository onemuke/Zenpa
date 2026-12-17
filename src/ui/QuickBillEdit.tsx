import { useMemo, useRef, useState } from 'react'
import type { ChangeEvent, KeyboardEvent } from 'react'
import { budgetsForMonth } from '../data/budgets'
import { inputAmount } from '../data/format'
import type { Bill, Snapshot } from '../data/model'
import { appendAmountKey, entryNoteHistory, evaluateAmountExpression, suggestEntryNotes } from '../data/quick-entry'
import { triggerFeedback } from '../native/feedback'
import type { AmountAction } from './AmountKeys'
import { BillAmountPanel, ExcludeBudgetTab } from './BillAmountPanel'
import { BillDateSheet } from './BillDateSheet'
import { BillImagePreview } from './BillImagePreview'
import { useImagePicker } from './StoredImage'
import { DialogPresence, quickEditMotion } from './animation'
import { Sheet, useAction, useEventCallback } from './controls'

export function QuickBillEdit({ bill, data, close, save }: {
  bill: Bill; data: Snapshot; close: () => void
  save: (changes: Pick<Bill, 'amountFen' | 'date' | 'note' | 'imageId' | 'excludeBudget'>) => Promise<void>
}) {
  const task = useAction()
  const imageTask = useAction()
  const pickBlob = useImagePicker()
  const category = data.categories.find(row => row.id === bill.categoryId)
  const [expression, setExpression] = useState(() => inputAmount(bill.amountFen))
  const [feedback, setFeedback] = useState<AmountAction>()
  const [fresh, setFresh] = useState(true)
  const [date, setDate] = useState(bill.date)
  const [note, setNote] = useState(bill.note)
  const [excludeBudget, setExcludeBudget] = useState(!!bill.excludeBudget)
  const [noteFocused, setNoteFocused] = useState(false)
  const [imageId, setImageId] = useState(bill.imageId)
  const [panel, setPanel] = useState<'date' | 'image-preview'>()
  const amountField = useRef<HTMLInputElement>(null)
  const amount = evaluateAmountExpression(expression)
  const needsCalculation = /[+-]/.test(expression)
  const month = date.slice(0, 7)
  const monthBudgets = useMemo(() => budgetsForMonth(data.budgets, month), [data.budgets, month])
  const showExcludeBudget = bill.type === 'expense' && (excludeBudget || monthBudgets.length > 0)
  const noteHistory = useMemo(() => {
    if (!noteFocused || !data.settings.suggestionsEnabled) return []
    return entryNoteHistory(data.templates, data.bills, { type: bill.type, categoryId: bill.categoryId, itemId: bill.itemId, excludeId: bill.id })
  }, [noteFocused, data.settings.suggestionsEnabled, data.templates, data.bills, bill.type, bill.categoryId, bill.itemId, bill.id])
  const suggestions = useMemo(() => suggestEntryNotes(noteHistory, note), [noteHistory, note])

  function focusAmount() {
    setNoteFocused(false)
    requestAnimationFrame(() => amountField.current?.focus({ preventScroll: true }))
  }

  function attachImage(file: File) {
    if (task.busy || imageTask.busy) return
    setPanel(undefined)
    void imageTask.run(async () => setImageId(await pickBlob(file)))
  }

  function pickImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (file) attachImage(file)
  }

  const press = useEventCallback((key: string) => {
    if (task.busy) return
    setNoteFocused(false)
    if (key === 'date') {
      setPanel('date')
      return
    }
    if (key === 'Enter') {
      if (imageTask.busy) return
      if (needsCalculation && amount !== null) {
        setFeedback({ action: 'result' })
        setExpression(inputAmount(amount))
        focusAmount()
        return
      }
      if (amount !== null) void task.run(() => save({
        amountFen: amount, date, note: note.trim(), imageId,
        excludeBudget: bill.type === 'expense' ? excludeBudget : false,
      }))
      return
    }
    task.clearError()
    focusAmount()
    const next = key === 'clear' ? '' : appendAmountKey(fresh && /^[\d.]$/.test(key) ? '' : expression, key, 8)
    setFresh(false)
    if (next === expression) return
    setFeedback(key === 'clear' ? undefined : key === 'Backspace' ? { action: 'erase', removed: expression.slice(-1) } : { action: 'type' })
    setExpression(next)
  })

  function keyboard(event: KeyboardEvent<HTMLFormElement>) {
    if (panel || event.ctrlKey || event.altKey || event.metaKey || event.nativeEvent.isComposing) return
    const target = event.target
    if (target instanceof HTMLSelectElement || (target instanceof HTMLInputElement && target !== amountField.current)) return
    const key = event.key === '=' ? 'Enter' : event.key
    if (!/^[0-9.+-]$/.test(key) && key !== 'Enter' && key !== 'Backspace') return
    if (key === 'Enter' && target instanceof HTMLButtonElement) return
    event.preventDefault()
    triggerFeedback('key')
    press(key)
  }

  return <>
    <Sheet title="快速改金额" close={close} busy={task.busy || imageTask.busy} compact headless variants={quickEditMotion}>
      <form className="editor-amount-panel"
        onSubmit={event => event.preventDefault()} onKeyDown={keyboard}
        onPaste={event => {
          const file = Array.from(event.clipboardData.files).find(file => file.type.startsWith('image/'))
            ?? Array.from(event.clipboardData.items).find(item => item.kind === 'file' && item.type.startsWith('image/'))?.getAsFile()
          if (file) {
            event.preventDefault()
            attachImage(file)
          }
        }}
        onDragOver={event => {
          if (event.dataTransfer.types.includes('Files')) event.preventDefault()
        }}
        onDrop={event => {
          const files = Array.from(event.dataTransfer.files)
          if (!files.length) return
          event.preventDefault()
          attachImage(files.find(file => file.type.startsWith('image/')) ?? files[0])
        }}>
        <BillAmountPanel
          type={bill.type}
          category={category}
          expression={expression}
          amountAction={feedback}
          amountField={amountField}
          autoFocusAmount
          onFocusAmount={focusAmount}
          tabs={!noteFocused && showExcludeBudget && <div className="editor-tabs" role="group" aria-label="记账附加项">
            <ExcludeBudgetTab active={excludeBudget} toggle={() => setExcludeBudget(value => !value)} />
          </div>}
          note={note}
          onNoteChange={setNote}
          onNoteFocusChange={setNoteFocused}
          onNoteDone={focusAmount}
          suggestions={suggestions}
          imageId={imageId}
          imageBusy={imageTask.busy}
          onPickImage={pickImage}
          onPreviewImage={() => setPanel('image-preview')}
          error={task.error || imageTask.error}
          date={date}
          busy={task.busy}
          needsCalculation={needsCalculation}
          canComplete={!imageTask.busy && amount !== null}
          onPressKey={press}
        />
      </form>
    </Sheet>
    <DialogPresence>{panel === 'date' && <BillDateSheet key="quick-bill-date" date={date} selectDate={setDate} close={() => setPanel(undefined)} />}</DialogPresence>
    <DialogPresence>{panel === 'image-preview' && imageId && <BillImagePreview imageId={imageId}
      close={() => setPanel(undefined)} remove={() => { setImageId(undefined); setPanel(undefined) }} />}</DialogPresence>
  </>
}
