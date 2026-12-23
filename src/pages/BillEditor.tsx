import { useDisplayMoney } from '../native/preferences'
import { animate, AnimatePresence, m, usePresenceData } from 'motion/react'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, KeyboardEvent } from 'react'
import type { BillUndoInfo } from '../data/bill-undo'
import { budgetsForMonth, budgetUsage, monthlySpending } from '../data/budgets'
import { compactMoney, inputAmount, localDate, toCnyFen, validDate } from '../data/format'
import { dueReminderDate, pendingMonth } from '../data/reminders'
import { gearBillIcon, gearKindForCategory } from '../data/gear'
import { BillImagePreview } from '../ui/BillImagePreview'
import { useImagePicker } from '../ui/StoredImage'
import { periodLabel, type Bill, type BookData, type Category, type MonthlyReminder, type Template } from '../data/model'
import { appendAmountKey, commonAmounts, entryFrom, entryTemplates, evaluateAmountExpression, entryAmountLimit, maxEntryAmountFen, templateLimit, type EntryLink } from '../data/quick-entry'
import { triggerFeedback } from '../native/feedback'
import type { AmountAction } from '../ui/AmountKeys'
import { BillAmountPanel, ExcludeBudgetTab } from '../ui/BillAmountPanel'
import { BillDateSheet } from '../ui/BillDateSheet'
import { DialogPresence, entryMotion, feedbackMotion, useAnimationPreference } from '../ui/animation'
import { Confirm, Sheet, useAction, useEventCallback } from '../ui/controls'
import { CategoryBadge, Icon, RecordIcon } from '../ui/icons'
import { Spark } from '../ui/p4'
import { useRepository } from '../ui/RepositoryProvider'
import { useBillsInRange, useNoteSuggestions, useTemplateUsage } from '../ui/use-bills'
import { BillContract } from './ContractPayments'
import { ContractChoices, EntryTemplates, EntryTemplateSheet, SaleChoices } from './EntryChoices'

const Categories = lazy(() => import('./Categories').then(module => ({ default: module.Categories })))
const GearEditor = lazy(() => import('./GearEditor').then(module => ({ default: module.GearEditor })))

const categorySections = [
  { type: 'expense', label: '支出' }, { type: 'income', label: '收入' },
] as const

function revealCategory(list: HTMLElement, behavior: ScrollBehavior) {
  const button = list.querySelector('.editor-category-grid button[aria-pressed="true"]')
  if (!button) return
  const bounds = list.getBoundingClientRect()
  const area = getComputedStyle(list)
  const item = button.getBoundingClientRect()
  const bottom = bounds.bottom - parseFloat(area.scrollPaddingBottom)
  const top = bounds.top + parseFloat(area.scrollPaddingTop)
  let offset = item.bottom > bottom ? item.bottom - bottom : Math.min(0, item.top - top)
  if (!offset) return

  // 自动定位时，避免分组标题只露出半截。
  for (const heading of list.querySelectorAll('.editor-section-title')) {
    const title = heading.getBoundingClientRect()
    if (title.top < bounds.top + offset && title.bottom > bounds.top + offset) {
      offset = (offset > 0 ? title.bottom : title.top) - bounds.top
      break
    }
  }
  list.scrollBy({ top: offset, behavior })
}

export type BillEditorPreset = Pick<MonthlyReminder, 'type' | 'categoryId' | 'amountFen' | 'note'> & {
  date: string; itemId?: string; scheduleId?: string; templateId?: string
}

const panelDuration = .18

export function BillEditor({ data, currentMonth, currentMonthBills, bill, preset, date: initialDate, close, saved, notify }: {
  data: BookData; currentMonth?: string; currentMonthBills?: Bill[]; bill?: Bill; preset?: BillEditorPreset; date: string; close: () => void
  saved: (bill: Bill, undo: BillUndoInfo, burst: boolean) => void; notify: (text: string, undoId?: string) => void
}) {
  const repository = useRepository()
  const settlement = usePresenceData()
  const { compactMoney: displayMoney } = useDisplayMoney()
  const initialAmount = bill?.amountFen ?? preset?.amountFen
  const [amountAction, setAmountAction] = useState<AmountAction>()
  const [itemId, setItemId] = useState(bill?.itemId ?? preset?.itemId)
  const [pickedCategory, setPickedCategory] = useState(false)
  const [categoryId, setCategoryId] = useState(bill?.categoryId ?? preset?.categoryId ?? '')
  const [expression, setExpression] = useState(() => initialAmount !== undefined ? inputAmount(initialAmount) : '')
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
  const [replaceAmount, setReplaceAmount] = useState(!!initialAmount)
  const [toast, setToast] = useState<{ text: string }>()
  const amountField = useRef<HTMLInputElement>(null)
  const noteField = useRef<HTMLInputElement>(null)
  const returnScroll = useRef<{ stop: () => void }>(undefined)
  useEffect(() => () => returnScroll.current?.stop(), [])
  const categoryList = useRef<HTMLDivElement>(null)
  const task = useAction()
  const imageTask = useAction()
  const { reduced } = useAnimationPreference()

  const isService = (row: Category) => row.id === 'services'
  const isSale = (row: Category) => row.id === 'resale'
  const categories = useMemo(() => data.categories.filter(row => !row.disabled || row.id === bill?.categoryId), [data.categories, bill])
  const category = categories.find(row => row.id === categoryId)
  const type = category?.type ?? bill?.type ?? preset?.type ?? 'expense'
  const usage = useTemplateUsage(!bill && data.templates.length > 1)
  const quickTemplates = useMemo(() => bill ? [] : entryTemplates(data, usage), [bill, data, usage])
  const amount = evaluateAmountExpression(expression)
  const savedTemplate = bill && data.templates.find(row => row.type === type && row.categoryId === category?.id
    && row.itemId === itemId && row.note === note.trim()
    && (row.amountFen === amount || (row.id === bill.templateId && !row.fixedAmount && amount === bill.amountFen)))
  const collected = !!bill && data.gear.some(item => item.purchaseBillIds?.includes(bill.id))
  const gearDirection = collected ? 'expense' : bill && data.gear.some(item => item.soldBillId === bill.id) ? 'income' : undefined
  const linkedGear = !!gearDirection || link?.type === 'purchase' || link?.type === 'sale'
  const exceedsEntryLimit = !linkedGear && amount !== null && amount > maxEntryAmountFen && amount !== bill?.amountFen
  const needsCalculation = /[+-]/.test(expression)
  const today = localDate()
  const changed = bill && (itemId !== bill.itemId || type !== bill.type || category?.id !== bill.categoryId || amount !== bill.amountFen
    || date !== bill.date || note.trim() !== bill.note
    || imageId !== bill.imageId || excludeBudget !== !!bill.excludeBudget)
  const projects = category?.items?.filter(row => !row.disabled || row.id === bill?.itemId) ?? []
  const project = projects.find(row => row.id === itemId)
  useEffect(() => {
    if (itemId && !project) {
      setItemId(undefined)
      setTemplateId(undefined)
    }
  }, [itemId, project])
  const rawGearKind = bill?.type === 'expense' && !bill.subscriptionId ? gearKindForCategory(data.categories.find(row => row.id === bill.categoryId)) : undefined
  const gearKind = rawGearKind === 'vehicle' && !collected && itemId !== 'vehicle-purchase' ? undefined : rawGearKind
  const selectedId = category?.id
  const purchaseKind = !bill && gearKindForCategory(category)
  const gearChoice = purchaseKind === 'device' && itemId === 'digital-2' ? 'hardware'
    : purchaseKind !== 'vehicle' && purchaseKind
  const showContracts = category && !bill && category.type === 'expense' && (purchaseKind === 'vehicle'
    ? itemId === 'vehicle-loan'
    : isService(category) || ['digital-game', 'education', 'ai'].includes(category.id)
      || data.subscriptions.some(row => row.status === 'active' && row.categoryId === selectedId))
  const month = date.slice(0, 7)
  const monthBudgets = useMemo(() => budgetsForMonth(data.budgets, month), [data.budgets, month])
  const showExcludeBudget = type === 'expense' && (excludeBudget || monthBudgets.length > 0 && ((amount ?? 0) >= 20_000 || !!bill))
  const schedules = (data.settings.reminder.schedules ?? []).filter(row => {
    if (row.categoryId !== selectedId || !pendingMonth(row, month)) return false
    const due = dueReminderDate(row, new Date())
    return due ? due.startsWith(month) : month === today.slice(0, 7)
  })
  const yearAgo = String(Number(today.slice(0, 4)) - 1) + today.slice(4)
  const recentByCategory = useMemo(() => new Map<string, Promise<Bill[]>>(), [today])
  const [recentCategoryState, setRecentCategoryState] = useState<{ categoryId: string; bills: Bill[] }>()
  useEffect(() => {
    if (bill || !selectedId) return
    let active = true
    const recent = recentByCategory.get(selectedId) ?? repository.readBillsByCategory(selectedId, yearAgo, today)
    recentByCategory.set(selectedId, recent)
    void recent.then(rows => {
      if (active) setRecentCategoryState({ categoryId: selectedId, bills: rows })
    })
    return () => { active = false }
  }, [repository, bill, selectedId, yearAgo, today, recentByCategory])
  const recentCategoryBills = recentCategoryState && recentCategoryState.categoryId === selectedId ? recentCategoryState.bills : []
  const amounts = useMemo(
    () => selectedId && !bill ? commonAmounts(recentCategoryBills, selectedId, today, itemId) : [],
    [recentCategoryBills, selectedId, today, bill, itemId],
  )
  const categoryBudget = type === 'expense' && selectedId && !bill
    ? monthBudgets.find(row => row.categoryId === selectedId) : undefined
  const sharedMonthBills = currentMonth === month ? currentMonthBills : undefined
  const budgetMonthBills = useBillsInRange(month + '-01', month + '-31', !!categoryBudget && !sharedMonthBills, sharedMonthBills)
  const remaining = useMemo(() => {
    if (!categoryBudget) return
    const spending = monthlySpending(budgetMonthBills, month)
    return budgetUsage(categoryBudget, spending).remaining
  }, [month, categoryBudget, budgetMonthBills])
  const balance = remaining !== undefined ? remaining - BigInt(excludeBudget ? 0 : amount ?? 0) : undefined
  const suggestions = useNoteSuggestions(noteFocused && data.settings.suggestionsEnabled, note, data.templates, selectedId, itemId, bill)
  const quickAmounts = expression ? [] : amounts
  const hasQuickAmounts = !!(category && !bill && !link && quickAmounts.length > 0)
  const savedContract = bill?.subscriptionId && data.subscriptions.find(s => s.id === bill.subscriptionId)
  const canLinkBill = bill && type === 'expense' && !gearDirection && data.subscriptions.length > 0
  const hasTabs = !!(category && (canLinkBill || showExcludeBudget || (balance !== undefined && !bill)
    || (!bill && (link || gearChoice || showContracts || isSale(category) || schedules.length > 0))))
  const linkLabel = link?.type === 'schedule' ? (month === today.slice(0, 7) ? '本月' : month) + ' · ' + link.schedule.title
    : link?.type === 'purchase' ? '入库 · ' + link.gear.name
    : link?.type === 'sale' ? '出售 · ' + link.gear.name
    : link?.type === 'renew' ? '扣款 · ' + link.subscription.name + ' · ' + link.subscription.nextRenewalDate
    : link?.type === 'subscribe' ? '新增 · ' + link.name + ' · ' + periodLabel(link.period) : ''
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
      if (categoryList.current) revealCategory(categoryList.current, reduced || !pickedCategory ? 'instant' : 'smooth')
    })
    return () => cancelAnimationFrame(frame)
  }, [selectedId, pickedCategory, reduced])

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

  function selectCategory(row: Category) {
    returnScroll.current?.stop()
    const id = row.id
    triggerFeedback('select')
    if (selectedId === id) {
      if (categoryList.current) revealCategory(categoryList.current, reduced ? 'instant' : 'smooth')
    } else {
      task.clearError()
      setTemplateId(undefined)
      setItemId(undefined)
      setPickedCategory(true)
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
    setExpression(value ? inputAmount(value) : '')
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
      setNote(row.note || row.title)
      prefill(row.amountFen ?? amount ?? undefined)
    } else if (next.type === 'renew') {
      const row = next.subscription
      setItemId(row.itemId ?? (row.categoryId === selectedId ? itemId : undefined))
      setCategoryId(row.categoryId)
      setNote([row.name, row.note].filter(Boolean).join(' · ').slice(0, 200))
      if (!expression || (link?.type === 'renew' && replaceAmount)) prefill(toCnyFen(row.amountMinor, row.currency))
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
      if (!validDate(date)) throw new Error('请选择日期')
      const input = {
        type, categoryId: category.id, itemId, amountFen: amount, date, note: note.trim(), imageId,
        excludeBudget: type === 'expense' ? excludeBudget : false,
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
            return <button type="button" key={row.id} aria-pressed={active} data-picked={active && pickedCategory || undefined}
              onClick={() => chooseCategory(row)}>
              <CategoryBadge category={row} className="editor-category-icon" size={27} active={active} />
              {active && <span className="category-spark"><Spark /><Spark /><Spark /></span>}
              <span className="editor-category-label">{row.name}</span>
            </button>
          })}
        </div>
      </section>)}
    </div>
  }, [bill, gearDirection, categories, selectedId, pickedCategory, quickTemplates, data, task.busy, task.error, imageTask.busy, selectTemplate, chooseCategory])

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
    const next = key === 'clear' ? '' : appendAmountKey(replaceAmount && /^[0-9.]$/.test(key) ? '' : expression, key, 8)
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
    if (!category || savedTemplate) return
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
        name, type, categoryId: category.id, itemId, amountFen: amount, note: trimmed,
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
          <h2 className="editor-title">{bill ? '编辑账单' : '记一笔'}{changed && <span className="editor-dirty" role="status" aria-label="有未保存的修改" />}</h2>
          {bill ? <div className="editor-actions">
            <button type="button" className="editor-tool" aria-label={savedTemplate ? '已存为模板' : '存为模板'}
              title={savedTemplate ? '已存为模板 · ' + savedTemplate.name : '存为模板'} data-saved={!!savedTemplate}
              disabled={!!savedTemplate || task.busy || !category} onClick={saveTemplate}>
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
          <BillAmountPanel
            type={type}
            category={category}
            context={gearKind && !changed ? (collected ? <small>已加入装备库</small>
              : <button type="button" className="gear-bill-action" disabled={task.busy || imageTask.busy}
                onClick={() => setPanel('gear')}>加入装备库</button>) : undefined}
            expression={expression}
            amountAction={amountAction}
            amountField={amountField}
            autoFocusAmount={!!bill || !!preset}
            onFocusAmount={focusAmount}
            tabs={hasTabs && <div key={'tabs-' + category.id} className="editor-tabs" role="group" aria-label="记账附加项">
              {canLinkBill && <button type="button" className="editor-tab editor-tab-contract" onClick={() => {
                if (changed) setToast({ text: '请先保存账单修改' })
                else setPanel('contract')
              }}><Icon name="receipt" size={14}/><span>{savedContract ? '契约 · ' + savedContract.name : '关联契约'}</span></button>}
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
                  <Icon name="calendar-clock" size={14} /><span>{schedule.title}{schedule.amountFen ? ' ' + displayMoney(schedule.amountFen) : ''}</span>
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
              {showExcludeBudget && <ExcludeBudgetTab active={excludeBudget} toggle={() => setExcludeBudget(value => !value)} />}
              {balance !== undefined && !bill && <small className="editor-tab editor-tab-status" data-over={balance < 0n}>
                <span>{balance < 0n ? '超预算' : '余'}</span>
                <b>{displayMoney(balance < 0n ? -balance : balance)}</b>
              </small>}
            </div>}
            beforeNote={<>
              {!!projects.length && <div key={'items-' + category.id} className="editor-suggestions entry-items" role="group" aria-label="支出项目">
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
                  onClick={() => { prefill(value); focusAmount() }}>{compactMoney(value)}</button>)}
              </div>}
            </>}
            note={note}
            noteField={noteField}
            onNoteChange={setNote}
            onNoteFocusChange={setNoteFocused}
            suggestions={suggestions}
            imageId={imageId}
            imageBusy={imageTask.busy}
            onPickImage={pickImage}
            onPreviewImage={() => setPanel('image-preview')}
            error={task.error || imageTask.error}
            date={date}
            busy={task.busy}
            needsCalculation={needsCalculation}
            canComplete={!imageTask.busy && !!expression}
            onPressKey={pressKey}
          />
        </m.section>}</AnimatePresence>
        {!category && imageTask.error && <p className="form-error" role="alert">{imageTask.error}</p>}
        <AnimatePresence>{toast && <m.div className="toast editor-toast" {...(!reduced && feedbackMotion)}>
          <Icon name="check-circle" size={18} active /><span role="status">{toast.text}</span>
        </m.div>}</AnimatePresence>
      </form>
    </Sheet>
    <Suspense fallback={null}><DialogPresence settlement={settlement}>
      {(panel === 'expense' || panel === 'income') && <Sheet key="categories" title="分类管理" fullHeight close={closePanel}>
        <div className="sheet-scroll entry-template-settings" data-profile-section="categories">
          <Categories data={data} initialType={panel} back={closePanel} notify={text => setToast({ text })}
            created={id => {
              setPickedCategory(true)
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
      {panel === 'contract' && bill && <BillContract key="bill-link" data={data} bill={bill} close={closePanel}
        done={() => { close(); notify('已更新缴费记录') }}/>}
      {panel === 'contract' && !bill && category && <ContractChoices key="contract" data={data} today={today} note={note}
        categoryId={isService(category) ? undefined : category.id} initial={link?.type === 'subscribe' ? link : undefined}
        select={selectLink} close={closePanel} direct={unlink} />}
      {panel === 'gear' && gearChoice && <GearEditor key="purchase" data={data} today={today} kind={gearChoice} close={closePanel}
        notify={text => setToast({ text })} draft={{
          pickBlob,
          gear: {
            ...(link?.type === 'purchase' ? link.gear : { name: note, icon: gearBillIcon(category, itemId) }), priceFen: amount ?? undefined, purchaseDate: date, imageId,
            coverCrop: link?.type === 'purchase' && link.gear.imageId === imageId ? link.gear.coverCrop : undefined,
          },
          select: gear => selectLink({ type: 'purchase', gear }),
        }} />}
    </DialogPresence>
    <DialogPresence>{bill && gearKind && panel === 'gear' && <GearEditor key="bill-gear"
      data={data} bill={bill} kind={gearKind} today={today} close={() => setPanel(undefined)}
      notify={text => setToast({ text })} />}</DialogPresence></Suspense>
    <DialogPresence>{panel === 'date' && <BillDateSheet key="editor-date" date={date} selectDate={value => {
      if (link?.type === 'schedule' && !value.startsWith(month)) setLink(undefined)
      setDate(value)
    }} close={() => setPanel(undefined)} />}</DialogPresence>
    <DialogPresence>{panel === 'image-preview' && imageId && <BillImagePreview imageId={imageId}
      close={() => setPanel(undefined)} remove={() => { setImageId(undefined); setPanel(undefined) }} />}</DialogPresence>
    <DialogPresence>{bill && panel === 'delete' && <Confirm key="bill-delete" title="删除这笔账单？"
      description={<>
        <strong>{[bill.date, bill.note || data.categories.find(row => row.id === bill.categoryId)?.name, compactMoney(bill.amountFen)].filter(Boolean).join(' · ')}</strong>
        {data.renewals.some(row => row.id === bill.id) && <span className="editor-renewal-note">缴费记录会保留。</span>}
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
