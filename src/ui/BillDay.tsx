import { BillImagePreview } from './BillImagePreview'
import { StoredImage } from './StoredImage'
import { m } from 'motion/react'
import { memo, startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent, ReactNode } from 'react'
import { compactMoney, dayLabel, shortDate, summarize } from '../data/format'
import { billTypeLabels, itemOf } from '../data/model'
import type { Bill, BookData } from '../data/model'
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

const windowThreshold = 48
const overscanPx = 760
const scrollStepPx = 200
// 首行 51px，后续每行多一条 1px 分隔线。组内固定高度包含日期、留白和边框。
const rowHeight = 52
const dayOverhead = 61
const dayGap = 11
type Measurements = { day?: number; average?: number; rows: number[] }

export type LedgerActions = {
  add: (date: string) => void; editAmount: (bill: Bill) => void
  repeat: (bill: Bill) => void; remove: (bill: Bill) => void; busy: boolean
}

type SwipeActions = LedgerActions & {
  preview: (imageId: string) => void
  setOpen: (id?: string) => void
}

export const LedgerDays = memo(function LedgerDays({ skipEntrance, emptyDate, reminderButton, children, bills, data, today, editBill, actions, highlightId }: {
  reminderButton?: ReactNode; children?: ReactNode
  skipEntrance?: boolean
  emptyDate?: string; bills: Bill[]; data: BookData; today: string; editBill: (bill: Bill) => void; actions: LedgerActions
  highlightId?: string
}) {
  const [previewId, preview] = useState<string>()
  const [openId, setOpen] = useState<string>()
  const containerRef = useRef<HTMLDivElement>(null)
  const [viewport, setViewport] = useState(() => ({
    top: typeof window !== 'undefined' ? window.scrollY : 0,
    height: typeof window !== 'undefined' ? window.innerHeight : 844,
    containerTop: 280,
  }))
  const lastScroll = useRef(viewport.top)
  const refreshHeight = useCallback(() => setViewport(cur => ({ ...cur })), [])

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

  const [entrances] = useState(() => new Map(skipEntrance || highlightId ? [] : bills.slice(0, 8).map((bill, index) => [bill.id, index])))
  const gearMarks = useMemo(() => {
    const marks = new Map<string, BillMark>()
    for (const item of data.gear) {
      for (const id of item.purchaseBillIds ?? []) marks.set(id, 'purchase')
      if (item.soldBillId) marks.set(item.soldBillId, 'sale')
    }
    return marks
  }, [data.gear])
  const categories = useMemo(() => new Map(data.categories.map(row => [row.id, row])), [data.categories])
  // 仅在当天的记录变化时重建行高缓存并重新绑定 ResizeObserver。
  const previousDays = useRef(new Map<string, { date: string; records: Bill[]; heights: Measurements }>())
  const days = useMemo(() => {
    const groups = new Map<string, Bill[]>()
    if (!bills.length && emptyDate) groups.set(emptyDate, [])
    for (const bill of bills) {
      const day = groups.get(bill.date)
      if (day) day.push(bill)
      else groups.set(bill.date, [bill])
    }
    return [...groups].map(([date, records]) => {
      const previous = previousDays.current.get(date)
      if (previous && previous.records.length === records.length && records.every((row, i) => previous.records[i] === row)) {
        return previous
      }
      return { date, records, heights: { rows: [] } as Measurements }
    })
  }, [bills, emptyDate])
  useLayoutEffect(() => {
    previousDays.current = new Map(days.map(day => [day.date, day]))
  }, [days])

  const shouldWindow = bills.length > windowThreshold
  const swipeActions = useMemo(() => ({ ...actions, setOpen, preview }), [actions])
  const openDate = openId && bills.find(row => row.id === openId)?.date
  const highlightDate = highlightId && bills.find(row => row.id === highlightId)?.date

  useLayoutEffect(() => {
    const el = containerRef.current
    if (!shouldWindow || !el) return
    const measure = () => {
      if (el.closest('[hidden]')) return
      const top = window.scrollY
      lastScroll.current = top
      const height = window.innerHeight
      const containerTop = el.getBoundingClientRect().top + top
      setViewport(cur => cur.top === top && cur.height === height && Math.abs(cur.containerTop - containerTop) < 2
        ? cur : { top, height, containerTop })
    }
    const onScroll = () => {
      const top = window.scrollY
      if (Math.abs(top - lastScroll.current) < scrollStepPx || el.closest('[hidden]')) return
      lastScroll.current = top
      startTransition(() => setViewport(cur => ({ ...cur, top })))
    }
    measure()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', measure)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', measure)
    }
  }, [shouldWindow])

  // 开屏覆盖期间不能滚动，先准备首屏，揭幕后再恢复完整的滚动缓冲区。
  const overscan = skipEntrance ? 2 * rowHeight : overscanPx
  const minY = viewport.top - viewport.containerTop - overscan
  const maxY = viewport.top - viewport.containerTop + viewport.height + overscan
  let offset = 0
  return <div ref={containerRef} className="ledger-days" aria-label="流水明细">
    {days.map(({ date, records, heights }) => {
      const top = offset
      const highlighted = date === highlightDate
      const opened = date === openDate
      let first = 0
      let end = records.length
      let paddingTop = 0
      let paddingBottom = 0
      let height = heights.day ?? dayOverhead + records.length * rowHeight
      if (records.length > windowThreshold) {
        // 单日大量流水只挂载视口附近的行。两行备注按实际高度占位。
        const estimate = heights.average ?? rowHeight
        let y = dayOverhead
        const target = highlighted ? highlightId : opened ? openId : undefined
        for (let i = 0; i < records.length; i++) {
          const h = heights.rows[i] ?? estimate
          if (top + y + h < minY) { first++; paddingTop += h }
          if (top + y > maxY) { end--; paddingBottom += h }
          y += h
        }
        height = y
        if (target) {
          const index = records.findIndex(row => row.id === target)
          if (index < first || index >= end) {
            const radius = Math.ceil(viewport.height / rowHeight)
            first = Math.max(0, index - radius)
            end = Math.min(records.length, index + radius + 1)
            paddingTop = paddingBottom = 0
            for (let i = 0; i < first; i++) paddingTop += heights.rows[i] ?? estimate
            for (let i = end; i < records.length; i++) paddingBottom += heights.rows[i] ?? estimate
          }
        }
      }
      offset += height + dayGap
      if (shouldWindow && !highlighted && !opened && (top + height < minY || top > maxY)) {
        return <div className="bill-day" key={date} style={{ height }} aria-hidden="true" />
      }
      return <BillDay key={date} date={date} bills={records} first={first} end={end}
        heights={shouldWindow ? heights : undefined} refreshHeight={refreshHeight} paddingTop={paddingTop} paddingBottom={paddingBottom}
        categories={categories} today={today} editBill={editBill}
        entrances={entrances} gearMarks={gearMarks} actions={swipeActions}
        openId={opened ? openId : undefined} highlightId={highlighted ? highlightId : undefined}
        reminderButton={reminderButton}>{children}</BillDay>
    })}
    <DialogPresence>{previewId && <BillImagePreview imageId={previewId} close={() => preview(undefined)} />}</DialogPresence>
  </div>
})

const BillDay = memo(function BillDay({ date, reminderButton, children, bills, categories, editBill, today, entrances, gearMarks, actions, openId, highlightId, first, end, heights, refreshHeight, paddingTop, paddingBottom }: {
  reminderButton?: ReactNode; children?: ReactNode
  date: string; bills: Bill[]; categories: ReadonlyMap<string, BookData['categories'][number]>; editBill: (bill: Bill) => void; today: string
  entrances: ReadonlyMap<string, number>
  gearMarks: ReadonlyMap<string, BillMark>
  actions: SwipeActions; openId?: string; highlightId?: string
  first: number; end: number; heights?: Measurements; refreshHeight: () => void; paddingTop: number; paddingBottom: number
}) {
  const { reduced } = useAnimationPreference()
  const privacy = usePrivacyMode()
  const section = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const el = section.current
    if (!heights || !el) return
    const rows = bills.length > windowThreshold ? [...el.querySelectorAll('.ledger-swipe-face')] : []
    const observer = new ResizeObserver(entries => {
      for (const entry of entries) {
        const height = entry.borderBoxSize[0].blockSize
        if (!height) continue
        if (entry.target === el) heights.day = height
        else heights.rows[first + rows.indexOf(entry.target)] = height + 1
      }
      if (!heights.average && rows.length && heights.rows[first]) {
        const measured = heights.rows.slice(first, end)
        heights.average = measured.reduce((sum, value) => sum + value, 0) / measured.length
        if (heights.average !== rowHeight) refreshHeight()
      }
    })
    if (rows.length) rows.forEach(row => observer.observe(row))
    else observer.observe(el)
    return () => observer.disconnect()
  }, [heights, bills, first, end, refreshHeight])
  const day = useMemo(() => summarize(bills), [bills])
  const showTotals = !reminderButton || bills.length > 1
  const income = privacy ? '••••' : compactMoney(day.income)
  const expense = privacy ? '••••' : compactMoney(day.expense)
  const [monthDay, weekday] = date === today
    ? [shortDate(date), '今天']
    : dayLabel(date, true).replace('星期', '周').split(' ')
  return <section ref={section} className="card bill-day" data-today={date === today || undefined} data-large={showTotals && Math.max(income.length, expense.length) > 10 || undefined}>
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
    {!!bills.length && <div className="bill-day-rows"
      style={{ paddingTop, paddingBottom }}>
      {bills.slice(first, end).map(bill => {
        const category = categories.get(bill.categoryId)
        const name = category?.name ?? billTypeLabels[bill.type]
        const item = itemOf(category, bill.itemId)
        const project = item?.name
        const description = [bill.note || project ? name : '', bill.note && project].filter(Boolean).join(' · ')
        const index = reduced ? undefined : entrances.get(bill.id)
        return <LedgerBillRow key={bill.id} bill={bill} open={openId === bill.id}
          highlighted={highlightId === bill.id}
          actions={actions} category={category} itemIcon={item?.icon} title={bill.note || project || name}
          mark={bill.source === 'subscription' ? 'subscription' : gearMarks.get(bill.id)}
          description={description} privacy={privacy} index={index} editBill={editBill} />
      })}
    </div>}
  </section>
})

const actionWidth = 110

const LedgerBillRow = memo(function LedgerBillRow({ bill, open, highlighted, actions, category, itemIcon, title, mark, description, privacy, index, editBill }: {
  bill: Bill; open: boolean; highlighted: boolean; actions: SwipeActions; category: BookData['categories'][number] | undefined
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

  const content = <>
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
  </>

  if (index === undefined) {
    return <div className="ledger-swipe" data-bill-id={bill.id} data-swipe-open={open ? '' : undefined}
      data-dragging={dragging ? '' : undefined}
      data-bill-highlight={highlighted ? '' : undefined}>
      {content}
    </div>
  }

  return <m.div className="ledger-swipe" data-bill-id={bill.id} data-swipe-open={open ? '' : undefined}
    data-dragging={dragging ? '' : undefined} data-bill-highlight={highlighted ? '' : undefined}
    initial={highlighted ? false : { opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }}
    transition={{ duration: motionTime.row, delay: index * .017 }}>
    {content}
  </m.div>
})
