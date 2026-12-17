import { useDisplayMoney } from '../native/preferences'
import { animate, AnimatePresence, m, usePresenceData } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, KeyboardEvent } from 'react'
import type { BillUndoInfo } from '../data/bill-undo'
import { budgetsForMonth, budgetUsage, monthlySpending } from '../data/budgets'
import { inputAmount, localDate, money, toCnyFen, validDate } from '../data/format'
import { dueReminderDate, pendingMonth } from '../data/reminders'
import { gearKindForCategory } from '../data/gear'
import { BillImagePreview } from '../ui/BillImagePreview'
import { StoredImage, useImagePicker } from '../ui/StoredImage'
import { MAIN_BOOK_ID, periodLabels, type Bill, type Category, type MonthlyReminder, type Snapshot, type Template } from '../data/model'
import { appendAmountKey, commonAmounts, entryFrom, entryNoteHistory, entryTemplates, evaluateAmountExpression, entryAmountLimit, entryWholeDigits, maxEntryAmountFen, templateLimit, suggestEntryNotes, type EntryLink } from '../data/quick-entry'
import { triggerFeedback } from '../native/feedback'
import { AmountDigits, AmountKeys, type AmountAction } from '../ui/AmountKeys'
import { BillDateSheet, billDateLabel } from '../ui/BillDateSheet'
import { DialogPresence, entryMotion, feedbackMotion, pressSpring, useAnimationPreference } from '../ui/animation'
import { Confirm, Sheet, useAction, useEventCallback } from '../ui/controls'
import { CategoryBadge, Icon, RecordIcon } from '../ui/icons'
import { Spark } from '../ui/p4'
import { useRepository } from '../ui/RepositoryProvider'
import { ContractChoices, EntryTemplates, EntryTemplateSheet, SaleChoices } from './EntryChoices'
import { Categories } from './Categories'
import { GearEditor } from './GearEditor'

const categorySections = [
  { type: 'expense', label: '支出' }, { type: 'income', label: '收入' },
] as const

export type BillEditorPreset = Pick<MonthlyReminder, 'type' | 'categoryId' | 'accountId' | 'amountFen' | 'note'> & {
  date: string; itemId?: string; scheduleId?: string; templateId?: string
}

const panelDuration = .18

export function BillEditor({ bookId, data, bill, preset, date: initialDate, close, saved, notify }: {
  bookId: string; data: Snapshot; bill?: Bill; preset?: BillEditorPreset; date: string; close: () => void
  saved: (bill: Bill, undo: BillUndoInfo, burst: boolean) => void; notify: (text: string, undoId?: string) => void
}) {
  const repository = useRepository()
  const settlement = usePresenceData()
  const { money: displayMoney } = useDisplayMoney()
  const initialAmount = bill?.amountFen ?? preset?.amountFen
  const [amountAction, setAmountAction] = useState<AmountAction>()
  const [itemId, setItemId] = useState(bill?.itemId ?? preset?.itemId)
  const [categoryId, setCategoryId] = useState(bill?.categoryId ?? preset?.categoryId ?? '')
  const [expression, setExpression] = useState(initialAmount !== undefined ? inputAmount(initialAmount) : '')
  const [accountId, setAccountId] = useState(bill?.accountId ?? preset?.accountId ?? data.settings.defaultAccountId)
  const [date, setDate] = useState(bill?.date ?? preset?.date ?? initialDate)
  const [note, setNote] = useState(bill?.note ?? preset?.note ?? '')
  const [excludeBudget, setExcludeBudget] = useState(!!bill?.excludeBudget)
  const [noteFocused, setNoteFocused] = useState(false)
  const [imageId, setImageId] = useState(bill?.imageId)
  const [templateId, setTemplateId] = useState(preset?.templateId)
  const [panel, setPanel] = useState<'date' | 'image-preview' | 'delete' | 'discard' | 'gear' | 'templates' | 'expense' | 'income' | 'sale' | 'contract'>()
  const [link, setLink] = useState<EntryLink | undefined>(() => {
    const schedule = data.settings.reminder.schedules?.find(row => row.id === preset?.scheduleId)
    return schedule && { type: 'schedule', schedule }
  })
  const [replaceAmount, setReplaceAmount] = useState(!!preset?.amountFen)
  const [toast, setToast] = useState<{ text: string }>()
  const amountField = useRef<HTMLInputElement>(null)
  const noteField = useRef<HTMLInputElement>(null)
  const returnScroll = useRef<{ stop: () => void }>(undefined)
  useEffect(() => () => returnScroll.current?.stop(), [])
  const categoryList = useRef<HTMLDivElement>(null)
  const task = useAction()
  const imageTask = useAction()
  const { reduced } = useAnimationPreference()

  const prefix = bookId === MAIN_BOOK_ID ? '' : bookId + '-'
  const isService = (row: Category) => row.id === prefix + 'services'
  const isSale = (row: Category) => row.id === prefix + 'resale'
  const categories = useMemo(() => data.categories.filter(row => !row.disabled || row.id === bill?.categoryId), [data.categories, bill])
  const category = categories.find(row => row.id === categoryId)
  const type = category?.type ?? bill?.type ?? preset?.type ?? 'expense'
  const availableAccounts = useMemo(() => data.accounts.filter(row => !row.disabled || row.id === bill?.accountId),
    [data.accounts, bill?.accountId])
  const quickTemplates = useMemo(() => bill ? [] : entryTemplates(data), [bill, data])
  const chosenAccount = availableAccounts.find(row => row.id === accountId)
    ?? availableAccounts.find(row => row.id === data.settings.defaultAccountId) ?? availableAccounts[0]
  const categoryLabel = useMemo(() => category && <div className="entry-category-label">
    <CategoryBadge category={category} size={29} className="editor-category-icon" />
    <strong>{category.name}</strong>
  </div>, [category])
  const amount = evaluateAmountExpression(expression)
  const savedTemplate = bill && data.templates.find(row => row.type === type && row.categoryId === category?.id
    && row.itemId === itemId && row.accountId === chosenAccount?.id && row.note === note.trim()
    && (row.amountFen === amount || (row.id === bill.templateId && !row.fixedAmount && amount === bill.amountFen)))
  const collected = !!bill && data.gear.some(item => item.purchaseBillIds?.includes(bill.id))
  const gearDirection = collected ? 'expense' : bill && data.gear.some(item => item.soldBillId === bill.id) ? 'income' : undefined
  const linkedGear = !!gearDirection || link?.type === 'purchase' || link?.type === 'sale'
  const exceedsEntryLimit = !linkedGear && amount !== null && amount > maxEntryAmountFen && amount !== bill?.amountFen
  const displayAmount = expression || '0.00'
  const needsCalculation = /[+-]/.test(expression)
  const today = localDate()
  const changed = bill && (itemId !== bill.itemId || type !== bill.type || category?.id !== bill.categoryId || amount !== bill.amountFen
    || chosenAccount?.id !== bill.accountId || date !== bill.date || note.trim() !== bill.note
    || imageId !== bill.imageId || excludeBudget !== !!bill.excludeBudget)
  const projects = category?.items?.filter(row => !row.disabled || row.id === bill?.itemId) ?? []
  const project = projects.find(row => row.id === itemId)
  useEffect(() => {
    if (itemId && !project) {
      setItemId(undefined)
      setTemplateId(undefined)
    }
  }, [itemId, project])
  const rawGearKind = bill?.type === 'expense' && !bill.subscriptionId ? gearKindForCategory(data.categories.find(row => row.id === bill.categoryId), bookId) : undefined
  const gearKind = rawGearKind === 'vehicle' && !collected && itemId !== 'vehicle-purchase' ? undefined : rawGearKind
  const selectedId = category?.id
  const purchaseKind = !bill && gearKindForCategory(category, bookId)
  const gearChoice = purchaseKind === 'device' && itemId === 'digital-2' ? 'hardware'
    : purchaseKind !== 'vehicle' && purchaseKind
  const showContracts = category && !bill && category.type === 'expense' && (purchaseKind === 'vehicle'
    ? itemId === 'vehicle-loan'
    : isService(category) || ['digital-game', 'education', 'ai'].some(id => category.id === prefix + id)
      || data.subscriptions.some(row => row.status === 'active' && row.categoryId === selectedId))
  const month = date.slice(0, 7)
  const monthBudgets = useMemo(() => budgetsForMonth(data.budgets, month), [data.budgets, month])
  const showExcludeBudget = type === 'expense' && (excludeBudget || monthBudgets.length > 0 && ((amount ?? 0) >= 20_000 || !!bill))
  const schedules = (data.settings.reminder.schedules ?? []).filter(row => {
    if (row.categoryId !== selectedId || !pendingMonth(row, month)) return false
    const due = dueReminderDate(row, new Date())
    return due ? due.startsWith(month) : month === today.slice(0, 7)
  })
  const amounts = useMemo(() => selectedId && !bill ? commonAmounts(data.bills, selectedId, today, itemId) : [], [data.bills, selectedId, today, bill, itemId])
  const remaining = useMemo(() => {
    if (type !== 'expense' || !selectedId || bill) return
    const budget = monthBudgets.find(row => row.categoryId === selectedId)
    if (!budget) return
    const spending = monthlySpending(data.bills, month)
    return budgetUsage(budget, spending).remaining
  }, [month, type, selectedId, monthBudgets, data.bills, bill])
  const balance = remaining !== undefined ? remaining - BigInt(excludeBudget ? 0 : amount ?? 0) : undefined
  const noteHistory = useMemo(() => {
    if (!noteFocused || !data.settings.suggestionsEnabled || !selectedId) return []
    return entryNoteHistory(data.templates, data.bills, { type, categoryId: selectedId, itemId, excludeId: bill?.id })
  }, [noteFocused, data.settings.suggestionsEnabled, data.templates, data.bills, bill?.id, selectedId, itemId, type])
  const suggestions = useMemo(() => suggestEntryNotes(noteHistory, note), [noteHistory, note])
  const hasSuggestions = suggestions.length > 0
  const quickAmounts = expression ? [] : amounts
  const hasQuickAmounts = !!(category && !noteFocused && !bill && !link && quickAmounts.length > 0)
  const hasTabs = !!(category && !noteFocused && (showExcludeBudget || (balance !== undefined && !bill)
    || (!bill && (link || gearChoice || showContracts || isSale(category) || schedules.length > 0))))
  const linkLabel = link?.type === 'schedule' ? (month === today.slice(0, 7) ? '本月' : month) + ' · ' + link.schedule.title
    : link?.type === 'purchase' ? '入库 · ' + link.gear.name
    : link?.type === 'sale' ? '出售 · ' + link.gear.name
    : link?.type === 'renew' ? '扣款 · ' + link.subscription.name + ' · ' + link.subscription.nextRenewalDate
    : link?.type === 'subscribe' ? '新增 · ' + link.name + ' · ' + periodLabels[link.period] : ''
  const revealProject = useCallback((button: HTMLButtonElement | null) => {
    button?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [])
  const closePanel = () => setPanel(undefined)
  function unlink() {
    setLink(undefined)
    task.clearError()
    closePanel()
    focusAmount()
  }

  // 键盘覆盖在分类区上方，只预留等高的滚动空间，避免挤压分类。
  const panelRef = useCallback((panel: HTMLElement | null) => {
    const list = categoryList.current
    if (!list || !panel) return
    const update = () => list.style.setProperty('--panel-height', panel.offsetHeight + 'px')
    const observer = new ResizeObserver(update)
    observer.observe(panel)
    update()
    return () => {
      observer.disconnect()
      list.style.removeProperty('--panel-height')
    }
  }, [])

  useEffect(() => {
    if (!selectedId) return
    const frame = requestAnimationFrame(() => {
      categoryList.current?.querySelector('button[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', behavior: reduced ? 'instant' : 'smooth' })
    })
    return () => cancelAnimationFrame(frame)
  }, [selectedId, hasSuggestions, hasQuickAmounts, hasTabs, reduced])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(undefined), 2200)
    return () => window.clearTimeout(timer)
  }, [toast])

  function focusAmount() {
    setNoteFocused(false)
    requestAnimationFrame(() => amountField.current?.focus({ preventScroll: true }))
  }

  function requestClose() {
    if (task.busy || imageTask.busy) return
    if (changed) {
      noteField.current?.blur()
      setPanel('discard')
      return
    }
    close()
  }

  function back() {
    if (bill) {
      if (!changed) return false
      noteField.current?.blur()
      setPanel('discard')
      return true
    }
    if (!selectedId) return false
    noteField.current?.blur()
    setNoteFocused(false)
    setItemId(undefined)
    setCategoryId('')
    const list = categoryList.current
    if (list) {
      // 和键盘一起回顶，避免键盘卸载后滚动范围骤减。
      returnScroll.current?.stop()
      const top = list.scrollTop
      list.scrollTo({ top, behavior: 'instant' })
      if (reduced) list.scrollTop = 0
      else if (top) returnScroll.current = animate(top, 0, {
        duration: panelDuration, ease: 'easeOut',
        onUpdate: value => { list.scrollTop = value },
      })
    }
    setLink(undefined)
    setTemplateId(undefined)
    task.clearError()
    return true
  }

  function selectCategory(row: Category, button: HTMLButtonElement) {
    returnScroll.current?.stop()
    const id = row.id
    triggerFeedback('select')
    if (selectedId === id) {
      button.scrollIntoView({ block: 'nearest', behavior: reduced ? 'instant' : 'smooth' })
    } else {
      task.clearError()
      setTemplateId(undefined)
      setItemId(undefined)
      setCategoryId(id)
      setLink(undefined)
      if (!bill && (isService(row) || isSale(row))) {
        setPanel(isService(row) ? 'contract' : 'sale')
        return
      }
    }
    focusAmount()
  }

  function prefill(value?: number) {
    setExpression(value ? inputAmount(value).replace(/\.00$/, '') : '')
    setReplaceAmount(!!value)
    setAmountAction(undefined)
    task.clearError()
  }

  function selectLink(next: EntryLink) {
    setPanel(undefined)
    setTemplateId(undefined)
    setLink(next)
    task.clearError()
    if (next.type === 'schedule') {
      const row = next.schedule
      setAccountId(row.accountId ?? data.settings.defaultAccountId)
      setNote(row.note || row.title)
      prefill(row.amountFen ?? amount ?? undefined)
    } else if (next.type === 'renew') {
      const row = next.subscription
      setItemId(row.itemId ?? (row.categoryId === selectedId ? itemId : undefined))
      setCategoryId(row.categoryId)
      setAccountId(row.accountId)
      setNote([row.name, row.note].filter(Boolean).join(' · ').slice(0, 200))
      prefill(toCnyFen(row.amountMinor, row.currency))
    } else if (next.type === 'subscribe') {
      setNote(next.name)
    } else if (next.type === 'sale') {
      setNote(next.gear.name + '回血')
    } else {
      setNote(next.gear.name)
      setDate(next.gear.purchaseDate)
      setImageId(next.gear.imageId)
      prefill(next.gear.priceFen)
    }
    focusAmount()
  }

  function save() {
    if (task.busy || imageTask.busy || !category) return
    if (needsCalculation && amount !== null && !exceedsEntryLimit) {
      setAmountAction({ action: 'result' })
      setExpression(inputAmount(amount))
      focusAmount()
      return
    }
    void task.run(async () => {
      if (amount === null) throw new Error(needsCalculation ? '请检查金额算式' : '请输入大于 0 的金额')
      if (exceedsEntryLimit) throw new Error(entryAmountLimit)
      if (!chosenAccount) throw new Error('请选择账户')
      if (!validDate(date)) throw new Error('请选择日期')
      const input = {
        type, categoryId: category.id, itemId, amountFen: amount, accountId: chosenAccount.id, date, note: note.trim(), imageId,
        excludeBudget: type === 'expense' ? excludeBudget : false,
        tagIds: templateId ? data.templates.find(row => row.id === templateId)?.tagIds : undefined,
      }
      const result = link ? await repository.saveLinkedEntry(input, link)
        : await repository.saveBillWithUndo(input, bill, templateId)
      saved(result.bill, result.undo, true)
    })
  }

  function saveQuickTemplate(template: Template) {
    if (task.busy || imageTask.busy) return
    setPanel(undefined)
    const amountFen = template.amountFen
    if (!template.fixedAmount || !amountFen) {
      setLink(undefined)
      setTemplateId(template.id)
      setItemId(template.itemId)
      setCategoryId(template.categoryId)
      setAccountId(template.accountId)
      setNote(template.note)
      prefill(amountFen)
      focusAmount()
      return
    }
    void task.run(async () => {
      const result = await repository.saveBillWithUndo({ ...entryFrom(template, date), amountFen }, undefined, template.id)
      saved(result.bill, result.undo, false)
    })
  }

  const chooseCategory = useEventCallback(selectCategory)
  const selectTemplate = useEventCallback(saveQuickTemplate)
  const categoryGrid = useMemo(() => {
    const sections = gearDirection ? categorySections.filter(section => section.type === gearDirection) : bill?.source === 'subscription' ? categorySections.slice(0, 1) : categorySections
    return <div className="editor-category-scroll" ref={categoryList}>
      {!!quickTemplates.length && <EntryTemplates templates={quickTemplates.slice(0, templateLimit)} data={data}
        busy={task.busy || imageTask.busy} select={selectTemplate} />}
      {!selectedId && task.error && <p className="form-error" role="alert">{task.error}</p>}
      {sections.map(section => <section className="editor-category-section" key={section.type}>
        <h3 className="editor-section-title" data-type={section.type}>
          <span>{section.label}</span>
        </h3>
        <div className="editor-category-grid" data-type={section.type} role="group" aria-label={section.label + '分类'}>
          {categories.filter(row => row.type === section.type).map(row => {
            const active = row.id === selectedId
            return <m.button type="button" key={row.id} aria-pressed={active}
              whileTap={reduced ? undefined : { scale: .94 }} transition={pressSpring}
              onClick={event => chooseCategory(row, event.currentTarget)}>
              <CategoryBadge category={row} className="editor-category-icon" size={27} active={active} />
              {active && <span className="category-spark"><Spark /><Spark /><Spark /></span>}
              <span className="editor-category-label">{row.name}</span>
            </m.button>
          })}
        </div>
      </section>)}
    </div>
  }, [bill, gearDirection, categories, selectedId, reduced, quickTemplates, data, task.busy, task.error, imageTask.busy, selectTemplate, chooseCategory])

  const pressKey = useEventCallback(press)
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
    const next = appendAmountKey(replaceAmount && /^[0-9.]$/.test(key) ? '' : expression, key, linkedGear ? 8 : entryWholeDigits)
    setReplaceAmount(false)
    if (next === expression) return
    setAmountAction(key === 'Backspace' ? { action: 'erase', removed: expression.slice(-1) } : { action: 'type' })
    setExpression(next)
  }

  function keyboard(event: KeyboardEvent<HTMLFormElement>) {
    if (!category || panel || event.ctrlKey || event.altKey || event.metaKey || event.nativeEvent.isComposing) return
    const target = event.target
    if (target instanceof HTMLSelectElement || (target instanceof HTMLInputElement && target !== amountField.current)) return
    const key = event.key === '=' ? 'Enter' : event.key
    if (!/^[0-9.+-]$/.test(key) && key !== 'Enter' && key !== 'Backspace') return
    if (key === 'Enter' && target instanceof HTMLButtonElement) return
    event.preventDefault()
    triggerFeedback('key')
    press(key)
  }

  function saveTemplate() {
    if (!category || !chosenAccount || savedTemplate) return
    const trimmed = note.trim()
    void task.run(async () => {
      if (amount === null) throw new Error('请输入大于 0 的金额')
      if (amount > maxEntryAmountFen) throw new Error(entryAmountLimit)
      const base = [trimmed, project?.name].filter(Boolean).join(' · ') || category.name
      const names = new Set(data.templates.map(row => row.name))
      let name = base.slice(0, 32)
      for (let index = 2; names.has(name); index++) {
        const suffix = ' ' + index
        name = base.slice(0, 32 - suffix.length) + suffix
      }
      await repository.saveTemplate({
        name, type, categoryId: category.id, itemId, accountId: chosenAccount.id, amountFen: amount,
        note: trimmed, tagIds: bill?.tagIds?.filter(id => data.tags.some(tag => tag.id === id)),
      })
      setToast({ text: '已存为模板' })
    })
  }

  const pickBlob = useImagePicker()

  function pickImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (file) attachImage(file)
  }

  function attachImage(file: File) {
    if (task.busy || imageTask.busy) return
    setPanel(undefined)
    void imageTask.run(async () => setImageId(await pickBlob(file)))
  }

  return <>
    <Sheet title={bill ? '编辑账单' : '记一笔'} close={requestClose} onBack={back} busy={task.busy || imageTask.busy} fullHeight
      variants={bill ? undefined : entryMotion}>
      <form className="editor-form"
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
        <header className="editor-header">
          <button type="button" className="editor-tool" aria-label="返回"
            disabled={task.busy || imageTask.busy} onClick={() => { if (!back()) requestClose() }}><Icon name="arrow-left" size={22} /></button>
          <h2 className="editor-title">{bill ? '编辑账单' : '记一笔'}</h2>
          {bill ? <div className="editor-actions">
            <button type="button" className="editor-tool" aria-label={savedTemplate ? '已存为模板' : '存为模板'}
              title={savedTemplate ? '已存为模板 · ' + savedTemplate.name : '存为模板'} data-saved={!!savedTemplate}
              disabled={!!savedTemplate || task.busy || !category || !chosenAccount} onClick={saveTemplate}>
              <Icon name="bookmark-add" active={!!savedTemplate} size={22} />
              <Icon className="editor-tool-mark" name={savedTemplate ? 'check' : 'plus'} size={14} />
            </button>
            <button type="button" className="editor-tool danger-text" aria-label="删除账单"
              disabled={task.busy || imageTask.busy} onClick={() => setPanel('delete')}><Icon name="delete" size={22} /></button>
          </div> : <div className="editor-actions">
            <button type="button" className="editor-tool" aria-label="管理分类" title="管理分类"
              disabled={task.busy || imageTask.busy} onClick={() => setPanel(type)}>
              <Icon name="categories-manage" size={22} />
            </button>
            <button type="button" className="editor-tool" aria-label="模板" title="模板速记"
              disabled={task.busy || imageTask.busy} onClick={() => setPanel('templates')}>
              <Icon name="bookmark" size={22} />
            </button>
          </div>}
        </header>
        {categoryGrid}
        <AnimatePresence initial={false}>{category && <m.section ref={panelRef} className="editor-amount-panel" key="amount-panel"
          initial={reduced ? false : { y: '100%' }}
          animate={{ y: '0%' }} exit={{ y: '100%' }}
          transition={{ duration: reduced ? 0 : panelDuration }}>
          {hasTabs && <div key={'tabs-' + category.id} className="editor-tabs" role="group" aria-label="记账附加项">
            {!bill && (link ? <div className="editor-tab editor-tab-group" data-kind={link.type}>
              {link.type === 'schedule' ? <span className="editor-tab-main"><Icon name="check-circle" size={14} active /><span>{linkLabel}</span></span>
                : <button type="button" className="editor-tab-main"
                  onClick={() => setPanel(link.type === 'sale' ? 'sale' : link.type === 'purchase' ? 'gear' : 'contract')}>
                  <Icon name="check-circle" size={14} active /><span>{linkLabel}</span>
                </button>}
              <button type="button" className="editor-tab-close" aria-label="取消关联" onClick={unlink}>
                <Icon name="close" size={13} />
              </button>
            </div> : <>
              {schedules.map(schedule => <button type="button" key={schedule.id} className="editor-tab editor-tab-schedule"
                onClick={() => selectLink({ type: 'schedule', schedule })}>
                <Icon name="calendar-clock" size={14} /><span>{schedule.title}{schedule.amountFen ? ' ' + displayMoney(schedule.amountFen).replace(/(\.\d*?[1-9])0+$|\.0+$/, '$1') : ''}</span>
              </button>)}
              {isSale(category) && <button type="button" className="editor-tab editor-tab-gear" onClick={() => setPanel('sale')}>
                <Icon name="game" size={14} /><span>选择出售装备</span>
              </button>}
              {gearChoice && <button type="button" className="editor-tab editor-tab-gear" disabled={imageTask.busy} onClick={() => setPanel('gear')}>
                <Icon name={gearChoice === 'game' ? 'game' : 'plus'} size={14} /><span>加入装备库</span>
              </button>}
              {showContracts && <button type="button" className="editor-tab editor-tab-contract" onClick={() => setPanel('contract')}>
                <Icon name="receipt" size={14} /><span>选择契约</span>
              </button>}
            </>)}
            {showExcludeBudget && <button type="button" className="editor-tab editor-tab-budget" aria-pressed={excludeBudget}
              aria-label={excludeBudget ? '已不计预算' : '不计预算'}
              onClick={() => { triggerFeedback('select'); setExcludeBudget(value => !value) }}>
              <Icon name={excludeBudget ? 'check-circle' : 'gauge'} active={excludeBudget} size={14} />
              <span>不计预算</span>
            </button>}
            {balance !== undefined && !bill && <small className="editor-tab editor-tab-status" data-over={balance < 0n}>
              <span>{balance < 0n ? '超预算' : '余'}</span>
              <b>{displayMoney(balance < 0n ? -balance : balance).replace(/(\.\d*?[1-9])0+$|\.0+$/, '$1')}</b>
            </small>}
          </div>}
          <div className="editor-amount-row">
            <div className="editor-context">
              {!gearKind && !changed && categoryLabel}
              {gearKind && !changed && (collected ? <small>已加入装备库</small>
                : <button type="button" className="gear-bill-action" disabled={task.busy || imageTask.busy}
                  onClick={() => setPanel('gear')}>加入装备库</button>)}
              {changed && <small className="editor-dirty" role="status" aria-label="有未保存的修改">未保存</small>}
            </div>
            <div className="editor-amount" data-empty={!expression || undefined} data-type={type} data-long={displayAmount.length > 7}>
              <span aria-hidden="true">{type === 'income' ? '+¥' : '¥'}</span>
              <div className="editor-amount-field" onClick={focusAmount}>
                <div className="editor-amount-display" aria-hidden="true">
                  <AmountDigits value={displayAmount} feedback={amountAction} />
                </div>
                <input ref={amountField} aria-label="金额" inputMode="none" readOnly autoFocus={!!bill || !!preset}
                  value={expression} placeholder="0.00" />
              </div>
            </div>
          </div>
          {!!projects.length && !noteFocused && <div key={'items-' + category.id} className="editor-suggestions entry-items" role="group" aria-label="支出项目">
            {projects.map(item => <button key={item.id} type="button" aria-pressed={itemId === item.id}
              ref={itemId === item.id ? revealProject : undefined}
              onClick={() => {
                triggerFeedback('select')
                if (purchaseKind === 'vehicle' && (link?.type === 'renew' || link?.type === 'subscribe')) setLink(undefined)
                setItemId(itemId === item.id ? undefined : item.id)
                setTemplateId(undefined)
              }}>
              {item.icon && <RecordIcon name={item.icon} size={22} />}<span>{item.name}</span>
            </button>)}
          </div>}
          {hasQuickAmounts && <div key={category.id} className="editor-suggestions entry-shortcuts" role="group" aria-label="常用金额">
            {quickAmounts.map(value => <button type="button" key={value} className="entry-frequent"
              onClick={() => { prefill(value); focusAmount() }}>{money(value).replace(/(\.\d*?[1-9])0+$|\.0+$/, '$1')}</button>)}
          </div>}
          <div className="editor-note-strip">
            <Icon name="edit" size={19} />
            <input ref={noteField} className="editor-note" aria-label="备注" placeholder="备注" value={note}
              maxLength={200} autoComplete="off" enterKeyHint="done"
              onFocus={() => setNoteFocused(true)} onBlur={() => setNoteFocused(false)}
              onKeyDown={event => {
                if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
                event.preventDefault()
                event.currentTarget.blur()
                focusAmount()
              }}
              onChange={event => setNote(event.currentTarget.value)} />
            {imageId ? <button type="button" className="editor-image-button" disabled={imageTask.busy}
              aria-label="查看图片备注" onClick={() => setPanel('image-preview')}>
              <StoredImage imageId={imageId} alt="" />
            </button> : <div className="editor-image-actions">
              <label className="upload-field">
                <Icon name="image" size={20} />
                <input type="file" accept="image/*" aria-label="从相册选择图片"
                  disabled={task.busy || imageTask.busy} onChange={pickImage} />
              </label>
              <label className="upload-field">
                <Icon name="camera" size={20} />
                <input type="file" accept="image/*" capture="environment" aria-label="拍照"
                  disabled={task.busy || imageTask.busy} onChange={pickImage} />
              </label>
            </div>}
          </div>
          {hasSuggestions && <m.div className="editor-suggestions note-suggestions" role="group" aria-label="备注推荐"
            initial={reduced ? false : { opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduced ? 0 : .15 }}>
            {suggestions.map(text => <button type="button" key={text} title={text} tabIndex={-1}
              onPointerDown={event => event.preventDefault()} onMouseDown={event => event.preventDefault()}
              onClick={() => setNote(text)}><span>{text}</span></button>)}
          </m.div>}
          {(task.error || imageTask.error) && <p className="form-error" role="alert">{task.error || imageTask.error}</p>}
          <AmountKeys press={pressKey} busy={task.busy} date={billDateLabel(date)} calculate={needsCalculation}
            canComplete={!imageTask.busy && !!expression} />
        </m.section>}</AnimatePresence>
        {!category && imageTask.error && <p className="form-error" role="alert">{imageTask.error}</p>}
        <AnimatePresence>{toast && <m.div className="toast editor-toast" {...(!reduced && feedbackMotion)}>
          <Icon name="check-circle" size={18} active /><span role="status">{toast.text}</span>
        </m.div>}</AnimatePresence>
      </form>
    </Sheet>
    <DialogPresence settlement={settlement}>
      {(panel === 'expense' || panel === 'income') && <Sheet key="categories" title="分类管理" fullHeight close={closePanel}>
        <div className="sheet-scroll entry-template-settings" data-profile-section="categories">
          <Categories data={data} initialType={panel} back={closePanel} notify={text => setToast({ text })}
            created={id => {
              setCategoryId(id)
              setItemId(undefined)
              setTemplateId(undefined)
              setLink(undefined)
              task.clearError()
              closePanel()
              focusAmount()
            }} />
          {toast && <div className="toast-anchor"><div className="toast" role="status">{toast.text}</div></div>}
        </div>
      </Sheet>}
      {panel === 'templates' && <EntryTemplateSheet key="templates" close={closePanel} templates={quickTemplates}
        data={data} busy={task.busy || imageTask.busy} select={saveQuickTemplate} />}
      {panel === 'sale' && <SaleChoices key="sale" data={data} today={today} select={selectLink} close={closePanel} direct={unlink} />}
      {panel === 'contract' && category && <ContractChoices key="contract" data={data} today={today} note={note}
        categoryId={isService(category) ? undefined : category.id} initial={link?.type === 'subscribe' ? link : undefined}
        select={selectLink} close={closePanel} direct={unlink} />}
      {panel === 'gear' && gearChoice && <GearEditor key="purchase" data={data} today={today} kind={gearChoice} close={closePanel}
        notify={text => setToast({ text })} draft={{
          pickBlob,
          gear: {
            ...(link?.type === 'purchase' ? link.gear : { name: note }), priceFen: amount ?? undefined, purchaseDate: date, imageId,
            coverCrop: link?.type === 'purchase' && link.gear.imageId === imageId ? link.gear.coverCrop : undefined,
          },
          select: gear => selectLink({ type: 'purchase', gear }),
        }} />}
    </DialogPresence>
    <DialogPresence>{bill && gearKind && panel === 'gear' && <GearEditor key="bill-gear"
      data={data} bill={bill} kind={gearKind} today={today} close={() => setPanel(undefined)}
      notify={text => setToast({ text })} />}</DialogPresence>
    <DialogPresence>{panel === 'date' && <BillDateSheet key="editor-date" date={date} selectDate={value => {
      if (link?.type === 'schedule' && !value.startsWith(month)) setLink(undefined)
      setDate(value)
    }} close={() => setPanel(undefined)} />}</DialogPresence>
    <DialogPresence>{panel === 'image-preview' && imageId && <BillImagePreview imageId={imageId}
      close={() => setPanel(undefined)} remove={() => { setImageId(undefined); setPanel(undefined) }} />}</DialogPresence>
    <DialogPresence>{bill && panel === 'delete' && <Confirm key="bill-delete" title="删除这笔账单？"
      description={<>
        <strong>{[bill.date, bill.note || data.categories.find(row => row.id === bill.categoryId)?.name, money(bill.amountFen)].filter(Boolean).join(' · ')}</strong>
        {data.renewals.some(row => row.id === bill.id) && <span className="editor-renewal-note">续费记录会保留。</span>}
      </>}
      actionLabel="删除账单" close={() => setPanel(undefined)}
      action={async () => {
        const change = await repository.deleteBills([bill.id])
        triggerFeedback('danger')
        close()
        notify('账单已删除', change?.id)
      }} />}</DialogPresence>
    <DialogPresence>{bill && panel === 'discard' && <Confirm key="bill-discard" title="放弃未保存的修改？"
      description="已修改的内容不会被保存。"
      actionLabel="放弃修改" close={() => setPanel(undefined)}
      action={async () => { close() }} />}</DialogPresence>
  </>
}
