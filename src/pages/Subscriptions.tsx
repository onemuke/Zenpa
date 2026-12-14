import { memo, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, CSSProperties, PointerEvent } from 'react'
import { monthDates } from '../data/calendar'
import { MonthGrid } from '../ui/MonthGrid'
import { currencyDigits, dayLabel, daysBetween, daysInMonth, inputAmount, money, nextRenewal, parseAmount, shiftMonth, shortDate, toCnyFen, validDate } from '../data/format'
import { resolveIcon } from '../data/icon-catalog'
import type { IconAppearance, IconColor } from '../data/icon-catalog'
import { compressBillImage } from '../data/image'
import { currencies, periodLabels, periods, statusLabels, statuses } from '../data/model'
import type { Bill, Currency, Period, Snapshot, Subscription, SubscriptionStatus } from '../data/model'
import {
  annualizeSubscriptionFen, attentionNeeded, countdown, monthSubscriptionEvents, monthSubscriptionSummary,
  subscriptionAppearance, subscriptionPresetGroups, subscriptionPresets, subscriptionRank, upcomingTickets,
} from '../data/subscriptions'
import type { SubscriptionEvent, SubscriptionPreset, SubscriptionPresetGroup } from '../data/subscriptions'
import { triggerFeedback } from '../native/feedback'
import { requestZenpaNotifications } from '../native/notifications'
import { DialogPresence, useAnimationPreference } from '../ui/animation'
import { Confirm, Empty, Select, Sheet, useAction } from '../ui/controls'
import { AppearancePicker, Icon, IconBadge, RecordIcon } from '../ui/icons'
import { MonthPicker, P4HeroTitle, SwitchTabs } from '../ui/p4'
import { useRepository } from '../ui/RepositoryProvider'

const views = { overview: '总览', calendar: '日历' } as const
const cycleUnits: Record<Period, string> = { '30d': '30天', 1: '月', 3: '季度', 6: '半年', 12: '年' }
const twoDigits = (number: number) => String(number).padStart(2, '0')
const rankLabel = (rank: ReturnType<typeof subscriptionRank>) => 'RANK ' + (rank.isMax ? 'MAX' : rank.rank)
type BinderEntry = ReturnType<typeof upcomingTickets>[number] & ReturnType<typeof subscriptionRank>

function dueLabel(days: number) {
  return days === 0 ? '今日到期' : countdown(days)
}


export function Subscriptions({ data, today, jump, recorded, notify }: {
  data: Snapshot; today: string; jump: number; recorded: (bill: Bill) => void; notify: (text: string) => void
}) {
  const [view, setView] = useState<keyof typeof views | 'all'>('overview')
  const [edit, setEdit] = useState<Subscription | 'new' | null>(null)
  const [selectedId, setSelectedId] = useState('')
  const [payment, setPayment] = useState<Subscription | null>(null)
  const [filter, setFilter] = useState<SubscriptionStatus | 'all'>('all')
  const [query, setQuery] = useState('')
  const [ticketId, setTicketId] = useState('')
  const [month, setMonth] = useState(today.slice(0, 7))
  const [day, setDay] = useState<string | null>(null)
  const stage = useRef<HTMLElement>(null)
  const upcoming = useRef<HTMLElement>(null)

  const { subscriptions, renewals } = data
  const activeView = view === 'all' ? 'overview' : view
  const currentMonth = today.slice(0, 7)
  const tickets = useMemo(() => upcomingTickets(subscriptions, renewals, today)
    .map(ticket => ({ ...ticket, ...subscriptionRank(ticket.subscription, renewals, today) })), [subscriptions, renewals, today])
  const index = Math.max(0, tickets.findIndex(ticket => ticket.subscription.id === ticketId))
  const next = tickets[0]
  const nextAmount = next && money(next.amountFen)
  const upcomingTicketsForWeek = tickets.filter(ticket => ticket.daysUntil <= 7)
  const attention = tickets.find(({ subscription }) => attentionNeeded(subscription, renewals, today))
  const attentionId = attention?.subscription.id
  const targetDue = !!attention && attention.daysUntil <= 7
  const focusJump = useRef(0)
  useEffect(() => {
    if (!jump || focusJump.current === jump) return
    setView('overview')
    setTicketId(attentionId ?? '')
    const frame = requestAnimationFrame(() => {
      focusJump.current = jump
      const target = targetDue ? upcoming.current : stage.current
      target?.focus({ preventScroll: true })
      target?.scrollIntoView({ block: 'nearest' })
    })
    return () => cancelAnimationFrame(frame)
  }, [jump, attentionId, targetDue])

  const selected = subscriptions.find(item => item.id === selectedId)
  const open = (item: Subscription) => setSelectedId(item.id)
  const changeTicket = (target: number) => {
    const ticket = tickets[target]
    if (!ticket || target === index) return
    triggerFeedback('card')
    setTicketId(ticket.subscription.id)
  }

  const eventMonth = view === 'calendar' ? month : currentMonth
  const events = useMemo(() => monthSubscriptionEvents(subscriptions, renewals, eventMonth, today),
    [subscriptions, renewals, eventMonth, today])
  const summary = monthSubscriptionSummary(events)
  const monthlyAmount = money(summary.totalFen)
  const pendingAmount = money(summary.pendingFen)
  const paidThisMonth = new Set(events.filter(row => row.paid).map(row => row.subscription.id))
  const annualFen = tickets.reduce((sum, { subscription, amountFen }) => sum + annualizeSubscriptionFen(amountFen, subscription.period), 0)
  const annualCost = money(annualFen)
  const visible = view === 'all' ? subscriptions.filter(item => (filter === 'all' || item.status === filter)
    && item.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
    .sort((a, b) => a.nextRenewalDate.localeCompare(b.nextRenewalDate) || a.name.localeCompare(b.name, 'zh-CN')) : []

  return <div className="subscriptions-page" data-view={view}>
    <P4HeroTitle title="契约"><button className="primary-button p4-hero-action" type="button" onClick={() => setEdit('new')}>
      <Icon name="plus" size={19} />新增契约
    </button></P4HeroTitle>
    <SwitchTabs label="契约视角" options={views} value={activeView} onChange={key => {
      if (key !== view) triggerFeedback('select')
      setView(key)
      setDay(null)
    }} />

    {view === 'overview' && <>
      <section className="subscription-meter" aria-labelledby="subscription-month-title">
        <div className="subscription-meter-main">
          <div className="subscription-meter-labels">
            <h2 id="subscription-month-title" className="binder-heading">本月契约</h2>
            {summary.pendingFen > 0 ? <strong className="subscription-meter-stamp"
              style={{ '--pending-cost-width': pendingAmount.length * .64 + 2.4 } as CSSProperties}>待扣 {pendingAmount}</strong>
              : summary.totalCount > 0 && <strong className="subscription-meter-stamp" data-paid>已扣清</strong>}
          </div>
          <strong className="subscription-month-amount" style={{ '--month-cost-width': monthlyAmount.length * .67 } as CSSProperties}>{monthlyAmount}</strong>
        </div>
        <div className="subscription-meter-stats">
          <div><span>使用中</span><strong>{tickets.length} 项</strong></div>
          <div className="subscription-meter-annual">
            <span>折合年费</span><strong style={{ '--annual-cost-width': annualCost.length * .67 } as CSSProperties}>{annualCost}</strong>
          </div>
        </div>
      </section>

      <section className="subscription-binder" ref={stage} tabIndex={-1} aria-labelledby="subscription-binder-title">
        <div className="binder-section-heading">
          <h2 id="subscription-binder-title" className="binder-heading">我的契约</h2>
          {tickets.length > 1 && <div className="subscription-arrows">
            <button type="button" aria-label="上一张契约卡" disabled={index === 0}
              onClick={() => changeTicket(index - 1)}><Icon name="caret-left" size={18} /></button>
            <span aria-live="polite"><strong>{twoDigits(index + 1)}</strong> / {twoDigits(tickets.length)}</span>
            <button type="button" aria-label="下一张契约卡" disabled={index === tickets.length - 1}
              onClick={() => changeTicket(index + 1)}><Icon name="caret-right" size={18} /></button>
          </div>}
          <button type="button" className="binder-all" onClick={() => setView('all')}>全部 <Icon name="caret-right" size={15} /></button>
        </div>
        {tickets.length ? <BinderFan tickets={tickets} index={index} paidThisMonth={paidThisMonth} open={open} changeTicket={changeTicket} />
          : <Empty icon={<Icon name="repeat" />} title="还没有使用中的契约" />}
      </section>

      {!!upcomingTicketsForWeek.length && <section className="subscription-upcoming" ref={upcoming} tabIndex={-1} aria-label="待履约提醒">
        {upcomingTicketsForWeek.map(({ subscription, daysUntil, amountFen }) => <div className="subscription-due-card" key={subscription.id}>
          <button type="button" className="subscription-due-info" onClick={() => open(subscription)}>
            <span className="subscription-stamp" data-payment={daysUntil <= 0 ? 'due' : 'pending'}>{dueLabel(daysUntil)}</span>
            <strong>{subscription.name}</strong><span>{money(amountFen)}</span>
          </button>
          {daysUntil <= 3
            ? <button type="button" className="primary-button subscription-due-pay" onClick={() => setPayment(subscription)}>确认扣款</button>
            : <time dateTime={subscription.nextRenewalDate}>{subscription.nextRenewalDate.slice(5).replace('-', '/')}</time>}
        </div>)}
      </section>}
      {!upcomingTicketsForWeek.length && next && <button type="button" className="subscription-next"
        onClick={() => open(next.subscription)}>
        <span className="subscription-next-label">下一笔</span>
        <span className="subscription-next-copy">
          <span className="subscription-next-name">{next.subscription.name}</span>
          <time dateTime={next.subscription.nextRenewalDate}>{shortDate(next.subscription.nextRenewalDate)} · {countdown(next.daysUntil)}</time>
        </span>
        <strong data-long={nextAmount.length > 11}>{nextAmount}</strong>
        <Icon name="caret-right" size={16} />
      </button>}
    </>}

    {view === 'calendar' && <SubscriptionCalendar month={month} day={day} today={today} events={events} summary={summary}
      onMonth={value => {
        if (value !== month) triggerFeedback('card')
        setMonth(value)
        setDay(null)
      }} onDay={setDay} open={open} pay={setPayment} />}

    {view === 'all' && <>
      <div className="binder-section-heading">
        <h2 className="binder-heading">全部契约</h2>
        <button type="button" className="binder-all" onClick={() => setView('overview')}><Icon name="arrow-left" size={16} />返回总览</button>
      </div>
      <section className="card subscription-all-summary" aria-label="契约成本">
        <span>使用中 <strong>{tickets.length} 项</strong></span>
        <span>月均 <strong>{money(Math.round(annualFen / 12))}</strong></span>
        <span>折合年费 <strong>{annualCost}</strong></span>
      </section>
      <div className="subscription-filters">
        <label className="search-field"><Icon name="search" size={18} />
          <input type="search" aria-label="搜索契约" placeholder="搜索契约" value={query} onChange={event => setQuery(event.currentTarget.value)} /></label>
        <Select aria-label="契约状态" value={filter} onChange={event => setFilter(event.currentTarget.value as SubscriptionStatus | 'all')}>
          <option value="all">全部</option>
          {statuses.map(status => <option key={status} value={status}>{statusLabels[status]}</option>)}
        </Select>
      </div>
      {visible.length ? <div className="subscription-tickets">
        {visible.map(item => <TicketRow key={item.id} item={item} open={open} amountFen={toCnyFen(item.amountMinor, item.currency)}
          subtitle={[statusLabels[item.status], periodLabels[item.period]].join(' · ')} />)}
      </div> : <Empty icon={<Icon name="repeat" />} title={subscriptions.length ? '没有匹配的契约' : '还没有使用中的契约'} />}
    </>}

    <DialogPresence>{selected && !edit && <SubscriptionDetail key="subscription-detail" item={selected} data={data} today={today}
      close={() => setSelectedId('')} edit={() => setEdit(selected)} recorded={recorded} />}</DialogPresence>
    <DialogPresence>{edit && <SubscriptionEditor key={edit === 'new' ? 'new-contract' : edit.id} item={edit === 'new' ? undefined : edit} data={data} today={today}
      close={() => setEdit(null)} saved={item => {
        setEdit(null)
        setFilter('all')
        setTicketId(item.id)
        open(item)
        if (item.status === 'active') void requestZenpaNotifications(notify)
      }} />}</DialogPresence>
    <DialogPresence>{payment && <PaymentEditor key="quick-payment" item={payment} today={today}
      allowEarly={payment.nextRenewalDate > today} close={() => setPayment(null)}
      recorded={bill => { setPayment(null); recorded(bill) }} />}</DialogPresence>
  </div>
}

function SubscriptionCalendar({ month, day, today, events, summary, onMonth, onDay, open, pay }: {
  month: string; day: string | null; today: string; events: SubscriptionEvent[]
  summary: ReturnType<typeof monthSubscriptionSummary>; onMonth: (month: string) => void; onDay: (date: string | null) => void
  open: (item: Subscription) => void; pay: (item: Subscription) => void
}) {
  const dayEvents = new Map<string, SubscriptionEvent[]>()
  for (const event of events) {
    const rows = dayEvents.get(event.date)
    if (rows) rows.push(event)
    else dayEvents.set(event.date, [event])
  }
  const rows = day ? dayEvents.get(day) ?? [] : events
  const totals = day ? monthSubscriptionSummary(rows) : summary
  const monthTotal = money(summary.totalFen)
  const monthStatus = !summary.pendingCount ? '已扣清' : summary.paidCount ? '待扣 ' + money(summary.pendingFen) : '全部待扣'
  const period = day ? shortDate(day) : month === today.slice(0, 7) ? '本月' : Number(month.slice(5)) + '月'
  return <>
    <section className="card subscription-calendar" aria-label="契约日历">
      <div className="subscription-calendar-header" data-wide={monthTotal.length > 11 || undefined}>
        <MonthPicker month={month} onMonth={onMonth} />
        <div className="subscription-month-total">
          <strong style={{ '--month-cost-width': monthTotal.length * .67 } as CSSProperties}>{monthTotal}</strong>
          {summary.totalCount > 0 && <span>{monthStatus}</span>}
        </div>
      </div>
      <MonthGrid calendar={monthDates(month)} today={today} selected={day} onSelect={date => onDay(date === day ? null : date)}
        cell={({ date }) => {
          const due = dayEvents.get(date)
          if (!due) return { label: '' }
          const pending = due.find(row => !row.paid)
          const featured = pending ?? due[0]
          return {
            label: '，' + due.length + ' 笔，' + (pending ? '有待扣' : '已扣清'),
            payment: pending ? 'pending' : 'paid',
            badge: <Icon name={pending ? 'bell' : 'check'} active={!!pending} size={12} />,
            content: <><SubscriptionBadge appearance={featured.subscription} size={22} />{due.length > 1 && <sup>{due.length}</sup>}</>,
          }
        }} />
    </section>
    <section className="subscription-calendar-list">
      <div className="binder-section-heading">
        <h2 className="binder-heading" aria-live="polite">{period}契约
          {totals.totalCount > 0 && <small>{totals.totalCount} 笔</small>}
        </h2>
        {day ? <button className="binder-all" type="button" onClick={() => onDay(null)}>
          <Icon name="arrow-left" size={16} />查看整月
        </button> : totals.paidCount > 0 && totals.pendingCount > 0 && <strong>已扣 {money(totals.paidFen)}</strong>}
      </div>
      {day && rows.length > 1 && <p className="subscription-list-caption">
        {totals.paidCount > 0 && <span>已扣 {money(totals.paidFen)}</span>}
        {totals.pendingCount > 0 && <span>待扣 {money(totals.pendingFen)}</span>}
      </p>}
      {rows.length ? <div className="subscription-tickets" key={day ?? month}>
        {rows.map(event => <TicketRow key={event.id} item={event.subscription} subtitle={dayLabel(event.date)}
          amountFen={event.amountFen} paid={event.paid} open={open}
          pay={!event.paid && event.date <= today && event.date === event.subscription.nextRenewalDate ? pay : undefined} />)}
      </div> : <Empty icon={<Icon name="calendar" />} title={day ? '当天没有契约扣款' : '本月没有契约扣款'} />}
    </section>
  </>
}

function BinderFan({ tickets, index, paidThisMonth, open, changeTicket }: {
  tickets: BinderEntry[]; index: number; paidThisMonth: Set<string>
  open: (item: Subscription) => void; changeTicket: (index: number) => void
}) {
  const pointer = useRef<{ id: number; x: number; y: number; at: number; horizontal: boolean }>(undefined)
  const suppressClick = useRef(false)
  const [dragX, setDragX] = useState<number>()
  const { reduced } = useAnimationPreference()

  function move(event: PointerEvent<HTMLDivElement>) {
    const start = pointer.current
    if (!start || event.pointerId !== start.id) return
    const dx = event.clientX - start.x
    const dy = event.clientY - start.y
    if (!start.horizontal) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) <= 8) return
      if (Math.abs(dx) <= Math.abs(dy) * 1.15) { pointer.current = undefined; return }
      start.horizontal = true
      suppressClick.current = true
      event.currentTarget.setPointerCapture(event.pointerId)
    }
    setDragX(tickets[index + (dx < 0 ? 1 : -1)] ? dx : dx * .28)
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    const start = pointer.current
    if (!start || event.pointerId !== start.id) return
    pointer.current = undefined
    setDragX(undefined)
    if (event.type !== 'pointerup' || !start.horizontal) return
    const dx = event.clientX - start.x
    const distance = Math.abs(dx)
    if (distance > 56 || (distance >= 24 && distance / Math.max(1, event.timeStamp - start.at) > .5)) {
      changeTicket(index + (dx < 0 ? 1 : -1))
    }
  }

  return (
    <div className="subscription-fan" data-dragging={dragX !== undefined || undefined}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return
        suppressClick.current = false
        pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY, at: event.timeStamp, horizontal: false }
      }}
      onPointerMove={move} onPointerUp={finish} onPointerCancel={finish}
      onLostPointerCapture={event => { if (event.target === event.currentTarget) finish(event) }}
      onPointerLeave={() => { if (!pointer.current?.horizontal) pointer.current = undefined }}
      onClickCapture={event => {
        if (suppressClick.current && event.detail !== 0) {
          suppressClick.current = false
          event.stopPropagation()
        }
      }}>
      {tickets.slice(Math.max(0, index - 1), index + 2).map((ticket, offset) => {
        const number = Math.max(0, index - 1) + offset
        const slot = number - index
        const drag = dragX ?? 0
        const approaching = slot !== 0 && drag * slot < 0
        const turn = Math.max(-8, Math.min(8, drag * .035))
        const lean = reduced ? 0 : Math.max(-1, Math.min(1, drag / 115))
        const style = {
          '--slot': slot, '--drag': (slot === 0 ? drag : drag * .32) + 'px',
          '--tilt': (slot === 0 ? -2 + (reduced ? 0 : turn) : slot * 9 + (reduced ? 0 : turn * .25)) + 'deg',
          '--card-scale': slot === 0 ? 1 - Math.abs(lean) * .05 : .78 + (approaching ? Math.abs(lean) * .13 : 0),
          '--card-yaw': (slot === 0 ? -lean * 15 : slot * -12 - lean * 8) + 'deg',
          '--card-glint': lean * 56 + '%',
        } as CSSProperties
        const name = ticket.subscription.name
        return <button type="button" key={ticket.subscription.id} className="subscription-ticket" data-slot={slot} data-tier={ticket.tier}
          style={style} aria-label={slot ? '翻到 ' + name : '查看 ' + name + ' 契约详情'}
          onClick={() => slot ? changeTicket(number) : open(ticket.subscription)}>
          <BinderCard ticket={ticket} number={number + 1} paid={paidThisMonth.has(ticket.subscription.id)} />
        </button>
      })}
    </div>
  )
}

const BinderCard = memo(function BinderCard({ ticket, number, paid }: { ticket: BinderEntry; number: number; paid: boolean }) {
  const { subscription, amountFen, daysUntil, due } = ticket
  const { id, palette } = resolveIcon(subscription, 'repeat')
  const price = money(amountFen)
  const payment = due ? 'due' : paid ? 'paid' : 'pending'
  const status = payment === 'paid' ? '已扣' : dueLabel(daysUntil)
  const renewal = subscription.period === '30d' ? '每30天 · ' + shortDate(subscription.nextRenewalDate) + '续费'
    : (subscription.period === 1 ? '每月' + subscription.renewalDay + '日续费' : shortDate(subscription.nextRenewalDate) + '续费')
      + (payment === 'paid' ? ' · ' + dueLabel(daysUntil) : '')
  return <>
    <span className="binder-tags"><span>NO.{twoDigits(number)}</span>
      <span className="binder-rank">{rankLabel(ticket)}</span>
    </span>
    <span className="binder-art" style={{ '--art-tint': palette.tint, '--art-accent': palette.chart, '--art-ink': palette.ink } as CSSProperties}>
      {subscription.imageData ? <img className="binder-cover" src={subscription.imageData} alt="" draggable={false} /> : <>
        <span className="binder-watermark" aria-hidden="true"><RecordIcon name={id} size={144} /></span>
        <span className="binder-emblem"><RecordIcon name={id} size={96} /></span>
      </>}
      <span className="subscription-stamp" data-payment={payment}>{status}</span>
    </span>
    <span className="binder-name">{subscription.name}</span>
    <span className="binder-price"><strong style={{ '--binder-price-width': price.length * .67 } as CSSProperties}>{price}</strong>
      <span>/{cycleUnits[subscription.period]}</span>
      {price.length + cycleUnits[subscription.period].length <= 10 && <span className="binder-seal" aria-hidden="true" />}
    </span>
    <span className="binder-renewal"><Icon name="calendar-clock" size={13} />{renewal}</span>
    <span className="binder-glint" aria-hidden="true" />
  </>
})

function SubscriptionBadge({ appearance, size }: { appearance: IconAppearance & { imageData?: string }; size?: number }) {
  return appearance.imageData
    ? <img className="subscription-cover-thumb" src={appearance.imageData} alt="" draggable={false} />
    : <IconBadge appearance={appearance} fallback="repeat" size={size} />
}

function TicketRow({ item, subtitle, amountFen, paid, open, pay }: {
  item: Subscription; subtitle: string; amountFen: number; paid?: boolean
  open: (item: Subscription) => void; pay?: (item: Subscription) => void
}) {
  const amount = money(amountFen)
  return <div className="subscription-row">
    <button className="subscription-row-main" type="button" onClick={() => open(item)}>
      <span className="subscription-row-info"><SubscriptionBadge appearance={item} />
        <span><strong>{item.name}</strong><small>{subtitle}</small></span>
        {paid !== undefined && <span className="subscription-stamp" data-payment={paid ? 'paid' : 'pending'}>{paid ? '已扣' : '待扣'}</span>}
      </span>
      <span className="subscription-row-price"><strong data-long={amount.length > 11}>{amount}</strong>
        {item.currency !== 'CNY' && <small>{money(item.amountMinor, item.currency)}</small>}
      </span>
    </button>
    {pay && <button type="button" className="subscription-row-pay" onClick={() => pay(item)}>确认扣款</button>}
  </div>
}

const reminderOptions = [0, 1, 3, 7] as const

function defaultNextRenewal(today: string, period: Period) {
  return nextRenewal(today, period, Number(today.slice(8)))
}

function nextMonthlyDate(today: string, dayOfMonth: number) {
  const thisMonth = today.slice(0, 7)
  const clamp = (month: string) => `${month}-${twoDigits(Math.min(dayOfMonth, daysInMonth(month)))}`
  const current = clamp(thisMonth)
  return current > today ? current : clamp(shiftMonth(thisMonth, 1))
}

function presetPriceTag(preset: SubscriptionPreset) {
  if (preset.amountMinor === undefined) return ''
  return money(preset.amountMinor, preset.currency).replace(/\.00$/, '')
}

function SubscriptionEditor({ item, data, today, close, saved }: {
  item?: Subscription; data: Snapshot; today: string; close: () => void
  saved: (item: Subscription) => void
}) {
  const repository = useRepository()
  const categories = data.categories.filter(row => row.type === 'expense')
  const defaultCategoryId = categories.find(row => row.name === '订阅服务')?.id ?? categories[0]?.id ?? ''
  const [name, setName] = useState(item?.name ?? '')
  const [presetGroup, setPresetGroup] = useState<SubscriptionPresetGroup>('common')
  const [customAppearance, setCustomAppearance] = useState<{ icon: string; color?: IconColor }>()
  const [pickingAppearance, setPickingAppearance] = useState(false)
  const [imageData, setImageData] = useState(item?.imageData)
  const [coverDragging, setCoverDragging] = useState(false)
  const [currency, setCurrency] = useState<Currency>(item?.currency ?? 'CNY')
  const [amount, setAmount] = useState(item ? inputAmount(item.amountMinor, currencyDigits(item.currency)).replace(/\.00$/, '') : '')
  const [period, setPeriod] = useState<Period>(item?.period ?? 1)
  const [startedAt, setStartedAt] = useState(item ? item.startedAt ?? '' : today)
  const [nextRenewalDate, setRenewal] = useState(() => item?.nextRenewalDate ?? defaultNextRenewal(today, 1))
  const [manualRenewal, setManualRenewal] = useState(!!item)
  const [categoryId, setCategory] = useState(item?.categoryId ?? defaultCategoryId)
  const accountId = item?.accountId ?? (data.accounts.find(row => !row.disabled && row.id === data.settings.defaultAccountId)?.id
    ?? data.accounts.find(row => !row.disabled)?.id ?? '')
  const [reminder, setReminder] = useState(item?.reminderDays ?? 3)
  const [note, setNote] = useState(item?.note ?? '')
  const amountInput = useRef<HTMLInputElement>(null)
  const task = useAction()
  const imageTask = useAction()
  const appearance = customAppearance ?? item ?? subscriptionAppearance(name)
  const parsedAmount = parseAmount(amount, currencyDigits(currency))
  const cnyFen = parsedAmount ? toCnyFen(parsedAmount, currency) : 0
  const reminderLabel = reminder === 0 ? '当天提醒' : `提前${reminder}天`
  const categoryName = categories.find(row => row.id === categoryId)?.name
  const optionsSummary = [
    categoryName,
    reminderLabel,
    startedAt && startedAt !== today ? startedAt.slice(0, 7).replace('-', '/') + '起' : '',
    note.trim(),
  ].filter(Boolean).join(' · ')
  const reminderChoices = reminderOptions.includes(reminder as typeof reminderOptions[number])
    ? [...reminderOptions] : [...reminderOptions, reminder].sort((a, b) => a - b)
  const isMonthly = period === 1
  const monthlyDay = validDate(nextRenewalDate) ? Number(nextRenewalDate.slice(8)) : Number(today.slice(8))
  const isLoanLike = /贷|分期|房租/.test(name)

  const trimmedName = name.trim().toLowerCase()
  const matchedPresets = !item && trimmedName && !subscriptionPresets.some(row => row.name.toLowerCase() === trimmedName)
    ? subscriptionPresets.filter(row => row.name.toLowerCase().includes(trimmedName))
    : []
  const visiblePresets = matchedPresets.length
    ? matchedPresets
    : subscriptionPresets.filter(row => presetGroup === 'common' ? row.common : row.group === presetGroup)

  function selectPeriod(value: Period) {
    if (value !== period) triggerFeedback('key')
    setPeriod(value)
    if (!manualRenewal) setRenewal(defaultNextRenewal(today, value))
  }

  function selectMonthlyDay(day: number) {
    triggerFeedback('key')
    setRenewal(nextMonthlyDate(today, day))
    setManualRenewal(true)
  }

  function applyPreset(preset: SubscriptionPreset) {
    triggerFeedback('select')
    setName(preset.name)
    setCustomAppearance(undefined)
    setCurrency(preset.currency)
    setPeriod(preset.period)
    if (!manualRenewal) setRenewal(defaultNextRenewal(today, preset.period))
    const matchedCategory = preset.categoryHint
      ? categories.find(row => row.name === preset.categoryHint)
      : categories.find(row => row.name === '订阅服务')
    if (matchedCategory) setCategory(matchedCategory.id)
    if (preset.amountMinor !== undefined) {
      setAmount(inputAmount(preset.amountMinor, currencyDigits(preset.currency)).replace(/\.00$/, ''))
    } else {
      setAmount('')
      requestAnimationFrame(() => amountInput.current?.focus())
    }
  }

  function attachCover(file?: File) {
    if (!file || imageTask.busy || task.busy) return
    void imageTask.run(async () => setImageData(await compressBillImage(file)))
  }

  function pickCover(event: ChangeEvent<HTMLInputElement>) {
    attachCover(event.currentTarget.files?.[0])
    event.currentTarget.value = ''
  }

  return (
    <>
    <Sheet title={item ? '编辑契约' : '新增契约'} close={close} busy={task.busy}>
      <form className="sheet-form subscription-form" onSubmit={event => {
        event.preventDefault()
        if (imageTask.busy) return
        void task.run(async () => {
          const amountMinor = parseAmount(amount, currencyDigits(currency))
          if (!amountMinor) throw new Error('请输入大于 0 的有效金额')
          const updated = await repository.saveSubscription({
            name, icon: appearance.icon, color: appearance.color, amountMinor, currency, period,
            startedAt: startedAt || undefined, nextRenewalDate,
            trialEndDate: item?.trialEndDate ?? '', categoryId, accountId,
            reminderDays: reminder, note: note.trim(), status: item?.status ?? 'active',
            lastUsedDate: item?.lastUsedDate ?? '',
            ...(imageData !== item?.imageData ? { imageData } : {}),
          }, item)
          saved(updated)
        })
      }}>
        <div className="sheet-scroll subscription-editor-fields">
          {!item && <section className="subscription-presets" aria-label="快捷预设">
            <div className="subscription-preset-groups" role="tablist" aria-label="预设分类">
              {subscriptionPresetGroups.map(group => <button key={group.id} type="button" role="tab"
                aria-selected={presetGroup === group.id && !matchedPresets.length}
                onClick={() => { triggerFeedback('select'); setPresetGroup(group.id) }}>{group.label}</button>)}
            </div>
            <div className="subscription-preset-list" role="group" aria-label="常见契约">
              {visiblePresets.map(preset => {
                const tag = presetPriceTag(preset)
                return <button className="secondary-button" type="button" key={preset.name}
                  aria-pressed={name.trim() === preset.name}
                  onClick={() => applyPreset(preset)}>
                  <IconBadge appearance={preset} size={18} />
                  <span>{preset.name}</span>
                  {tag && <small>{tag}</small>}
                </button>
              })}
            </div>
          </section>}

          <div className="subscription-name-row">
            <button className="subscription-icon-trigger" type="button" aria-label="更换图标或封面" title="更换图标或封面"
              disabled={task.busy} onClick={() => setPickingAppearance(true)}>
              <SubscriptionBadge appearance={{ ...appearance, imageData }} size={28} />
            </button>
            <input required maxLength={40} aria-label="契约名称" placeholder="名称（如：明日方舟、房贷）" value={name}
              onChange={event => setName(event.currentTarget.value)} />
          </div>

          <div className="subscription-amount-field">
            <label className="field">
              <span className="subscription-field-heading">
                <span>金额</span>
                {currency !== 'CNY' && cnyFen > 0 && <small>≈ {money(cnyFen).replace(/\.00$/, '')}</small>}
              </span>
              <input ref={amountInput} required inputMode="decimal" placeholder="0" value={amount}
                onChange={event => setAmount(event.currentTarget.value)} />
            </label>
            <Select aria-label="币种" value={currency} onChange={event => setCurrency(event.currentTarget.value as Currency)}>
              {currencies.map(code => <option key={code}>{code}</option>)}
            </Select>
          </div>

          <div className="subscription-periods" role="group" aria-label="扣费周期">
            {periods.map(value => <button type="button" key={value} aria-pressed={period === value}
              onClick={() => selectPeriod(value)}>{periodLabels[value]}</button>)}
          </div>

          {isMonthly ? <label className="field">
            <span className="subscription-field-heading">
              <span>{isLoanLike ? '每月还款日' : '每月扣款日'}</span>
              {validDate(nextRenewalDate) && <small>下次 {shortDate(nextRenewalDate)}</small>}
            </span>
            <Select value={String(monthlyDay)} onChange={event => selectMonthlyDay(Number(event.currentTarget.value))}>
              {Array.from({ length: 31 }, (_, index) => <option key={index + 1} value={index + 1}>每月 {index + 1} 日</option>)}
            </Select>
          </label> : <label className="field">
            <span className="subscription-field-heading">
              <span>{isLoanLike ? '下次还款日期' : '下次续费日期'}</span>
              {validDate(nextRenewalDate) && <small>{dueLabel(daysBetween(today, nextRenewalDate))}</small>}
            </span>
            <input type="date" required value={nextRenewalDate}
              min="0001-01-01" max="9999-12-31"
              onChange={event => { setRenewal(event.currentTarget.value); setManualRenewal(true) }} />
          </label>}

          <details className="subscription-options">
            <summary><span>更多设置</span>{optionsSummary && <small>{optionsSummary}</small>}</summary>
            <div className="field-grid">
              <label className="field">到期提醒<Select value={String(reminder)} onChange={event => setReminder(Number(event.currentTarget.value))}>
                {reminderChoices.map(days => <option key={days} value={days}>{days === 0 ? '当天提醒' : `提前 ${days} 天`}</option>)}
              </Select></label>
              <label className="field">支出分类<Select value={categoryId} onChange={event => setCategory(event.currentTarget.value)}>
                {categories.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
              </Select></label>
              <label className="field">开始日期<input type="date" value={startedAt}
                min="0001-01-01" max={today} onChange={event => setStartedAt(event.currentTarget.value)} /></label>
              {isMonthly && <label className="field">指定下次日期<input type="date" value={nextRenewalDate}
                min="0001-01-01" max="9999-12-31"
                onChange={event => { setRenewal(event.currentTarget.value); setManualRenewal(true) }} /></label>}
              <label className="field full-field">备注<input value={note} maxLength={200} placeholder="选填"
                onChange={event => setNote(event.currentTarget.value)} /></label>
            </div>
          </details>
          {task.error && <p className="form-error full-field" role="alert">{task.error}</p>}
        </div>
        <footer className="sheet-footer"><button type="submit" className="primary-button" disabled={task.busy || imageTask.busy}>
          {task.busy ? '保存中…' : '保存契约'}
        </button></footer>
      </form>
    </Sheet>
    <DialogPresence>{pickingAppearance && <Sheet key="subscription-appearance" title="卡面与图标" busy={imageTask.busy}
      close={() => setPickingAppearance(false)}>
      <div className="sheet-scroll subscription-appearance" onPaste={event => {
        const file = Array.from(event.clipboardData.files).find(item => item.type.startsWith('image/'))
          ?? Array.from(event.clipboardData.items).find(item => item.kind === 'file' && item.type.startsWith('image/'))?.getAsFile()
        if (file || (event.target instanceof Element && event.target.closest('.subscription-cover-paste'))) event.preventDefault()
        if (file) attachCover(file)
      }}>
        <section className="subscription-cover-picker" aria-label="契约封面" data-dragging={coverDragging} onDragOver={event => {
          if (!event.dataTransfer.types.includes('Files')) return
          event.preventDefault()
          setCoverDragging(true)
        }} onDragLeave={event => {
          if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setCoverDragging(false)
        }} onDrop={event => {
          event.preventDefault()
          setCoverDragging(false)
          const files = Array.from(event.dataTransfer.files)
          attachCover(files.find(file => file.type.startsWith('image/')) ?? files[0])
        }}>
          <div className="subscription-cover-target">
            {imageData && <img src={imageData} alt="封面预览" draggable={false} />}
            <span className="subscription-cover-hint" aria-hidden="true">{imageTask.busy ? '处理中…' : '粘贴或拖入图片'}</span>
            <div className="subscription-cover-paste" role="textbox" aria-label="粘贴图片" inputMode="none" spellCheck={false}
              contentEditable={!imageTask.busy} onBeforeInput={event => event.preventDefault()}
              onInput={event => event.currentTarget.replaceChildren()} />
          </div>
          <div className="subscription-cover-actions">
            <label className="secondary-button upload-field"><Icon name="upload" size={16} />{imageData ? '换图' : '选图'}
              <input type="file" accept="image/*" aria-label={imageData ? '换图' : '选图'} disabled={imageTask.busy} onChange={pickCover} />
            </label>
            <label className="secondary-button upload-field"><RecordIcon name="camera" size={17} />拍照
              <input type="file" accept="image/*" capture="environment" aria-label="拍照" disabled={imageTask.busy} onChange={pickCover} />
            </label>
            {imageData && <button type="button" className="secondary-button danger-text" disabled={imageTask.busy}
              onClick={() => { setImageData(undefined); imageTask.clearError() }}>清除封面</button>}
          </div>
          {imageTask.error && <p className="form-error" role="alert">{imageTask.error}</p>}
        </section>
        <AppearancePicker value={appearance.icon} color={appearance.color}
          onIcon={icon => setCustomAppearance({ icon, color: customAppearance ? customAppearance.color : item?.color })}
          onColor={color => setCustomAppearance({ icon: appearance.icon, color })} />
      </div>
      <footer className="sheet-footer">
        <button type="button" className="primary-button" disabled={imageTask.busy} onClick={() => setPickingAppearance(false)}>完成</button>
      </footer>
    </Sheet>}</DialogPresence>
    </>
  )
}

function SubscriptionDetail({ item, data, today, close, edit, recorded }: {
  item: Subscription; data: Snapshot; today: string; close: () => void; edit: () => void; recorded: (bill: Bill) => void
}) {
  const repository = useRepository()
  const [payment, setPayment] = useState<Subscription | null>(null)
  const [confirm, setConfirm] = useState<'cancel' | 'delete' | null>(null)
  const task = useAction()
  const history = data.renewals.filter(row => row.subscriptionId === item.id).sort((a, b) => b.dueDate.localeCompare(a.dueDate))
  const billIds = new Set(data.bills.map(row => row.id))
  const active = item.status === 'active'
  const daysUntil = daysBetween(today, item.nextRenewalDate)
  const account = data.accounts.find(row => row.id === item.accountId)
  const category = data.categories.find(row => row.id === item.categoryId)
  const rank = subscriptionRank(item, history, today)
  const amountFen = toCnyFen(item.amountMinor, item.currency)
  const changeStatus = (status: SubscriptionStatus) => repository.updateSubscription(item.id, { status })
  return (
    <>
      <Sheet title="契约详情" close={close} busy={task.busy}>
        <div className="sheet-scroll detail-panel subscription-detail">
          <div className="subscription-detail-hero" data-tier={rank.tier}>
            <SubscriptionBadge appearance={item} size={39} />
            <div><h3>{item.name}</h3><small>{statusLabels[item.status]} · {periodLabels[item.period]}</small></div>
            <span className="subscription-detail-price"><strong>{money(amountFen)}</strong>
              {item.currency !== 'CNY' && <small>{money(item.amountMinor, item.currency)}</small>}
            </span>
            <strong className="subscription-detail-rank">{rankLabel(rank)} · 已缔结 {rank.months} 个月</strong>
          </div>
          <dl className="detail-list">
            <div><dt>下次续费</dt><dd>{item.nextRenewalDate}{active && <small>{dueLabel(daysUntil)}</small>}</dd></div>
            <div><dt>折合年费</dt><dd>{money(annualizeSubscriptionFen(amountFen, item.period))}/年</dd></div>
            <div><dt>支付账户</dt><dd>{account?.name}</dd></div>
            <div><dt>支出分类</dt><dd>{category?.name}</dd></div>
            <div><dt>提前提醒</dt><dd>{item.reminderDays} 天</dd></div>
            {item.startedAt && <div><dt>开始日期</dt><dd>{item.startedAt}</dd></div>}
            {item.note && <div><dt>备注</dt><dd>{item.note}</dd></div>}
          </dl>
          <div className="detail-actions">
            <button type="button" className="secondary-button" onClick={edit} disabled={task.busy}><Icon name="edit" size={16} />编辑</button>
            {item.status !== 'cancelled' && <>
              <button type="button" className="secondary-button" disabled={task.busy}
                onClick={() => void task.run(() => changeStatus(active ? 'paused' : 'active'))}>
                {active ? <><Icon name="pause" size={16} />暂停</> : <><Icon name="play" size={16} />恢复</>}
              </button>
              <button type="button" className="secondary-button" disabled={task.busy} onClick={() => setConfirm('cancel')}>取消契约</button>
            </>}
            <button type="button" className="icon-button danger-text" aria-label="删除契约" disabled={task.busy}
              onClick={() => setConfirm('delete')}><Icon name="delete" size={19} /></button>
          </div>
          {task.error && <p className="form-error" role="alert">{task.error}</p>}
          {!!history.length && <section className="renewal-history">
            <h3>续费记录</h3>
            {history.map(row => <div key={row.id}><span>{row.paidDate}<small>{row.dueDate} 周期{billIds.has(row.id) ? '' : ' · 账单已删除'}</small></span>
              <strong>{money(row.amountFen)}</strong></div>)}
          </section>}
        </div>
        {active && <footer className="sheet-footer subscription-detail-footer">
          <button type="button" className={daysUntil <= 0 ? 'primary-button' : 'secondary-button'} disabled={task.busy} onClick={() => setPayment(item)}>
            {daysUntil <= 0 ? '确认扣款并记账' : '提前确认扣款并记账'}
          </button>
        </footer>}
      </Sheet>
      <DialogPresence>{payment && <PaymentEditor key="subscription-payment" item={payment} today={today}
        allowEarly={payment.nextRenewalDate > today} close={() => setPayment(null)}
        recorded={bill => { setPayment(null); recorded(bill) }} />}</DialogPresence>
      <DialogPresence>{confirm && <Confirm key="subscription-action" title={confirm === 'cancel' ? `取消「${item.name}」？` : `删除「${item.name}」？`}
        description={confirm === 'cancel' ? '取消后会停止契约续费提醒。请在服务商处关闭自动续费。'
          : history.length ? '契约及其续费记录将移除，已入账的扣款会留在账单中。' : '这项契约将从列表移除。'}
        actionLabel={confirm === 'cancel' ? '确认取消契约' : '删除契约'}
        close={() => setConfirm(null)} action={async () => {
          if (confirm === 'cancel') await changeStatus('cancelled')
          else { await repository.deleteSubscription(item); close() }
        }} />}</DialogPresence>
    </>
  )
}

function PaymentEditor({ item, today, allowEarly = false, close, recorded }: {
  item: Subscription; today: string; allowEarly?: boolean; close: () => void; recorded: (bill: Bill) => void
}) {
  const repository = useRepository()
  const [amount, setAmount] = useState(inputAmount(toCnyFen(item.amountMinor, item.currency)))
  const [date, setDate] = useState(today)
  const task = useAction()
  return (
    <Sheet title="确认扣款并记账" close={close} busy={task.busy} compact>
      <form className="sheet-form subscription-form" onSubmit={event => {
        event.preventDefault()
        void task.run(async () => {
          const amountFen = parseAmount(amount)
          if (!amountFen) throw new Error('请输入大于 0 的人民币实扣金额')
          recorded(await repository.confirmRenewal(item, amountFen, date, allowEarly))
        })
      }}>
        <div className="sheet-scroll field-grid">
          <p className="payment-context full-field"><strong>{item.name}</strong><span>{item.nextRenewalDate} 周期 · {money(item.amountMinor, item.currency)}</span></p>
          <label className="field full-field">人民币实扣金额<input required inputMode="decimal" value={amount}
            onChange={event => setAmount(event.currentTarget.value)} /></label>
          <label className="field full-field">扣款日期<input required type="date" value={date} min="0001-01-01" max={today}
            onChange={event => setDate(event.currentTarget.value)} /></label>
          {task.error && <p className="form-error full-field" role="alert">{task.error}</p>}
        </div>
        <footer className="sheet-footer"><button className="primary-button" type="submit" disabled={task.busy}>
          {task.busy ? '记账中…' : '确认记账'}
        </button></footer>
      </form>
    </Sheet>
  )
}
