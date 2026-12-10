import { AnimatePresence, m } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { entryHistory } from '../data/entry-history'
import { inputAmount, localDate, money, shiftDate, validDate } from '../data/format'
import { gearKindForCategory } from '../data/gear'
import { compressBillImage } from '../data/image'
import type { Bill, MonthlyReminder, Snapshot, Template } from '../data/model'
import { entryFrom, evaluateAmountExpression, orderQuickCategories, orderTemplates, suggestEntryTemplates } from '../data/quick-entry'
import { DialogPresence, feedbackMotion, pressSpring, useAnimationPreference } from '../ui/animation'
import { Confirm, Select, Sheet, useAction } from '../ui/controls'
import { CategoryBadge, Icon, IconBadge, RecordIcon } from '../ui/icons'
import { Spark } from '../ui/p4'
import { useRepository } from '../ui/RepositoryProvider'
import { GearEditor } from './Gear'

const keys = ['7', '8', '9', 'date', '4', '5', '6', '+', '1', '2', '3', '-', '.', '0', 'Backspace', 'Enter']
const entryWholeDigits = 5
const maxEntryAmountFen = 10 ** (entryWholeDigits + 2) - 1
const entryAmountLimit = '单笔金额最高 ' + money(maxEntryAmountFen)
const categorySections = [
  { type: 'expense', label: '支出' }, { type: 'income', label: '收入' },
] as const

export type BillEditorPreset = Pick<MonthlyReminder, 'type' | 'categoryId' | 'accountId' | 'amountFen' | 'note'> & {
  date: string; scheduleId: string
}

export function BillEditor({ bookId, data, bill, preset, date: initialDate, close, saved, notify }: {
  bookId: string; data: Snapshot; bill?: Bill; preset?: BillEditorPreset; date: string; close: () => void
  saved: (bill: Bill, undoId: string) => void; notify: (text: string, undoId?: string) => void
}) {
  const repository = useRepository()
  const initialAmount = bill?.amountFen ?? preset?.amountFen
  const [categoryId, setCategoryId] = useState(bill?.categoryId ?? preset?.categoryId)
  const [expression, setExpression] = useState(initialAmount !== undefined ? inputAmount(initialAmount) : '')
  const history = useMemo(() => entryHistory(data, bill?.id), [data, bill?.id])
  const [accountId, setAccountId] = useState(bill?.accountId ?? (preset ? preset.accountId : history.recentAccount?.id) ?? data.settings.defaultAccountId)
  const [date, setDate] = useState(bill?.date ?? preset?.date ?? initialDate)
  const [note, setNote] = useState(bill?.note ?? preset?.note ?? '')
  const [noteFocused, setNoteFocused] = useState(false)
  const [imageData, setImageData] = useState(bill?.imageData)
  const [templateId, setTemplateId] = useState<string>()
  const [panel, setPanel] = useState<'date' | 'image-source' | 'image-preview' | 'delete' | 'gear'>()
  const [toast, setToast] = useState<{ text: string }>()
  const amountField = useRef<HTMLInputElement>(null)
  const categoryList = useRef<HTMLDivElement>(null)
  const task = useAction()
  const imageTask = useAction()
  const { reduced } = useAnimationPreference()

  const categories = useMemo(() => orderQuickCategories(data.categories, []), [data.categories])
  const category = categories.find(row => row.id === categoryId)
  const type = category?.type ?? bill?.type ?? preset?.type ?? 'expense'
  const sections = bill?.source === 'subscription' ? categorySections.slice(0, 1) : categorySections
  const availableAccounts = data.accounts.filter(row => !row.disabled || row.id === bill?.accountId)
  const quickTemplates = useMemo(() => {
    if (bill || preset) return []
    return orderTemplates(data.templates.filter((row): row is Template & { amountFen: number } =>
      row.amountFen !== undefined && row.amountFen > 0
      && data.accounts.some(account => account.id === row.accountId && !account.disabled)
      && data.categories.some(category => category.id === row.categoryId && category.type === row.type),
    ), data.bills)
  }, [bill, preset, data.templates, data.accounts, data.categories, data.bills])
  const chosenAccount = availableAccounts.find(row => row.id === accountId)
    ?? availableAccounts.find(row => row.id === data.settings.defaultAccountId) ?? availableAccounts[0]
  const amount = evaluateAmountExpression(expression)
  const exceedsEntryLimit = amount !== null && amount > maxEntryAmountFen && amount !== initialAmount
  const displayAmount = expression || '0.00'
  const needsCalculation = /[+-]/.test(expression)
  const today = localDate()
  const quickDates = ['今天', '昨天', '前天'].map((label, index) => ({ label, date: shiftDate(today, -index) }))
  const dateLabel = quickDates.find(row => row.date === date)?.label ?? date.slice(5).replace('-', '/')
  const changed = bill && (type !== bill.type || category?.id !== bill.categoryId || amount !== bill.amountFen
    || chosenAccount?.id !== bill.accountId || date !== bill.date || note.trim() !== bill.note || imageData !== bill.imageData)
  const gearKind = bill?.type === 'expense' ? gearKindForCategory(data.categories.find(row => row.id === bill.categoryId), bookId) : undefined
  const collected = gearKind && data.gear.some(item => item.billId === bill?.id)
  const selectedId = category?.id
  const suggestions = useMemo(() => {
    if (!noteFocused || !data.settings.suggestionsEnabled || !selectedId) return []
    return suggestEntryTemplates(data.templates, data.bills.filter(row => row.id !== bill?.id), { type, categoryId: selectedId, note })
  }, [noteFocused, data.settings.suggestionsEnabled, data.templates, data.bills, bill?.id, selectedId, type, note])
  const hasSuggestions = suggestions.length > 0

  useEffect(() => {
    if (!selectedId) return
    const frame = requestAnimationFrame(() => {
      categoryList.current?.querySelector('button[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' })
    })
    return () => cancelAnimationFrame(frame)
  }, [selectedId, hasSuggestions])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(undefined), 2200)
    return () => window.clearTimeout(timer)
  }, [toast])

  function focusAmount() {
    setNoteFocused(false)
    requestAnimationFrame(() => amountField.current?.focus({ preventScroll: true }))
  }

  function selectCategory(id: string, button: HTMLButtonElement) {
    if (selectedId === id) {
      button.scrollIntoView({ block: 'nearest' })
    } else {
      task.clearError()
      setTemplateId(undefined)
      setCategoryId(id)
    }
    focusAmount()
  }

  function save() {
    if (task.busy || imageTask.busy || !category) return
    if (needsCalculation && amount !== null && !exceedsEntryLimit) {
      setExpression(inputAmount(amount))
      focusAmount()
      return
    }
    void task.run(async () => {
      if (amount === null) throw new Error(needsCalculation ? '请检查金额算式' : '请输入大于 0 的金额')
      if (exceedsEntryLimit) throw new Error(entryAmountLimit)
      if (!chosenAccount) throw new Error('请选择账户')
      if (!validDate(date)) throw new Error('请选择日期')
      const result = await repository.saveBillWithUndo({
        type, categoryId: category.id, amountFen: amount, accountId: chosenAccount.id, date, note: note.trim(), imageData,
      }, bill, templateId, preset && { id: preset.scheduleId, month: preset.date.slice(0, 7) })
      saved(result.bill, result.undo.id)
    })
  }

  function saveQuickTemplate(template: Template & { amountFen: number }) {
    if (task.busy || imageTask.busy) return
    void task.run(async () => {
      const result = await repository.saveBillWithUndo({ ...entryFrom(template, date), amountFen: template.amountFen }, undefined, template.id)
      saved(result.bill, result.undo.id)
    })
  }

  function press(key: string) {
    if (task.busy) return
    setNoteFocused(false)
    if (key === 'date') {
      setPanel('date')
      return
    }
    if (key === 'Enter') {
      save()
      return
    }
    task.clearError()
    focusAmount()
    setExpression(value => {
      if (key === 'Backspace') return value.slice(0, -1)
      if (key === '+' || key === '-') return value ? value.replace(/[+-]$/, '') + key : ''
      const term = value.split(/[+-]/).at(-1) ?? ''
      if (key === '.') return term.includes('.') ? value : value + (term ? '.' : '0.')
      if (term === '0') return value.slice(0, -1) + key
      const [whole, decimals] = term.split('.')
      if (decimals === undefined ? whole.length >= entryWholeDigits : decimals.length >= 2) return value
      return value + key
    })
  }

  function keyboard(event: KeyboardEvent<HTMLFormElement>) {
    if (!category || panel || event.ctrlKey || event.altKey || event.metaKey || event.nativeEvent.isComposing) return
    const target = event.target
    if (target instanceof HTMLSelectElement || (target instanceof HTMLInputElement && target !== amountField.current)) return
    const key = event.key === '=' ? 'Enter' : event.key
    if (!/^[0-9.+-]$/.test(key) && key !== 'Enter' && key !== 'Backspace') return
    if (key === 'Enter' && target instanceof HTMLButtonElement) return
    event.preventDefault()
    press(key)
  }

  function fill(row: (typeof suggestions)[number]) {
    task.clearError()
    if (row.amountFen !== undefined && row.amountFen <= maxEntryAmountFen && expression === '') setExpression(inputAmount(row.amountFen))
    setNote(row.note)
    setTemplateId(row.templateId)
  }

  function saveTemplate() {
    if (!category || !chosenAccount) return
    const trimmed = note.trim()
    void task.run(async () => {
      if (amount === null) throw new Error('请输入大于 0 的金额')
      if (amount > maxEntryAmountFen) throw new Error(entryAmountLimit)
      const existing = data.templates.some(row => row.type === type && row.categoryId === category.id
        && row.accountId === chosenAccount.id && row.amountFen === amount && row.note === trimmed)
      if (existing) {
        setToast({ text: '这笔账单已存为模板' })
        return
      }
      const base = trimmed || category.name
      const names = new Set(data.templates.map(row => row.name))
      let name = base.slice(0, 32)
      for (let index = 2; names.has(name); index++) {
        const suffix = ' ' + index
        name = base.slice(0, 32 - suffix.length) + suffix
      }
      await repository.saveTemplate({
        name, type, categoryId: category.id, accountId: chosenAccount.id, amountFen: amount,
        note: trimmed, tagIds: bill?.tagIds?.filter(id => data.tags.some(tag => tag.id === id)),
      })
      setToast({ text: '已存为模板' })
    })
  }

  function attachImage(file: File) {
    if (task.busy || imageTask.busy) return
    setPanel(undefined)
    void imageTask.run(async () => setImageData(await compressBillImage(file)))
  }

  return <>
    <Sheet title={bill ? '编辑账单' : '记一笔'} close={close} busy={task.busy || imageTask.busy} fullHeight>
      <form className="editor-form" onSubmit={event => event.preventDefault()} onKeyDown={keyboard}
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
        <header className="editor-header">
          {bill ? <div className="editor-actions">
            <button type="button" className="icon-button danger-text" aria-label="删除账单"
              disabled={task.busy || imageTask.busy} onClick={() => setPanel('delete')}><Icon name="delete" size={21} /></button>
            <button type="button" className="icon-button" aria-label="存为模板" title="存为模板"
              disabled={task.busy || !category || !chosenAccount} onClick={saveTemplate}><Icon name="bookmark-add" size={21} /></button>
          </div> : <h2 className="editor-title">记一笔<Spark className="editor-title-spark" /></h2>}
          <m.button type="button" className="editor-burst editor-close" aria-label="关闭"
            whileTap={reduced ? undefined : { scale: .9 }} transition={pressSpring}
            disabled={task.busy || imageTask.busy} onClick={close}>
            <Icon name="close" size={25} /><Spark className="editor-close-spark" />
          </m.button>
        </header>
        <div className="editor-category-scroll" ref={categoryList}>
          {sections.map(section => <section className="editor-category-section" key={section.type}>
            {section.type === 'income' && <h3 className="editor-section-title editor-income-title"><span>收入</span></h3>}
            <div className="editor-category-grid" data-type={section.type} role="group" aria-label={section.label + '分类'}>
              {categories.filter(row => row.type === section.type).map(row => {
                const active = row.id === selectedId
                return <m.button type="button" key={row.id} aria-pressed={active}
                  whileTap={reduced ? undefined : { scale: .94 }} transition={pressSpring}
                  onClick={event => selectCategory(row.id, event.currentTarget)}>
                  <CategoryBadge category={row} className="editor-category-icon" size={27} active={active} />
                  {active && <m.span className="category-spark" initial={reduced ? false : { scale: .55 }}
                    animate={{ scale: 1 }} transition={pressSpring}><Spark /></m.span>}
                  <span className="editor-category-label">{row.name}</span>
                </m.button>
              })}
            </div>
          </section>)}
          {quickTemplates.length > 0 && <section aria-labelledby="editor-template-title">
            <h3 className="editor-section-title" id="editor-template-title"><span>模板</span></h3>
            <div className="editor-template-list">
              {quickTemplates.map(row => <m.button type="button" key={row.id} title={row.name} data-type={row.type}
                whileTap={reduced ? undefined : { scale: .98 }} transition={pressSpring}
                disabled={task.busy || imageTask.busy} onClick={() => saveQuickTemplate(row)}>
                {row.icon ? <IconBadge appearance={row} className="editor-template-icon" size={25} />
                  : <CategoryBadge category={categories.find(item => item.id === row.categoryId)} className="editor-template-icon" size={25} />}
                <strong>{row.name}</strong>
                <span className="editor-template-amount">
                  {row.type === 'income' ? '+' : '−'}{money(row.amountFen)}
                </span>
              </m.button>)}
            </div>
            {!category && task.error && <p className="form-error" role="alert">{task.error}</p>}
          </section>}
        </div>
        <AnimatePresence initial={false}>{category && <m.section className="editor-amount-panel" key="amount-panel"
          initial={reduced ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }} exit={reduced ? { opacity: 0 } : { opacity: 0, y: 14 }}
          transition={{ duration: reduced ? 0 : .18 }}>
          <div className="editor-amount-row">
            <div className="editor-context">
              <Select aria-label="支付账户" value={chosenAccount?.id ?? ''} onChange={event => setAccountId(event.currentTarget.value)}>
                {!chosenAccount && <option value="">选择账户</option>}
                {availableAccounts.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
              </Select>
              {gearKind && !changed && (collected ? <small>已收入装备库</small>
                : <button type="button" className="gear-bill-action" disabled={task.busy || imageTask.busy}
                  onClick={() => setPanel('gear')}>收入装备库</button>)}
              {changed && <small className="editor-dirty" role="status" aria-label="有未保存的修改">未保存</small>}
            </div>
            <div className="editor-amount" data-type={type}>
              <span aria-hidden="true">{type === 'income' ? '+¥' : '¥'}</span>
              <div className="editor-amount-field">
                <div className="editor-amount-display" aria-hidden="true">
                  <span>{displayAmount}</span>
                </div>
                <input ref={amountField} aria-label="金额" inputMode="none" readOnly autoFocus={!!bill || !!preset}
                  value={expression} placeholder="0.00" />
              </div>
            </div>
          </div>
          <div className="editor-note-strip">
            <input className="editor-note" aria-label="备注" placeholder="备注" value={note} maxLength={200} autoComplete="off"
              onFocus={() => setNoteFocused(true)} onBlur={() => setNoteFocused(false)}
              onChange={event => setNote(event.currentTarget.value)} />
            <button type="button" className="editor-image-button" disabled={imageTask.busy}
              aria-label={imageData ? '查看图片备注' : '添加图片备注'}
              onClick={() => setPanel(imageData ? 'image-preview' : 'image-source')}>
              {imageData ? <img src={imageData} alt="" /> : <RecordIcon name="camera" size={22} />}
            </button>
          </div>
          {hasSuggestions && <m.div className="editor-suggestions" role="group" aria-label="备注推荐"
            initial={reduced ? false : { opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduced ? 0 : .15 }}>
            {suggestions.map(row => <button type="button" key={row.id} title={row.label} tabIndex={-1}
              onPointerDown={event => event.preventDefault()} onMouseDown={event => event.preventDefault()}
              onClick={() => fill(row)}>
              <span>{row.label}</span>{!expression && row.amountFen !== undefined && row.amountFen <= maxEntryAmountFen &&
                <strong>{money(row.amountFen)}</strong>}
            </button>)}
          </m.div>}
          {(task.error || imageTask.error) && <p className="form-error" role="alert">{task.error || imageTask.error}</p>}
          <div className="editor-keypad" role="group" aria-label="金额键盘">
            {keys.map(key => <button type="button" key={key} onClick={() => press(key)}
              className={key === 'Enter' ? 'editor-key editor-complete' : key === '+' || key === '-' ? 'editor-key editor-burst editor-operator'
                : key === 'date' || key === 'Backspace' ? 'editor-key editor-function' : 'editor-key'}
              disabled={task.busy || (key === 'Enter' && (imageTask.busy || !expression))}
              aria-label={key === 'date' ? '账单日期，' + dateLabel : key === 'Backspace' ? '退格' : key === '.' ? '小数点' : undefined}>
              {key === 'date' ? <><Icon name="calendar" size={16} />{dateLabel}</>
                : key === 'Backspace' ? <Icon name="backspace" size={21} />
                : key === 'Enter' ? <><span>{needsCalculation ? '=' : '完成'}</span><Spark className="editor-complete-spark" /></>
                : <span className={/^\d$/.test(key) ? 'editor-digit' : undefined}>{key === '-' ? '−' : key}</span>}
            </button>)}
          </div>
        </m.section>}</AnimatePresence>
        {!category && imageTask.error && <p className="form-error" role="alert">{imageTask.error}</p>}
        <AnimatePresence>{toast && <m.div className="toast editor-toast" {...(!reduced && feedbackMotion)}>
          <Icon name="check-circle" size={18} active /><span role="status">{toast.text}</span>
        </m.div>}</AnimatePresence>
      </form>
    </Sheet>
    <DialogPresence>{bill && gearKind && panel === 'gear' && <GearEditor key="bill-gear"
      data={data} bill={bill} kind={gearKind} today={today} close={() => setPanel(undefined)}
      notify={text => setToast({ text })} />}</DialogPresence>
    <DialogPresence>{panel === 'date' && <Sheet key="editor-date" title="账单日期" compact close={() => setPanel(undefined)}>
      <div className="sheet-scroll editor-date">
        <div className="editor-date-shortcuts" role="group" aria-label="快捷日期">
          {quickDates.map(option => <button type="button" className={option.date === date ? 'primary-button' : 'secondary-button'}
            key={option.date} aria-pressed={option.date === date} onClick={() => { setDate(option.date); setPanel(undefined) }}>{option.label}</button>)}
        </div>
        <label className="field"><input aria-label="选择日期" type="date" min="0001-01-01" max="9999-12-31" value={date}
          onChange={event => { if (validDate(event.currentTarget.value)) setDate(event.currentTarget.value) }} /></label>
      </div>
      <footer className="sheet-footer"><button type="button" className="primary-button" onClick={() => setPanel(undefined)}>确定</button></footer>
    </Sheet>}</DialogPresence>
    <DialogPresence>{panel === 'image-source' && <Sheet key="image-source" title="图片备注" compact close={() => setPanel(undefined)}>
      <div className="sheet-scroll editor-photo-choices">
        <label className="secondary-button upload-field"><Icon name="upload" size={18} />选择图片
          <input type="file" accept="image/*" aria-label="选择图片" onChange={event => {
            const file = event.currentTarget.files?.[0]
            if (file) attachImage(file)
          }} />
        </label>
        <label className="secondary-button upload-field"><RecordIcon name="camera" size={18} />拍照
          <input type="file" accept="image/*" capture="environment" aria-label="拍照" onChange={event => {
            const file = event.currentTarget.files?.[0]
            if (file) attachImage(file)
          }} />
        </label>
      </div>
    </Sheet>}</DialogPresence>
    <DialogPresence>{panel === 'image-preview' && imageData && <Sheet key="image-preview" title="图片备注" close={() => setPanel(undefined)}>
      <div className="sheet-scroll bill-image-preview"><img src={imageData} alt="账单备注图片" /></div>
      <footer className="sheet-footer">
        <button className="secondary-button danger-text" type="button" onClick={() => { setImageData(undefined); setPanel(undefined) }}>
          <Icon name="delete" size={18} />删除图片
        </button>
      </footer>
    </Sheet>}</DialogPresence>
    <DialogPresence>{bill && panel === 'delete' && <Confirm key="bill-delete" title="删除这笔账单？"
      description={<>
        <strong>{[bill.date, bill.note || data.categories.find(row => row.id === bill.categoryId)?.name, money(bill.amountFen)].filter(Boolean).join(' · ')}</strong>
        {data.renewals.some(row => row.id === bill.id) && <span className="editor-renewal-note">续费记录会保留。</span>}
      </>}
      actionLabel="删除账单" close={() => setPanel(undefined)}
      action={async () => {
        const change = await repository.deleteBills([bill.id])
        close()
        notify('账单已删除', change?.id)
      }} />}</DialogPresence>
  </>
}
