import { BillImagePreview } from './BillImagePreview'
import { StoredImage } from './StoredImage'
import { m } from 'motion/react'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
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

export const LedgerDays = memo(function LedgerDays({ emptyDate, bills, data, today, editBill, actions }: {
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
        entrances={entrances} gearMarks={gearMarks} actions={swipeActions} openId={date === openDate ? openId : undefined} />)}
    <DialogPresence>{previewId && <BillImagePreview imageId={previewId} close={() => preview(undefined)} />}</DialogPresence>
  </div>
})

const BillDay = memo(function BillDay({ date, bills, categories, editBill, today, entrances, gearMarks, actions, openId }: {
  date: string; bills: Bill[]; categories: ReadonlyMap<string, Snapshot['categories'][number]>; editBill: (bill: Bill) => void; today: string
  entrances: ReadonlyMap<string, number>
  gearMarks: ReadonlyMap<string, BillMark>
  actions: SwipeActions; openId?: string
}) {
  const { reduced } = useAnimationPreference()
  const privacy = usePrivacyMode()
  const day = summarize(bills)
  const [monthDay, weekday] = date === today
    ? [shortDate(date), '今天']
    : dayLabel(date, true).replace('星期', '周').split(' ')
  return <section className="card bill-day" data-today={date === today || undefined} data-empty={!bills.length || undefined}>
    <header>
      <h3>
        <span className="bill-day-date">{monthDay} <small>{weekday}</small></span>
      </h3>
      <div className="bill-day-totals">
        {date <= today && !bills.length && <button type="button" onClick={() => actions.add(date)}>记一笔</button>}
        {day.income > 0n && <span><b>收入</b> {privacy ? '••••' : compactMoney(day.income)}</span>}
        {day.expense > 0n && <span><b>支出</b> {privacy ? '••••' : compactMoney(day.expense)}</span>}
      </div>
      {date <= today && bills.length > 0 && <button className="bill-day-add" type="button" aria-label={'补记 ' + dayLabel(date) + ' 账单'}
        onClick={() => actions.add(date)}><Icon name="plus" size={18} /></button>}
    </header>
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
  const [drag, setDrag] = useState<number>()
  const pointer = useRef<{ id: number; x: number; y: number; offset: number; shift: number; locked: boolean }>(undefined)
  const suppress = useRef(false)
  const shift = drag ?? (open ? -actionWidth : 0)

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
      actions.setOpen(bill.id)
      if (!open) triggerFeedback('select')
    }
    start.shift = Math.min(0, Math.max(-actionWidth, start.offset + dx))
    setDrag(start.shift)
  }
  function finish(event: PointerEvent<HTMLDivElement>) {
    const start = pointer.current
    pointer.current = undefined
    setDrag(undefined)
    if (start?.locked) actions.setOpen(event.type === 'pointerup' && start.shift <= -actionWidth / 3 ? bill.id : undefined)
  }
  const imageId = bill.imageId
  function activate(action: () => void) {
    if (open) actions.setOpen(undefined)
    else action()
  }

  return <m.div className="ledger-swipe" data-bill-id={bill.id} data-swipe-open={open ? '' : undefined}
    data-bill-highlight={actions.highlight === bill.id ? '' : undefined}
    initial={index === undefined || actions.highlight === bill.id ? false : { opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }}
    transition={{ duration: motionTime.row, delay: (index ?? 0) * .017 }}>
    <div className="ledger-swipe-actions" inert={!open}>
      <button type="button" disabled={actions.busy} aria-label={'再记一笔 ' + title}
        onClick={() => { actions.setOpen(undefined); actions.repeat(bill) }}>
        <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 17V2h13M7 6h14v16l-3.5-2-3.5 2-3.5-2L7 22Z" />
          <path d="M10.5 13h7M14 9.5v7" />
        </svg>
      </button>
      <button type="button" disabled={actions.busy} aria-label={'删除账单 ' + title}
        onClick={() => { actions.setOpen(undefined); actions.remove(bill) }}><Icon name="delete" size={21} /></button>
    </div>
    <div className="record-row ledger-swipe-face" data-type={bill.type} data-dragging={drag !== undefined ? '' : undefined}
      style={{ translate: `${shift}px 0` }}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return
        suppress.current = false
        pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY, offset: shift, shift, locked: false }
      }} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish}
      onClickCapture={event => { if (suppress.current) { event.stopPropagation(); suppress.current = false } }}>
      <span className="ledger-row-category" aria-hidden="true">
        {isRecordIcon(itemIcon) ? <IconBadge appearance={{ icon: itemIcon }} /> : <CategoryBadge category={category} type={bill.type} />}
      </span>
      <button className="ledger-row-main" type="button" aria-label={'编辑 ' + title + (mark ? '，' + billMarks[mark].label : '')}
        onClick={() => activate(() => editBill(bill))}>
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
