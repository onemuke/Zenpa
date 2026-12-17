import { BillImagePreview } from './BillImagePreview'
import { StoredImage } from './StoredImage'
import { m } from 'motion/react'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent, ReactNode } from 'react'
import { compactMoney, dayLabel, shortDate, summarize } from '../data/format'
import { billTypeLabels, itemOf } from '../data/model'
import type { Bill, Snapshot } from '../data/model'
import { isRecordIcon } from '../data/icon-catalog'
import { CategoryBadge, Icon, IconBadge } from './icons'
import { DialogPresence, motionTime, useAnimationPreference } from './animation'
import { usePrivacyMode } from '../native/preferences'
import { triggerFeedback } from '../native/feedback'
import gearIcon from '../assets/nav/gear.svg'
import contractIcon from '../assets/nav/subscriptions.svg'

const billMarks = {
  subscription: { icon: contractIcon, label: '契约扣款' },
  purchase: { icon: gearIcon, label: '装备买入' },
  sale: { icon: gearIcon, label: '装备出售' },
}
type BillMark = keyof typeof billMarks

export type LedgerActions = {
  add: (date: string) => void; editAmount: (bill: Bill) => void
  repeat: (bill: Bill) => void; remove: (bill: Bill) => void; busy: boolean
  highlight?: string
}

type SwipeActions = LedgerActions & {
  preview: (imageId: string) => void
  setOpen: (id?: string) => void
}

export const LedgerDays = memo(function LedgerDays({ emptyDate, reminderButton, children, bills, data, today, editBill, actions }: {
  reminderButton?: ReactNode; children?: ReactNode
  emptyDate?: string; bills: Bill[]; data: Snapshot; today: string; editBill: (bill: Bill) => void; actions: LedgerActions
}) {
  const [previewId, preview] = useState<string>()
  const [openId, setOpen] = useState<string>()
  useEffect(() => {
    if (!openId) return
    const close = () => setOpen(undefined)
    const outside = (event: globalThis.PointerEvent) => {
      if (event.target instanceof Element && !event.target.closest('[data-swipe-open]')) close()
    }
    window.addEventListener('scroll', close, { passive: true })
    document.addEventListener('pointerdown', outside)
    return () => { window.removeEventListener('scroll', close); document.removeEventListener('pointerdown', outside) }
  }, [openId])
  const [entrances] = useState(() => new Map(bills.slice(0, 8).map((bill, index) => [bill.id, index])))
  const gearMarks = useMemo(() => {
    const marks = new Map<string, BillMark>()
    for (const item of data.gear) {
      for (const id of item.purchaseBillIds ?? []) marks.set(id, 'purchase')
      if (item.soldBillId) marks.set(item.soldBillId, 'sale')
    }
    return marks
  }, [data.gear])
  const categories = useMemo(() => new Map(data.categories.map(row => [row.id, row])), [data.categories])
  const days = useMemo(() => {
    const groups = new Map<string, Bill[]>()
    if (!bills.length && emptyDate) groups.set(emptyDate, [])
    for (const bill of bills) {
      const day = groups.get(bill.date)
      if (day) day.push(bill)
      else groups.set(bill.date, [bill])
    }
    return [...groups]
  }, [bills, emptyDate])
  const swipeActions = useMemo(() => ({ ...actions, setOpen, preview }), [actions])
  const openDate = openId && bills.find(row => row.id === openId)?.date
  return <div className="ledger-days" aria-label="流水明细">
    {days.map(([date, records]) =>
      <BillDay key={date} date={date} bills={records} categories={categories} today={today} editBill={editBill}
        entrances={entrances} gearMarks={gearMarks} actions={swipeActions} openId={date === openDate ? openId : undefined}
        reminderButton={reminderButton}>{children}</BillDay>)}
    <DialogPresence>{previewId && <BillImagePreview imageId={previewId} close={() => preview(undefined)} />}</DialogPresence>
  </div>
})

const BillDay = memo(function BillDay({ date, reminderButton, children, bills, categories, editBill, today, entrances, gearMarks, actions, openId }: {
  reminderButton?: ReactNode; children?: ReactNode
  date: string; bills: Bill[]; categories: ReadonlyMap<string, Snapshot['categories'][number]>; editBill: (bill: Bill) => void; today: string
  entrances: ReadonlyMap<string, number>
  gearMarks: ReadonlyMap<string, BillMark>
  actions: SwipeActions; openId?: string
}) {
  const { reduced } = useAnimationPreference()
  const privacy = usePrivacyMode()
  const day = summarize(bills)
  const showTotals = !reminderButton || bills.length > 1
  const income = privacy ? '••••' : compactMoney(day.income)
  const expense = privacy ? '••••' : compactMoney(day.expense)
  const [monthDay, weekday] = date === today
    ? [shortDate(date), '今天']
    : dayLabel(date, true).replace('星期', '周').split(' ')
  return <section className="card bill-day" data-today={date === today || undefined} data-large={showTotals && Math.max(income.length, expense.length) > 10 || undefined}>
    <header>
      <h3>
        <span className="bill-day-date">{monthDay} <small>{weekday}</small></span>
      </h3>
      <div className="bill-day-totals">
        {date <= today && !bills.length && <button type="button" onClick={() => actions.add(date)}>记一笔</button>}
        {showTotals && day.income > 0n && <span><b>收<span>入</span></b> {income}</span>}
        {showTotals && day.expense > 0n && <span><b>支<span>出</span></b> {expense}</span>}
      </div>
      {reminderButton}
      {date <= today && bills.length > 0 && <button className="bill-day-add" type="button" aria-label={'补记 ' + dayLabel(date) + ' 账单'}
        onClick={() => actions.add(date)}><Icon name="plus" size={18} /></button>}
    </header>
    {children}
    {!!bills.length && <div className="bill-day-rows">
      {bills.map(bill => {
        const category = categories.get(bill.categoryId)
        const name = category?.name ?? billTypeLabels[bill.type]
        const item = itemOf(category, bill.itemId)
        const project = item?.name
        const description = [bill.note || project ? name : '', bill.note && project].filter(Boolean).join(' · ')
        const index = reduced ? undefined : entrances.get(bill.id)
        return <LedgerBillRow key={bill.id} bill={bill} open={openId === bill.id} actions={actions} category={category} itemIcon={item?.icon} title={bill.note || project || name}
          mark={bill.source === 'subscription' ? 'subscription' : gearMarks.get(bill.id)}
          description={description} privacy={privacy} index={index} editBill={editBill} />
      })}
    </div>}
  </section>
})

const actionWidth = 110

const LedgerBillRow = memo(function LedgerBillRow({ bill, open, actions, category, itemIcon, title, mark, description, privacy, index, editBill }: {
  bill: Bill; open: boolean; actions: SwipeActions; category: Snapshot['categories'][number] | undefined
  itemIcon?: string; title: string; mark?: BillMark; description: string; privacy: boolean; index?: number; editBill: (bill: Bill) => void
}) {
  const prefix = privacy ? '' : bill.type === 'income' ? '+¥' : '−¥'
  const amount = privacy ? '••••' : compactMoney(bill.amountFen).slice(1)
  const [dragging, setDragging] = useState(false)
  const pointer = useRef<{ id: number; x: number; y: number; offset: number; shift: number; locked: boolean }>(undefined)
  const suppress = useRef(false)
  const actionsRef = useRef<HTMLDivElement>(null)
  const dragShift = useRef(0)
  const shift = dragging ? dragShift.current : open ? -actionWidth : 0
  const progress = Math.min(1, Math.max(0, -shift / actionWidth))

  function move(event: PointerEvent<HTMLDivElement>) {
    const start = pointer.current
    if (!start || start.id !== event.pointerId) return
    const dx = event.clientX - start.x
    const dy = event.clientY - start.y
    if (!start.locked) {
      if (Math.abs(dy) > 12 && Math.abs(dy) >= Math.abs(dx)) { pointer.current = undefined; return }
      if (Math.abs(dx) <= 12 || Math.abs(dx) < Math.abs(dy) * 1.25 || (dx > 0 && !open)) return
      start.locked = true
      suppress.current = true
      event.currentTarget.setPointerCapture(event.pointerId)
      dragShift.current = start.shift
      setDragging(true)
      if (!open) triggerFeedback('select')
    }
    start.shift = Math.min(0, Math.max(-actionWidth, start.offset + dx))
    dragShift.current = start.shift
    event.currentTarget.style.translate = `${start.shift}px 0`
    actionsRef.current?.style.setProperty('--swipe-progress', String(-start.shift / actionWidth))
  }
  function finish(event: PointerEvent<HTMLDivElement>) {
    const start = pointer.current
    pointer.current = undefined
    if (!start?.locked) return
    setDragging(false)
    actions.setOpen(event.type === 'pointerup' && start.shift <= -actionWidth / 3 ? bill.id : undefined)
  }
  const imageId = bill.imageId
  function activate(action: () => void) {
    if (open) actions.setOpen(undefined)
    else action()
  }

  return <m.div className="ledger-swipe" data-bill-id={bill.id} data-swipe-open={open ? '' : undefined}
    data-dragging={dragging ? '' : undefined}
    data-bill-highlight={actions.highlight === bill.id ? '' : undefined}
    initial={index === undefined || actions.highlight === bill.id ? false : { opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }}
    transition={{ duration: motionTime.row, delay: (index ?? 0) * .017 }}>
    <div ref={actionsRef} className="ledger-swipe-actions" inert={!open}
      style={{ '--swipe-progress': progress } as CSSProperties}>
      <button type="button" disabled={actions.busy} aria-label={'再记一笔 ' + title}
        onClick={() => { actions.setOpen(undefined); actions.repeat(bill) }}>
        <span className="swipe-repeat-mark" aria-hidden="true"><span>+</span>1</span>
      </button>
      <button type="button" disabled={actions.busy} aria-label={'删除账单 ' + title}
        onClick={() => { actions.setOpen(undefined); actions.remove(bill) }}><Icon name="delete" size={21} /></button>
    </div>
    <div className="record-row ledger-swipe-face" data-type={bill.type} data-dragging={dragging ? '' : undefined}
      style={{ translate: `${shift}px 0` }}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return
        suppress.current = false
        const current = open ? -actionWidth : 0
        dragShift.current = current
        pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY, offset: current, shift: current, locked: false }
      }} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish}
      onClickCapture={event => { if (suppress.current) { event.stopPropagation(); suppress.current = false } }}>
      <button className="ledger-row-main" type="button" aria-label={'编辑 ' + title + (mark ? '，' + billMarks[mark].label : '')}
        onClick={() => activate(() => editBill(bill))}>
        <span className="ledger-row-category" aria-hidden="true">
          {isRecordIcon(itemIcon) ? <IconBadge appearance={{ icon: itemIcon }} /> : <CategoryBadge category={category} type={bill.type} />}
        </span>
        <span className="row-copy">
          <span className="ledger-row-title">
            <strong>{title}</strong>
            {mark && <img className="ledger-row-mark" data-mark={mark} src={billMarks[mark].icon} alt={billMarks[mark].label} />}
          </span>
          {description && <small>{description}</small>}
        </span>
      </button>
      {imageId && <button type="button" className="ledger-row-photo" aria-label={'查看图片 ' + title}
        onClick={() => activate(() => actions.preview(imageId))}>
        <StoredImage className="bill-thumbnail" imageId={imageId} alt="" draggable={false} />
      </button>}
      <button className={'row-money ' + bill.type} data-long={amount.length >= 12 || undefined} type="button" aria-label={'修改金额 ' + title + ' ' + prefix + amount}
        onClick={() => activate(() => actions.editAmount(bill))}>
        <bdi>{prefix && <span>{prefix}</span>}{amount}</bdi>
      </button>
    </div>
  </m.div>
})
