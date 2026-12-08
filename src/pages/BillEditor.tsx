import { DialogPresence, feedbackMotion, motionEase, motionTime, useAnimationPreference } from '../ui/animation'
import { m } from 'motion/react'
import { useMemo, useRef, useState } from 'react'
import { entryHistory, historicalNoteMatches } from '../data/entry-history'
import { inputAmount, localDate, money, parseAmount, shiftDate, shortDate, validDate } from '../data/format'
import { entryFrom, orderQuickCategories, orderTemplates, quickAmounts, recentBills } from '../data/quick-entry'
import type { Bill, BillType, Snapshot, Template } from '../data/model'
import { useRepository } from '../ui/RepositoryProvider'
import { Confirm, Select, Sheet, TypeSwitch, useAction } from '../ui/controls'
import { CategoryBadge, Icon, IconBadge } from '../ui/icons'
import { CategoryPicker, QuickAmountSettings, QuickCategorySettings } from '../ui/QuickEntryControls'
import { TagChoices } from '../ui/TagChoices'
import { TemplateEditor, TemplateList } from './Templates'

const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'delete']
const shortcuts = { templates: '常用模板', recent: '最近使用', categories: '常用分类' } as const
type Shortcut = keyof typeof shortcuts
type Panel = 'all-categories' | 'category-settings' | 'template-settings' | 'amounts'

export function BillEditor({ data, bookName, bill, date: initialDate, close, saved, notify, undo }: {
  data: Snapshot; bookName: string; bill?: Bill; date: string; close: () => void
  saved: (bill: Bill, keepOpen: boolean, undoId: string) => void; notify: (value: string, undoId?: string) => void
  undo: { id?: string; busy: boolean; action: (undoId: string) => void; error: string }
}) {
  const repository = useRepository()
  const [type, setType] = useState<BillType>(bill?.type ?? 'expense')
  const suggest = data.settings.suggestionsEnabled
  const history = useMemo(() => suggest ? entryHistory(data, bill?.id) : undefined, [suggest, data, bill?.id])
  const [categoryIds, setCategoryIds] = useState<Partial<Record<BillType, string>>>(() => {
    if (bill) return { [bill.type]: bill.categoryId }
    const quickDefault = (type: BillType) => {
      const recent = history?.recentCategories[type]?.id
      return data.categories.find(row => row.id === recent && !row.quickHidden && row.type === type)?.id
    }
    return { expense: quickDefault('expense'), income: quickDefault('income') }
  })
  const [amount, setAmount] = useState(bill ? inputAmount(bill.amountFen) : '')
  const [accountId, setAccountId] = useState(bill?.accountId ?? history?.recentAccount?.id ?? data.settings.defaultAccountId)
  const [date, setDate] = useState(bill?.date ?? initialDate)
  const today = localDate()
  const quickDates = ['今天', '昨天', '前天'].map((label, index) => ({ label, date: shiftDate(today, -index) }))
  const [note, setNote] = useState(bill?.note ?? '')
  const [noteActive, setNoteActive] = useState(false)
  const [tagIds, setTagIds] = useState(bill?.tagIds ?? [])
  const [shortcut, setShortcut] = useState<Shortcut>('templates')
  const [templateId, setTemplateId] = useState<string>()
  const [panel, setPanel] = useState<Panel>()
  const [templateEditor, setTemplateEditor] = useState<Template | 'new'>()
  const [feedback, setFeedback] = useState<{ id: number; text: string; undoId?: string }>()
  const [undoAttempted, setUndoAttempted] = useState(false)
  const { reduced } = useAnimationPreference()
  const [confirm, setConfirm] = useState(false)
  const noteInput = useRef<HTMLInputElement>(null)
  const amountInput = useRef<HTMLInputElement>(null)
  const replaceAmount = useRef(false)
  const task = useAction()

  const categories = useMemo(() => data.categories.filter(row => row.type === type), [data.categories, type])
  const ranked = useMemo(() => orderQuickCategories(categories, suggest ? data.bills : []).filter(row => !row.quickHidden),
    [categories, data.bills, suggest])
  const selected = categories.find(row => row.id === categoryIds[type])?.id ?? ranked[0]?.id ?? ''
  const category = categories.find(row => row.id === selected)
  const templates = useMemo(() => orderTemplates(data.templates, data.bills), [data.templates, data.bills])
  const recent = useMemo(() => recentBills(data.bills), [data.bills])
  const amounts = useMemo(() => quickAmounts(data.settings.quickAmountsFen, suggest ? data.bills : [], selected),
    [data.settings.quickAmountsFen, data.bills, suggest, selected])
  const noteMatches = useMemo(() => history && noteActive ? historicalNoteMatches(history, type, note) : [], [history, noteActive, type, note])
  const availableAccounts = data.accounts.filter(row => !row.disabled || row.id === bill?.accountId)
  const chosenAccount = availableAccounts.some(row => row.id === accountId) ? accountId : ''

  function showFeedback(text: string, undoId?: string) {
    setFeedback(previous => ({ id: (previous?.id ?? 0) + 1, text, undoId }))
  }

  function chooseCategory(id: string) {
    setCategoryIds(current => ({ ...current, [type]: id }))
  }

  function focusAmount(select = false) {
    requestAnimationFrame(() => {
      const field = amountInput.current
      field?.focus({ preventScroll: true })
      field?.scrollIntoView({ block: 'nearest' })
      if (select) field?.select()
    })
  }

  function updateAmount(value: string) {
    if (/^\d{0,8}(?:\.\d{0,2})?$/.test(value)) {
      setAmount(value.startsWith('.') ? '0' + value : value)
    }
  }

  function press(key: string) {
    const field = amountInput.current
    const focused = !!field && field === document.activeElement
    const replacing = replaceAmount.current && key !== 'delete'
    const end = replacing ? amount.length : focused ? field.selectionEnd ?? amount.length : amount.length
    const start = replacing ? 0 : focused ? field.selectionStart ?? end : end
    const editStart = key === 'delete' && start === end ? Math.max(0, start - 1) : start
    const digit = key === 'delete' ? '' : key
    const prefix = amount.slice(0, editStart)
    const next = (prefix === '0' && editStart === end && end === amount.length && digit !== '.' ? '' : prefix) + digit + amount.slice(end)
    replaceAmount.current = false
    updateAmount(next)
    if (focused) {
      const position = editStart + digit.length + (next.startsWith('.') ? 1 : 0)
      requestAnimationFrame(() => field.setSelectionRange(position, position))
    }
  }

  function fill(source: Template | Bill, fromTemplate?: string) {
    const draft = entryFrom(source)
    setType(draft.type)
    setCategoryIds(current => ({ ...current, [draft.type]: draft.categoryId }))
    if (availableAccounts.some(account => account.id === draft.accountId)) setAccountId(draft.accountId)
    else if (!chosenAccount) setAccountId(history?.recentAccount?.id ?? data.settings.defaultAccountId)
    setDate(draft.date)
    setNote(draft.note)
    setTagIds(draft.tagIds ?? [])
    setTemplateId(fromTemplate)
    setAmount(draft.amountFen === undefined ? '' : inputAmount(draft.amountFen))
    replaceAmount.current = draft.amountFen !== undefined
    focusAmount(replaceAmount.current)
  }

  function save(keepOpen: boolean) {
    setUndoAttempted(false)
    void task.run(async () => {
      const amountFen = parseAmount(amount)
      if (!amountFen) throw new Error('请输入大于 0 的金额')
      if (!validDate(date)) throw new Error('请选择日期')
      if (!chosenAccount) throw new Error('请选择启用中的账户')
      if (!selected) throw new Error('请选择分类')
      const { bill: updated, undo: change } = await repository.saveBillWithUndo({
        type, categoryId: selected, amountFen, accountId: chosenAccount, date, note: note.trim(),
        tagIds: tagIds.filter(id => data.tags.some(row => row.id === id)),
      }, bill, templateId)
      if (keepOpen) {
        setAmount('')
        setNote('')
        setTagIds([])
        setTemplateId(undefined)
        replaceAmount.current = false
        showFeedback('上一笔已保存', change.id)
        focusAmount()
      }
      saved(updated, keepOpen, change.id)
    })
  }

  const selectedCategoryName = category?.name ?? '选择分类'
  const body = shortcut === 'templates' ? <>
    {templates.map(row => <button className="quick-item" key={row.id} type="button" aria-pressed={templateId === row.id}
      onClick={() => fill(row, row.id)}>
      {row.icon
        ? <IconBadge appearance={row} className="quick-glyph" size={17} />
        : <CategoryBadge category={data.categories.find(category => category.id === row.categoryId)} type={row.type} className="quick-glyph" size={17} />}
      <strong>{row.pinned && <Icon name="pin" size={11} active />} {row.name}</strong>
      {row.amountFen !== undefined && <small>{row.fixedAmount ? '固定 ' : ''}{money(row.amountFen)}</small>}
    </button>)}
    <button className="quick-item quick-add" type="button" onClick={() => setTemplateEditor('new')}>
      <Icon name="plus" size={18} /><strong>新建模板</strong>
    </button>
  </> : shortcut === 'recent' ? recent.length ? recent.map(row => {
    const category = data.categories.find(item => item.id === row.categoryId)
    return <button className="quick-item" type="button" key={row.id} onClick={() => fill(row)}
      aria-label={'复制' + (row.note || category?.name || '账单') + ' ' + money(row.amountFen)}>
      <CategoryBadge category={category} type={row.type} className="quick-glyph" size={17} />
      <strong>{row.note || category?.name}</strong>
      <small>{shortDate(row.date)} · {money(row.amountFen)}</small>
    </button>
  }) : <p className="quiet-row">记过的账单会显示在这里</p> : <>
    {ranked.slice(0, Math.max(6, ranked.filter(row => row.quickPinned).length)).map(row =>
      <button className="quick-item" type="button" key={row.id} aria-pressed={selected === row.id} onClick={() => chooseCategory(row.id)}>
        <CategoryBadge category={row} className="quick-glyph" size={17} />
        <strong>{row.quickPinned && <Icon name="pin" size={11} active />} {row.name}</strong>
      </button>)}
    {!ranked.length && <button className="quick-item" type="button" onClick={() => setPanel('all-categories')}>查看全部分类</button>}
  </>

  return (
    <>
      <Sheet title={bill ? '编辑账单' : '记一笔'} close={close} busy={task.busy}>
        <form className="sheet-form bill-editor-form" onSubmit={event => { event.preventDefault(); save(false) }}>
          <div className="sheet-scroll bill-form">
            <div className="entry-top">
              <TypeSwitch value={type} onChange={value => { if (value !== 'all') setType(value) }} locked={bill?.source === 'subscription'} />
              <label className="amount-field"><span>¥</span><input ref={amountInput} autoFocus={!bill} aria-label="金额" inputMode="none" placeholder="0.00"
                value={amount} onChange={event => { replaceAmount.current = false; updateAmount(event.currentTarget.value) }} /></label>
              {!amounts.length && <button type="button" className="icon-button shortcut-settings" aria-label="设置快捷金额"
                title="设置快捷金额" onClick={() => setPanel('amounts')}><Icon name="settings" size={17} /></button>}
            </div>
            {!!amounts.length && <div className="amount-shortcuts">
              <div className="quick-scroll" role="group" aria-label="快捷金额">
                {amounts.map(value => <button className="tag-option" type="button" key={value} onClick={() => {
                  setAmount(inputAmount(value))
                  replaceAmount.current = true
                  focusAmount(true)
                }}>{money(value)}</button>)}
              </div>
              <button type="button" className="icon-button shortcut-settings" aria-label="设置快捷金额" title="设置快捷金额"
                onClick={() => setPanel('amounts')}><Icon name="settings" size={17} /></button>
            </div>}
            {!bill && <section className="quick-entry" aria-label="快捷填写">
              <div className="segmented quick-tabs" role="group" aria-label="快捷填写方式">
                {(Object.keys(shortcuts) as Shortcut[]).map(value => <button key={value} type="button" aria-pressed={shortcut === value}
                  onClick={() => setShortcut(value)}>{shortcuts[value]}</button>)}
              </div>
              <div className="quick-lane">
                <div className="quick-scroll" key={shortcut} role="group" aria-label={shortcuts[shortcut]}>{body}</div>
                {shortcut !== 'recent' && <button type="button" className="icon-button shortcut-settings"
                  aria-label={shortcut === 'templates' ? '管理模板' : '设置常用分类'} title={shortcut === 'templates' ? '管理模板' : '设置常用分类'}
                  onClick={() => setPanel(shortcut === 'templates' ? 'template-settings' : 'category-settings')}><Icon name="settings" size={17} /></button>}
              </div>
            </section>}
            <button type="button" className="secondary-button selected-category" onClick={() => setPanel('all-categories')}
              aria-label={'选择分类，当前 ' + selectedCategoryName}>
              {category && <CategoryBadge category={category} className="quick-glyph" size={17} />}<span>{selectedCategoryName}</span><Icon name="caret-down" size={16} />
            </button>
            <div className="entry-fields">
              <label className="field">账户<Select value={chosenAccount} onChange={event => setAccountId(event.currentTarget.value)} required>
                {!chosenAccount && <option value="">请选择账户</option>}
                {availableAccounts.map(account => <option key={account.id} value={account.id}>{account.name}{account.disabled ? '（已停用）' : ''}</option>)}
              </Select></label>
              <label className="field">日期<input type="date" min="0001-01-01" max="9999-12-31" value={date} required
                onChange={event => setDate(event.currentTarget.value)} /></label>
              <div className="entry-date-shortcuts full-field" role="group" aria-label="快捷日期">
                {quickDates.map(option => <button className="tag-option" key={option.date} type="button"
                  aria-pressed={date === option.date} onClick={() => setDate(option.date)}>{option.label}</button>)}
              </div>
              <div className="field full-field note-field" onBlur={event => {
                if (!event.currentTarget.contains(event.relatedTarget)) setNoteActive(false)
              }}>
                <label className="field">备注<input ref={noteInput} value={note} maxLength={200} placeholder="选填"
                  autoComplete="off" onFocus={() => setNoteActive(true)}
                  onChange={event => { setNote(event.currentTarget.value); setNoteActive(true) }}
                  onKeyDown={event => {
                    if (event.key === 'Escape' && noteMatches.length) { event.preventDefault(); setNoteActive(false) }
                  }} /></label>
                {noteMatches.length > 0 && <div className="note-suggestions" role="group" aria-label="历史备注">
                  {noteMatches.map(value => <button type="button" className="tag-option" key={value} title={value}
                    onPointerDown={event => event.preventDefault()} onClick={() => {
                      setNote(value)
                      noteInput.current?.focus({ preventScroll: true })
                      setNoteActive(false)
                    }}>{value}</button>)}
                </div>}
              </div>
            </div>
            <TagChoices tags={data.tags} selected={tagIds} onChange={setTagIds} />
          </div>
          {task.error && <p className="form-error entry-message" role="alert">{task.error}</p>}
          {!task.error && undoAttempted && undo.error && <p className="form-error entry-message" role="alert">{undo.error}</p>}
          {!task.error && feedback && <m.div className="entry-message entry-feedback" key={feedback.id}
            {...(!reduced && feedbackMotion)} transition={{ duration: reduced ? 0 : motionTime.micro, ease: motionEase }}>
            <Icon name="check" size={16} /><span role="status">{feedback.text}</span>
            {feedback.undoId && feedback.undoId === undo.id && <button className="text-action" type="button"
              onClick={() => { if (feedback.undoId) undo.action(feedback.undoId); setUndoAttempted(true); setFeedback(undefined) }} disabled={undo.busy}>撤销</button>}
          </m.div>}
          <div className="keypad entry-keypad" role="group" aria-label="金额键盘">
            {keys.map(key => <button type="button" key={key} onMouseDown={event => {
              if (document.activeElement === amountInput.current) event.preventDefault()
            }} onClick={() => press(key)}
              aria-label={key === 'delete' ? '退格' : key === '.' ? '小数点' : undefined}>
              {key === 'delete' ? <Icon name="backspace" size={21} /> : key}
            </button>)}
          </div>
          <footer className="sheet-footer">
            {bill ? <>
              <button type="button" className="icon-button danger-text" disabled={task.busy} onClick={() => setConfirm(true)} aria-label="删除账单"><Icon name="delete" size={20} /></button>
              <button type="button" className="icon-button" disabled={task.busy} onClick={() => setTemplateEditor('new')}
                aria-label="从账单保存为模板" title="从账单保存为模板"><Icon name="bookmark-add" size={20} /></button>
            </> : <button type="button" className="secondary-button" disabled={task.busy} onClick={() => save(true)}>保存并继续</button>}
            <button type="submit" className="primary-button" disabled={task.busy}>{task.busy ? '保存中…' : '保存账单'}</button>
          </footer>
        </form>
      </Sheet>
      <DialogPresence>{panel === 'all-categories' && <CategoryPicker key="all-categories" categories={categories} selected={selected} choose={chooseCategory} close={() => setPanel(undefined)} />}</DialogPresence>
      <DialogPresence>{panel === 'category-settings' && <QuickCategorySettings key="category-settings" data={data} initialType={type} close={() => setPanel(undefined)} />}</DialogPresence>
      <DialogPresence>{panel === 'amounts' && <QuickAmountSettings key="amounts" amounts={data.settings.quickAmountsFen} close={() => setPanel(undefined)} />}</DialogPresence>
      <DialogPresence>{panel === 'template-settings' && !templateEditor && <Sheet key="template-settings" title="管理模板" close={() => setPanel(undefined)}>
        <div className="sheet-scroll"><TemplateList data={data} edit={setTemplateEditor} /></div>
        <footer className="sheet-footer"><button className="primary-button" type="button" onClick={() => setTemplateEditor('new')}><Icon name="plus" size={17} />新建模板</button></footer>
      </Sheet>}</DialogPresence>
      <DialogPresence>{templateEditor && <TemplateEditor key="template-editor" data={data} bookName={bookName} item={templateEditor === 'new' ? undefined : templateEditor}
        preset={{
          type, categoryId: selected, accountId: chosenAccount || data.settings.defaultAccountId,
          amountFen: parseAmount(amount) || undefined, note: note.trim(), tagIds,
          name: bill ? (note.trim() || category?.name)?.slice(0, 32) : undefined,
        }}
        close={() => setTemplateEditor(undefined)} notify={showFeedback} />}</DialogPresence>
      <DialogPresence>{bill && confirm && <Confirm key="bill-delete" title="删除这笔账单？"
        description={data.renewals.some(row => row.id === bill.id) ? '这笔扣款将从账单和统计中移除，续费确认记录会保留。' : '这笔账单将从明细和统计中移除。'}
        actionLabel="删除账单" close={() => setConfirm(false)}
        action={async () => {
          const change = await repository.deleteBills([bill.id])
          close()
          notify('账单已删除', change?.id)
        }} />}</DialogPresence>
    </>
  )
}
