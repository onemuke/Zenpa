import { PaymentHistory, PeriodPicker } from './ContractPayments'
import { useDisplayMoney } from '../native/preferences'
import { DateField } from '../ui/DatePicker'
import { OptionField } from '../ui/OptionPicker'
import { useCoverEditor, coverStyle } from '../ui/CoverEditor'
import { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { ChangeEvent, CSSProperties, PointerEvent, ReactNode } from 'react'
import { m, usePresence } from 'motion/react'
import { monthDates } from '../data/calendar'
import type { BillUndoInfo } from '../data/bill-undo'
import { searchKey } from '../data/global-search'
import { MonthGrid } from '../ui/MonthGrid'
import { currencyDigits, dayLabel, daysBetween, daysInMonth, getCnyRates, inputAmount, compactMoney, nextRenewal, observeCnyRates, parseAmount, shiftMonth, shortDate, toCnyFen } from '../data/format'
import { iconCatalog, isBrandIcon, resolveIcon } from '../data/icon-catalog'
import type { IconAppearance, IconColor } from '../data/icon-catalog'
import { StoredImage, useImagePicker } from '../ui/StoredImage'
import { ExchangeRates } from '../ui/ExchangeRates'
import { currencies, currencyLabels, periodLabel, validPeriod, statusLabels, statuses } from '../data/model'
import type { Bill, BookData, Currency, Period, Subscription, SubscriptionStatus } from '../data/model'
import {
  resumeDate, attentionNeeded, contractKind, countdown, remainingPeriods, monthSubscriptionEvents, monthSubscriptionSummary,
  subscriptionAppearance, subscriptionPresetGroups, subscriptionPresets, subscriptionRank, trialNotice, upcomingTickets,
} from '../data/subscriptions'
import type { SubscriptionEvent, SubscriptionPreset, SubscriptionPresetGroup } from '../data/subscriptions'
import { useBackHandler } from '../native/back-stack'
import { triggerFeedback } from '../native/feedback'
import { requestZenpaNotifications } from '../native/notifications'
import { DialogPresence, motionEase, useAnimationPreference } from '../ui/animation'
import { Confirm, Empty, Select, Sheet, SubHeader, useAction } from '../ui/controls'
import { EmptyArt } from '../ui/EmptyArt'
import { IconPicker, Icon, IconBadge, RecordIcon } from '../ui/icons'
import { MonthPicker, P4HeroTitle, SwitchTabs } from '../ui/p4'
import { useRepository } from '../ui/RepositoryProvider'
import { useBillsByIds } from '../ui/use-bills'

const views = { overview: '总览', calendar: '日历' } as const
const cycleUnit = (period: Period) => typeof period === 'string' ? periodLabel(period) : ({ 1: '月', 3: '季度', 6: '半年', 12: '年' })[period]
const estimate = (events: SubscriptionEvent[]) => events.some(e => !e.paid && e.currency !== 'CNY') ? '≈' : ''
const twoDigits = (number: number) => String(number).padStart(2, '0')
const rankLabel = (rank: ReturnType<typeof subscriptionRank>) => 'RANK ' + (rank.isMax ? 'MAX' : rank.rank)
type BinderEntry = ReturnType<typeof upcomingTickets>[number] & ReturnType<typeof subscriptionRank>
interface CardOrigin { x: number; y: number; width: number; height: number }

const weekdayFormatter = new Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', weekday: 'short' })

function shortWeekday(date: string) {
  return weekdayFormatter.format(new Date(date + 'T00:00:00Z'))
}

function dueLabel(days: number) {
  return days === 0 ? '今日到期' : countdown(days)
}

const quickPayDays = 3
const paymentLabel = (item: Subscription) => '确认' + contractKind(item.name, item.icon).action

function billingRhythm(item: Subscription) {
  const { action } = contractKind(item.name, item.icon)
  if (item.period === 1) return `每月 ${item.renewalDay} 日${action}`
  if (typeof item.period === 'string') return `每 ${periodLabel(item.period)}${action}`
  if (item.period === 3) return `每季 ${item.renewalDay} 日${action}`
  if (item.period === 6) return `每半年 ${item.renewalDay} 日${action}`
  return `每年 ${Number(item.nextRenewalDate.slice(5, 7))} 月 ${Number(item.nextRenewalDate.slice(8))} 日${action}`
}


function compactDate(date: string, today: string) {
  const year = date.slice(0, 4)
  const md = `${Number(date.slice(5, 7))}/${Number(date.slice(8))}`
  return year === today.slice(0, 4) ? md : date
}

export function Subscriptions({ data, today, jump = 0, notificationId, recorded, notify, all, navigate, editBill }: {
  all?: boolean; navigate: (target: 'subscriptions' | 'allContracts') => void
  data: BookData; today: string; jump?: number; notificationId?: string; recorded: (bill: Bill, message?: string, undo?: BillUndoInfo) => void; notify: (text: string) => void
  editBill?: (bill: Bill) => void
}) {
  const { compactMoney } = useDisplayMoney()
  const fxRates = useSyncExternalStore(observeCnyRates, getCnyRates, getCnyRates)
  const [tab, setTab] = useState<keyof typeof views>('overview')
  const view = all ? 'all' : tab
  const [edit, setEdit] = useState<Subscription | 'new' | { preset: SubscriptionPreset } | null>(null)
  const [selectedId, setSelectedId] = useState('')
  const [selectedOrigin, setSelectedOrigin] = useState<CardOrigin | null>(null)
  const [selectedEvent, setSelectedEvent] = useState<SubscriptionEvent | null>(null)
  const [payment, setPayment] = useState<Subscription | null>(null)
  const [filter, setFilter] = useState<SubscriptionStatus | 'all' | 'soon'>('all')
  const [sorting, setSorting] = useState(false)
  const [sort, setSort] = useState('date')
  const [query, setQuery] = useState('')
  const [ticketId, setTicketId] = useState('')
  const [month, setMonth] = useState(today.slice(0, 7))
  const [pendingOnly, setPendingOnly] = useState(false)
  const [day, setDay] = useState<string | null>(null)

  const { subscriptions, renewals } = data
  const currentMonth = today.slice(0, 7)
  const tickets = useMemo(() => upcomingTickets(subscriptions, renewals, today)
    .map(ticket => ({ ...ticket, ...subscriptionRank(ticket.subscription, renewals, today) })), [subscriptions, renewals, today, fxRates])
  const index = Math.max(0, tickets.findIndex(ticket => ticket.subscription.id === ticketId))
  const next = tickets[0]
  const nextAmount = next && compactMoney(next.subscription.amountMinor,next.subscription.currency)
  const upcomingTicketsForWeek = tickets.filter(ticket => ticket.daysUntil <= 7)
  const attention = tickets.find(({ subscription }) => attentionNeeded(subscription, renewals, today))
  const attentionId = attention?.subscription.id
  const focusJump = useRef(0)
  useEffect(() => {
    if (!jump) { focusJump.current = 0; return }
    if (focusJump.current === jump) return
    setTab('overview')
    const target = subscriptions.find(s => s.id === notificationId)
    setTicketId(target?.id ?? attentionId ?? '')
    if (target) { setSelectedId(target.id); setSelectedOrigin(null); setSelectedEvent(null); setEdit(null) }
    focusJump.current = jump
  }, [jump, notificationId, subscriptions, attentionId])

  function jumpToPending() {
    triggerFeedback('select')
    setPendingOnly(true)
    setMonth(currentMonth)
    setDay(null)
    setTab('calendar')
  }

  const selected = subscriptions.find(item => item.id === selectedId)
  const open = (item: Subscription, origin?: CardOrigin | null, focusEvent?: SubscriptionEvent | null) => {
    triggerFeedback('card')
    setSelectedOrigin(origin ?? null)
    setSelectedEvent(focusEvent ?? null)
    setSelectedId(item.id)
  }
  const closeDetail = () => {
    setSelectedId('')
    setSelectedOrigin(null)
    setSelectedEvent(null)
  }
  const changeTicket = (target: number) => {
    const ticket = tickets[target]
    if (!ticket || target === index) return
    triggerFeedback('card')
    setTicketId(ticket.subscription.id)
  }

  const eventMonth = view === 'calendar' ? month : currentMonth
  const events = useMemo(() => all ? [] : monthSubscriptionEvents(subscriptions, renewals, eventMonth, today),
    [all, subscriptions, renewals, eventMonth, today, fxRates])
  const summary = monthSubscriptionSummary(events)
  const monthlyAmount = estimate(events) + compactMoney(summary.totalFen)
  const pendingAmount = estimate(events) + compactMoney(summary.pendingFen)
  const paidAmount = compactMoney(summary.paidFen)
  const visible = view === 'all' ? subscriptions.filter(item => {
    const matches = filter === 'soon' ? item.status === 'active' && daysBetween(today, item.nextRenewalDate) <= 7
      : filter === 'all' || item.status === filter
    return matches && item.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
  }).sort((a, b) => {
    if (sort === 'amount') return toCnyFen(b.amountMinor, b.currency) - toCnyFen(a.amountMinor, a.currency)
    if (sort === 'date') {
      const byDate = Number(b.status === 'active') - Number(a.status === 'active') || a.nextRenewalDate.localeCompare(b.nextRenewalDate)
      if (byDate) return byDate
    }
    return a.name.localeCompare(b.name, 'zh-CN')
  }) : []

  return <div className="subscriptions-page" data-view={view}>
    {all ? <SubHeader title="全部契约" backLabel="契约" back={() => navigate('subscriptions')}
      action={<button type="button" className="icon-button" aria-label="新增契约" onClick={() => setEdit('new')}>
        <Icon name="plus" size={21} />
      </button>} /> : <>
      <P4HeroTitle title="契约">{(subscriptions.length > 0 || tab === 'calendar') && <button className="primary-button p4-hero-action" type="button" onClick={() => setEdit('new')}>
        <Icon name="plus" size={19} />新增契约
      </button>}</P4HeroTitle>
      <SwitchTabs label="契约视角" options={views} value={tab} onChange={key => {
        if (key !== tab) triggerFeedback('select')
        setPendingOnly(false)
        setTab(key)
        setDay(null)
      }} />
    </>}

    {view === 'overview' && <>
      {(subscriptions.length > 0 || summary.totalCount > 0) && <section className="subscription-meter" aria-labelledby="subscription-month-title">
        <div className="subscription-meter-main">
          <div className="subscription-meter-labels">
            <h2 id="subscription-month-title" className="binder-heading">本月预计</h2>
            {summary.pendingFen > 0 ? <button type="button" className="subscription-pending" onClick={jumpToPending}>
              <span className="subscription-meter-stamp"
                style={{ '--pending-cost-width': pendingAmount.length * .64 + 2.4 } as CSSProperties}>待扣 {pendingAmount}</span>
            </button>
              : summary.totalCount > 0 && <strong className="subscription-meter-stamp" data-paid>已扣清</strong>}
          </div>
          <button type="button" className="subscription-month-amount" aria-label={`查看本月契约日历，合计${monthlyAmount}`}
            onClick={() => { setPendingOnly(false); setMonth(currentMonth); setDay(null); setTab('calendar') }} style={{ '--month-cost-width': monthlyAmount.length * .67 } as CSSProperties}>{monthlyAmount}</button>
        </div>
        <div className="subscription-meter-stats" style={{ '--paid-cost-width': paidAmount.length * .65 } as CSSProperties}>
          <div><span>使用中</span><strong>{tickets.length} 项</strong></div>
          <div className="subscription-meter-stat"><span>本月已付</span><strong>{paidAmount}</strong></div>
          <div className="subscription-meter-stat"><span>近期到期</span><strong>{upcomingTicketsForWeek.length} 项</strong></div>
        </div>
      </section>}

      <section className="subscription-binder" aria-labelledby="subscription-binder-title">
        <div className="binder-section-heading">
          <h2 id="subscription-binder-title" className="binder-heading">我的契约</h2>
          {tickets.length > 1 && <div className="subscription-arrows">
            <button type="button" aria-label="上一张契约卡" disabled={index === 0}
              onClick={() => changeTicket(index - 1)}><Icon name="caret-left" size={18} /></button>
            <span aria-live="polite"><strong>{twoDigits(index + 1)}</strong> / {twoDigits(tickets.length)}</span>
            <button type="button" aria-label="下一张契约卡" disabled={index === tickets.length - 1}
              onClick={() => changeTicket(index + 1)}><Icon name="caret-right" size={18} /></button>
          </div>}
          {subscriptions.length > 0 && <button type="button" className="binder-all" onClick={() => {
            setTicketId(tickets[index]?.subscription.id ?? '')
            navigate('allContracts')
          }}>全部 <Icon name="caret-right" size={15} /></button>}
        </div>
        {tickets.length ? <BinderFan categories={data.categories} tickets={tickets} index={index}
          liftedId={selectedOrigin && !edit ? selectedId : ''} open={open} changeTicket={changeTicket} />
          : subscriptions.length ? <Empty art={<EmptyArt name="contract" size={104} />} title="还没有使用中的契约">
            <button type="button" className="secondary-button subscription-empty-action" onClick={() => navigate('allContracts')}>查看已暂停 / 已结束</button>
          </Empty> : <div className="subscription-empty-start">
            <Empty art={<EmptyArt name="contract" size={108} />} title="添加第一份契约">
              <button type="button" className="primary-button subscription-empty-action" onClick={() => setEdit('new')}>
                <Icon name="plus" size={18} />新增契约
              </button>
              <div className="subscription-empty-presets" role="group" aria-label="常用契约预设">
                {subscriptionPresets.filter(row => row.common).slice(0, 4).map(preset => (
                  <button key={preset.name} type="button" className="secondary-button"
                    onClick={() => setEdit({ preset })}>
                    <IconBadge appearance={preset} size={18} />
                    <span>{preset.name}</span>
                  </button>
                ))}
              </div>
            </Empty>
          </div>}
      </section>

      {!!upcomingTicketsForWeek.length && <section className="subscription-upcoming" aria-label="逾期及未来 7 天">
        {upcomingTicketsForWeek.length > 1 && <div className="binder-section-heading">
          <h2 className="binder-heading">逾期及未来 7 天</h2>
          <strong>{upcomingTicketsForWeek.length} 项 · {upcomingTicketsForWeek.some(t => t.subscription.currency !== 'CNY') && '≈'}{compactMoney(upcomingTicketsForWeek.reduce((sum, row) => sum + row.amountFen, 0))}</strong>
        </div>}
        {upcomingTicketsForWeek.map(({ subscription, daysUntil }) =>
          <div className="subscription-due-card" key={subscription.id} data-due={daysUntil <= 0 || undefined}>
            <button type="button" className="subscription-due-info" onClick={() => open(subscription)}>
              <SubscriptionBadge appearance={subscription} size={36} />
              <strong>{subscription.name}</strong>
              <span className="subscription-due-meta">
                <span className="subscription-stamp" data-payment={daysUntil <= 0 ? 'due' : 'pending'}>{dueLabel(daysUntil)}</span>
                <time dateTime={subscription.nextRenewalDate}>{shortDate(subscription.nextRenewalDate)}</time>
              </span>
              <b>{compactMoney(subscription.amountMinor,subscription.currency)}</b>
              {daysUntil > quickPayDays && <Icon name="caret-right" size={18} />}
            </button>
            {daysUntil <= quickPayDays && <button type="button" className="primary-button subscription-due-pay"
              onClick={() => setPayment(subscription)}>{paymentLabel(subscription)}</button>}
          </div>)}
      </section>}
      {!upcomingTicketsForWeek.length && next && <button type="button" className="subscription-next"
        onClick={() => open(next.subscription)}>
        <SubscriptionBadge appearance={next.subscription} />
        <span className="subscription-next-copy">
          <span className="subscription-next-name">{next.subscription.name}</span>
          <time dateTime={next.subscription.nextRenewalDate}>下一笔 {shortDate(next.subscription.nextRenewalDate)} · {countdown(next.daysUntil)}</time>
        </span>
        <strong data-long={nextAmount.length > 11}>{nextAmount}</strong>
        <Icon name="caret-right" size={16} />
      </button>}
    </>}

    {view === 'calendar' && <SubscriptionCalendar pendingOnly={pendingOnly} toggle={() => { setDay(null);setPendingOnly(!pendingOnly) }} month={month} day={day} today={today} events={events} summary={summary}
      onMonth={value => {
        if (value !== month) triggerFeedback('card')
        setMonth(value)
        setDay(null)
      }} onDay={setDay} open={open} pay={setPayment} />}

    {all && <>
      <div className="subscription-filters">
        <label className="search-field"><Icon name="search" size={18} />
          <input type="search" aria-label="搜索契约" placeholder="搜索契约" value={query} onChange={event => setQuery(event.currentTarget.value)} /></label>
        <div className="subscription-filter-chips" role="group" aria-label="契约状态">
          {([['all', '全部'], ['soon', '近期'], ...statuses.map(status => [status, statusLabels[status]] as const)] as const).map(([value, label]) => (
            <button key={value} type="button" aria-pressed={filter === value}
              onClick={() => { triggerFeedback('select'); setFilter(value) }}>{label}</button>
          ))}
        </div>
        {query && <span className="subscription-match-count" aria-live="polite">匹配 {visible.length} 项</span>}
        <button className="icon-button contract-sort" type="button" aria-label="契约排序" onClick={() => setSorting(true)}><Icon name="filter"/></button>
        <DialogPresence>{sorting && <Sheet title="契约排序" compact close={() => setSorting(false)}>
          <div className="sheet-scroll payment-list">
            {Object.entries({date:'扣款日期',amount:'单次金额',name:'名称排序'}).map(([key,label]) =>
              <button key={key} className="payment-ticket" aria-pressed={sort === key} onClick={() => {setSort(key);setSorting(false)}}>{label}</button>)}
          </div>
        </Sheet>}</DialogPresence>
      </div>
      {visible.length ? <div className="subscription-tickets">
        {visible.map(item => {
          const days = daysBetween(today, item.nextRenewalDate)
          const active = item.status === 'active'
          return <TicketRow key={item.id} item={item} open={open} amountFen={toCnyFen(item.amountMinor, item.currency)}
            pay={active && days <= quickPayDays ? setPayment : undefined}
            subtitle={active ? <>{periodLabel(item.period)} · <time dateTime={item.nextRenewalDate}>{shortDate(item.nextRenewalDate)}</time>{' '}
              <span className="subscription-row-countdown" data-urgent={days <= quickPayDays || undefined}>{dueLabel(days)}</span></>
              : `${statusLabels[item.status]} · ${periodLabel(item.period)}`} />
        })}
      </div> : <Empty art={<EmptyArt name={subscriptions.length ? 'search' : 'contract'} size={100} />} title={subscriptions.length ? '没有匹配的契约' : '还没有契约'}>{(query || filter !== 'all') && <button className="secondary-button" onClick={() => { setQuery(''); setFilter('all') }}>清除筛选</button>}</Empty>}
    </>}

    <DialogPresence>{selected && !edit && <SubscriptionDetail key={selected.id} item={selected} data={data} today={today}
      origin={selectedOrigin} focusEvent={selectedEvent} close={closeDetail}
      edit={() => { setSelectedOrigin(null); setEdit(selected) }} recorded={recorded} editBill={editBill} />}</DialogPresence>
    <DialogPresence>{edit && <SubscriptionEditor notify={notify}
      key={edit === 'new' ? 'new-contract' : 'preset' in edit ? 'preset-' + edit.preset.name : edit.id}
      item={edit === 'new' || 'preset' in edit ? undefined : edit}
      initialPreset={typeof edit === 'object' && 'preset' in edit ? edit.preset : undefined}
      data={data} today={today}
      close={() => setEdit(null)}
      openExisting={existing => { setEdit(null); open(existing) }}
      saved={item => {
        setEdit(null)
        if (edit === 'new' || 'preset' in edit) { setFilter('all'); setQuery('') }
        setTicketId(item.id)
        setSelectedOrigin(null)
        setSelectedEvent(null)
        setSelectedId(item.id)
        if (item.status === 'active') void requestZenpaNotifications(notify)
      }} />}</DialogPresence>
    <DialogPresence>{payment && <PaymentEditor key="quick-payment" item={payment} today={today}
      paidCount={renewals.filter(row => row.subscriptionId === payment.id).length}
      allowEarly={payment.nextRenewalDate > today} close={() => setPayment(null)}
      recorded={(bill, message, undo) => { setPayment(null); recorded(bill, message, undo) }} />}</DialogPresence>
  </div>
}

function SubscriptionCalendar({ pendingOnly, toggle, month, day, today, events, summary, onMonth, onDay, open, pay }: {
  pendingOnly: boolean; toggle: () => void; month: string; day: string | null; today: string; events: SubscriptionEvent[]
  summary: ReturnType<typeof monthSubscriptionSummary>; onMonth: (month: string) => void; onDay: (date: string | null) => void
  open: (item: Subscription, origin?: CardOrigin | null, focusEvent?: SubscriptionEvent | null) => void; pay: (item: Subscription) => void
}) {
  const { compactMoney } = useDisplayMoney()
  const swipeStart = useRef<{ x: number; y: number } | null>(null)
  const dayEvents = new Map<string, SubscriptionEvent[]>()
  const filtered = pendingOnly ? events.filter(e => !e.paid) : events
  for (const event of filtered) {
    const rows = dayEvents.get(event.date)
    if (rows) rows.push(event)
    else dayEvents.set(event.date, [event])
  }
  const rows = day ? dayEvents.get(day) ?? [] : filtered
  const totals = day || pendingOnly ? monthSubscriptionSummary(rows) : summary
  const monthTotal = estimate(events) + compactMoney(pendingOnly ? summary.pendingFen : summary.totalFen)
  const monthStatus = !summary.pendingCount ? '已扣清' : summary.paidCount ? '待扣 ' + estimate(events) + compactMoney(summary.pendingFen) : '全部待扣'
  const period = day ? shortDate(day) : month === today.slice(0, 7) ? '本月' : Number(month.slice(5)) + '月'
  return <>
    <section className="card subscription-calendar" aria-label="契约日历">
      <div className="subscription-calendar-header" data-wide={monthTotal.length > 11 || undefined}>
        <MonthPicker month={month} onMonth={onMonth} />
        <div className="subscription-month-total">
          <strong style={{ '--month-cost-width': monthTotal.length * .67 } as CSSProperties}>{monthTotal}</strong>
          <span>{pendingOnly ? '待扣' : summary.totalCount > 0 ? `全月 · ${monthStatus}` : '全月'}</span>
        </div>
      </div>
      <div className="calendar-swipe"
        onTouchStart={({ touches }) => {
          swipeStart.current = touches.length === 1 ? { x: touches[0].clientX, y: touches[0].clientY } : null
        }}
        onTouchCancel={() => { swipeStart.current = null }}
        onTouchEnd={({ changedTouches }) => {
          if (!swipeStart.current) return
          const dx = changedTouches[0].clientX - swipeStart.current.x
          const dy = changedTouches[0].clientY - swipeStart.current.y
          swipeStart.current = null
          if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.5) return
          if (month === (dx < 0 ? '9999-12' : '0001-01')) return
          onMonth(shiftMonth(month, dx < 0 ? 1 : -1))
        }}>
        <MonthGrid calendar={monthDates(month)} today={today} selected={day} onSelect={date => onDay(date === day ? null : date)}
          cell={({ date }) => {
            const due = dayEvents.get(date)
            if (!due) return { label: '' }
            const pending = due.find(row => !row.paid)
            const featured = pending ?? due[0]
            return {
              label: '，' + due.length + ' 笔，' + (pending?.overdue ? '已逾期' : pending ? '有待扣' : '已扣清'),
              payment: pending?.overdue ? 'overdue' : pending ? 'pending' : 'paid',
              badge: <Icon name={pending ? 'bell' : 'check'} active={!!pending} size={12} />,
              content: <><SubscriptionBadge appearance={featured.subscription} size={22} />{due.length > 1 && <sup>{due.length}</sup>}</>,
            }
          }} />
      </div>
    </section>
    <section className="subscription-calendar-list">
      <div className="binder-section-heading">
        <h2 className="binder-heading" aria-live="polite">{period}契约
          {totals.totalCount > 0 && <small>{totals.totalCount} 笔</small>}
        </h2>
        <button className="binder-all" type="button" aria-pressed={pendingOnly} onClick={toggle}>{pendingOnly ? '显示全部' : '只看待扣'}</button>
        {month !== today.slice(0, 7) && <button className="binder-all" type="button"
          onClick={() => { onMonth(today.slice(0, 7)); onDay(today) }}>今天</button>}
        {day ? <button className="binder-all" type="button" onClick={() => onDay(null)}>
          <Icon name="arrow-left" size={16} />查看整月
        </button> : month === today.slice(0, 7) && totals.paidCount > 0 && totals.pendingCount > 0 && <strong>已扣 {compactMoney(totals.paidFen)}</strong>}
      </div>
      {day && rows.length > 0 && <p className="subscription-list-caption">
        <strong>合计 {estimate(rows)}{compactMoney(totals.totalFen)}</strong>
        {totals.paidCount > 0 && totals.pendingCount > 0 && <>
          <span>已扣 {compactMoney(totals.paidFen)}</span><span>待扣 {estimate(rows)}{compactMoney(totals.pendingFen)}</span>
        </>}
      </p>}
      {rows.length ? <div className="subscription-tickets" key={day ?? month}>
        {rows.map(event => {
          const paidDifferentDay = event.paid && event.paidDate && event.paidDate !== event.date
          const earlierDue = !event.paid && event.date > event.subscription.nextRenewalDate && event.subscription.nextRenewalDate <= today
          const subtitle = paidDifferentDay
            ? `${dayLabel(event.date)} · ${compactDate(event.paidDate!, today)} 实付`
            : earlierDue
              ? `${dayLabel(event.date)} · 先补 ${shortDate(event.subscription.nextRenewalDate)} 期`
              : dayLabel(event.date)
          return <TicketRow key={event.id} item={event.subscription} subtitle={subtitle}
            amountFen={event.amountFen} paid={event.paid} overdue={event.overdue} open={item => open(item, null, event)}
            pay={!event.paid && daysBetween(today, event.date) <= quickPayDays && event.date === event.subscription.nextRenewalDate ? pay : undefined} />
        })}
      </div> : <Empty art={<EmptyArt name="contract" size={96} />} title={pendingOnly ? (day ? '当天没有待扣' : '本月没有待扣') : day ? '当天没有契约扣款' : '本月没有契约扣款'} />}
    </section>
  </>
}

function BinderFan({ categories, tickets, index, liftedId, open, changeTicket }: {
  categories: BookData['categories']
  tickets: BinderEntry[]; index: number; liftedId: string
  open: (item: Subscription, origin?: CardOrigin | null) => void; changeTicket: (index: number) => void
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
          data-lifted={slot === 0 && liftedId === ticket.subscription.id || undefined}
          style={style} aria-label={slot ? '翻到 ' + name : '查看 ' + name + ' 契约详情'}
          onClick={event => {
            if (slot) { changeTicket(number); return }
            const rect = event.currentTarget.getBoundingClientRect()
            open(ticket.subscription, { x: rect.left, y: rect.top, width: rect.width, height: rect.height })
          }}>
          <BinderCard ticket={ticket} category={categories.find(row => row.id === ticket.subscription.categoryId)?.name} />
        </button>
      })}
    </div>
  )
}

const BinderCard = memo(function BinderCard({ ticket, category }: { ticket: BinderEntry; category?: string }) {
  const { compactMoney } = useDisplayMoney()
  const { subscription, daysUntil, due } = ticket
  const { id, palette } = resolveIcon(subscription, 'repeat')
  const price = compactMoney(subscription.amountMinor, subscription.currency)
  const active = subscription.status === 'active'
  const payment = !active ? 'inactive' : due ? 'due' : 'pending'
  const status = !active ? statusLabels[subscription.status] : dueLabel(daysUntil)
  const kind = contractKind(subscription.name, subscription.icon)
  const renewal = !active ? periodLabel(subscription.period)
    : `${shortDate(subscription.nextRenewalDate)}${kind.action}`
  return <>
    <span className="binder-tags"><span>{category ?? '未分类'}</span>
      <span className="binder-rank">{rankLabel(ticket)}</span>
    </span>
    <span className="binder-art" style={{ '--art-tint': palette.tint, '--art-accent': palette.chart, '--art-ink': palette.ink } as CSSProperties}>
      {subscription.imageId ? <StoredImage className="binder-cover" style={coverStyle(subscription.coverCrop)} imageId={subscription.imageId} alt="" draggable={false} /> : <>
        <span className="binder-watermark" aria-hidden="true"><RecordIcon name={id} size={144} /></span>
        <span className="binder-emblem"><RecordIcon name={id} size={96} /></span>
      </>}
      <span className="subscription-stamp" data-payment={payment}>{status}</span>
    </span>
    <span className="binder-name">{subscription.name}</span>
    <span className="binder-price"><strong style={{ '--binder-price-width': price.length * .67 } as CSSProperties}>{price}</strong>
      <span>/{cycleUnit(subscription.period)}</span>
      {price.length + cycleUnit(subscription.period).length <= 10 && <span className="binder-seal" aria-hidden="true" />}
    </span>
    <span className="binder-renewal"><Icon name="calendar-clock" size={13} />{renewal}</span>
    <span className="binder-glint" aria-hidden="true" />
  </>
})

function SubscriptionBadge({ appearance, size }: { appearance: IconAppearance & { imageId?: string }; size?: number }) {
  return appearance.imageId
    ? <StoredImage className="subscription-cover-thumb" imageId={appearance.imageId} alt="" draggable={false} />
    : <IconBadge appearance={appearance} fallback="repeat" size={size} />
}

function TicketRow({ item, subtitle, amountFen, paid, overdue, open, pay }: {
  item: Subscription; subtitle: ReactNode; amountFen: number; paid?: boolean; overdue?: boolean
  open: (item: Subscription) => void; pay?: (item: Subscription) => void
}) {
  const { compactMoney } = useDisplayMoney()
  const amount = paid ? compactMoney(amountFen) : compactMoney(item.amountMinor,item.currency)
  return <div className="subscription-row">
    <button className="subscription-row-main" type="button" onClick={() => open(item)}>
      <span className="subscription-row-info"><SubscriptionBadge appearance={item} />
        <span><strong>{item.name}</strong><small>{subtitle}</small></span>
        {paid !== undefined && <span className="subscription-stamp" data-payment={paid ? 'paid' : overdue ? 'due' : 'pending'}>{paid ? '已扣' : overdue ? '逾期' : '待扣'}</span>}
      </span>
      <span className="subscription-row-price"><strong data-long={amount.length > 11}
        style={{ '--price-width': amount.length * (paid === undefined ? .635 : .69) } as CSSProperties}>{amount}</strong>

      </span>
    </button>
    {pay && <button type="button" className="subscription-row-pay" onClick={() => pay(item)}>{paymentLabel(item)}</button>}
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
  return current >= today ? current : clamp(shiftMonth(thisMonth, 1))
}

function presetPriceTag(preset: SubscriptionPreset) {
  if (preset.amountMinor === undefined) return ''
  return compactMoney(preset.amountMinor, preset.currency)
}

function matchesPreset(preset: SubscriptionPreset, query: string) {
  const aliases = isBrandIcon(preset.icon) ? iconCatalog[preset.icon][3] : ''
  return searchKey(preset.name + ' ' + aliases).includes(query)
}

function PresetPrice({ preset }: { preset: SubscriptionPreset }) {
  const price = presetPriceTag(preset)
  return <small>{price ? <><b>{price}</b> /{cycleUnit(preset.period)}</> : periodLabel(preset.period)}</small>
}

function PresetPicker({ select, close }: { select: (preset: SubscriptionPreset) => void; close: () => void }) {
  const [group, setGroup] = useState<SubscriptionPresetGroup>('all')
  const [query, setQuery] = useState('')
  const key = searchKey(query)
  const choices = subscriptionPresets.filter(preset =>
    (group === 'all' || preset.group === group) && matchesPreset(preset, key))
  return <Sheet title="选择契约模板" close={close}>
    <div className="sheet-scroll contract-templates">
      <label className="search-field"><Icon name="search" size={18}/>
        <input type="search" aria-label="搜索模板" placeholder="搜索模板" value={query}
          onChange={event => { setQuery(event.currentTarget.value); setGroup('all') }}/>
      </label>
      <div className="contract-template-groups" role="group" aria-label="模板分类">
        {subscriptionPresetGroups.map(g => <button type="button" key={g.id} aria-pressed={group === g.id}
          onClick={() => setGroup(g.id)}>{g.label}</button>)}
      </div>
      <div className="contract-template-grid" key={group + ':' + key}>
        {choices.map(preset => <button type="button" key={preset.name} onClick={() => select(preset)}
          style={{ '--preset-tint': resolveIcon(preset).palette.tint } as CSSProperties}>
          <RecordIcon name={preset.icon} size={40}/>
          <strong>{preset.name}</strong>
          <PresetPrice preset={preset}/>
        </button>)}
        {!choices.length && <div className="full-field"><Empty icon={<Icon name="search"/>} title="没有匹配的模板"/></div>}
      </div>
    </div>
  </Sheet>
}

function SubscriptionEditor({ item, initialPreset, data, today, close, saved, openExisting, notify }: {
  notify: (message: string) => void
  item?: Subscription; initialPreset?: SubscriptionPreset; data: BookData; today: string; close: () => void
  saved: (item: Subscription) => void; openExisting?: (existing: Subscription) => void
}) {
  const repository = useRepository()
  const categories = data.categories.filter(row => row.type === 'expense' && (!row.disabled || row.id === item?.categoryId))
  const defaultCategoryId = categories.find(row => row.id === 'services')?.id ?? categories[0]?.id ?? ''
  const resolvePresetCategory = (preset: SubscriptionPreset) => {
    const matched = categories.find(row => row.id === (preset.categoryHint ?? 'services'))
      ?? categories.find(row => row.id === 'services') ?? categories[0]
    if (!matched) return { categoryId: defaultCategoryId, itemId: undefined as string | undefined }
    const project = preset.categoryHint === 'car' ? 'vehicle-loan' : preset.group === 'ai' ? 'ai-0'
      : preset.group === 'game' ? preset.period === '30d' ? 'digital-game-2' : 'digital-game-4' : ''
    return { categoryId: matched.id, itemId: matched.items?.find(row => row.id === project && !row.disabled)?.id }
  }
  const initialPresetMatch = initialPreset ? resolvePresetCategory(initialPreset) : undefined
  const [name, setName] = useState(item?.name ?? initialPreset?.name ?? '')
  const [searchPresets, setSearchPresets] = useState(false)
  const [pickingPreset, setPickingPreset] = useState(false)
  const [customAppearance, setCustomAppearance] = useState<{ icon: string; color?: IconColor }>()
  const [fxOpen, setFxOpen] = useState(false)
  const [coverTab, setCoverTab] = useState<'icon' | 'cover'>(item?.imageId ? 'cover' : 'icon')
  const [pickingAppearance, setPickingAppearance] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const { imageId, coverCrop, adjust, replaceImage, editor: coverEditor } = useCoverEditor({
    imageId: item?.imageId, coverCrop: item?.coverCrop
  }, 'subscription')
  const [coverDragging, setCoverDragging] = useState(false)
  const [currency, setCurrency] = useState<Currency>(item?.currency ?? initialPreset?.currency ?? 'CNY')
  const [amount, setAmount] = useState(() => {
    if (item) return inputAmount(item.amountMinor, currencyDigits(item.currency))
    if (initialPreset?.amountMinor !== undefined) return inputAmount(initialPreset.amountMinor, currencyDigits(initialPreset.currency))
    return ''
  })
  const [period, setPeriod] = useState<Period>(item?.period ?? initialPreset?.period ?? 1)
  const [startedAt, setStartedAt] = useState(item ? item.startedAt ?? '' : today)
  const [nextRenewalDate, setRenewal] = useState(() => item?.nextRenewalDate ?? defaultNextRenewal(today, initialPreset?.period ?? 1))
  const [preferredDay, setPreferredDay] = useState<number>(() => item
    ? (item.period === 1 ? item.renewalDay : Number(item.nextRenewalDate.slice(8)))
    : Number(today.slice(8)))
  const amountTouched = useRef(false)
  const dateTouched = useRef(false)
  const paidCount = data.renewals.filter(r => r.subscriptionId === item?.id).length
  const [itemId, setItemId] = useState(item?.itemId ?? initialPresetMatch?.itemId)
  const [categoryId, setCategory] = useState(item?.categoryId ?? initialPresetMatch?.categoryId ?? defaultCategoryId)
  const [reminder, setReminder] = useState(item?.reminderDays ?? 3)
  const [endDate, setEndDate] = useState(item?.endDate ?? '')
  const [totalPeriods, setTotalPeriods] = useState(item?.totalPeriods ? String(item.totalPeriods - paidCount) : '')
  const [note, setNote] = useState(item?.note ?? '')
  const amountId = useId()
  const amountInput = useRef<HTMLInputElement>(null)
  const task = useAction()
  const imageTask = useAction()
  const appearance = customAppearance ?? item ?? subscriptionAppearance(name)
  const parsedAmount = parseAmount(amount, currencyDigits(currency))
  const cnyFen = parsedAmount ? toCnyFen(parsedAmount, currency) : 0

  const category = categories.find(row => row.id === categoryId)
  const projects = category?.items?.filter(row => !row.disabled || row.id === item?.itemId) ?? []
  const categoryName = category?.name
  const optionsSummary = [
    categoryName,

    endDate ? endDate + '止' : '',
    totalPeriods.trim() ? `剩 ${totalPeriods.trim()} 期` : '',
    startedAt && startedAt !== today ? startedAt.slice(0, 7) + '起' : '',
  ].filter(Boolean).join(' · ')
  const reminderChoices = reminderOptions.includes(reminder as typeof reminderOptions[number])
    ? [...reminderOptions] : [...reminderOptions, reminder].sort((a, b) => a - b)
  const isMonthly = period === 1
  const monthlyDay = preferredDay
  const { action } = contractKind(name, appearance.icon)
  const duplicate = !item && name.trim()
    ? data.subscriptions.find(row => row.status === 'active' && searchKey(row.name) === searchKey(name))
    : undefined
  const draftSnapshot = JSON.stringify({
    name: name.trim(), currency, amount: amount.trim(), period, startedAt, nextRenewalDate,
    preferredDay, categoryId, itemId: itemId ?? '', reminder, endDate, totalPeriods: totalPeriods.trim(),
    note: note.trim(), imageId: imageId ?? '', coverCrop: coverCrop ?? null,
    icon: customAppearance?.icon ?? '', color: customAppearance?.color ?? '',
  })
  const initialDraft = useRef(draftSnapshot)
  const dirty = draftSnapshot !== initialDraft.current
  const requestClose = () => {
    if (task.busy || imageTask.busy) return
    if (dirty) { setConfirmDiscard(true); return }
    close()
  }

  const trimmedName = searchKey(name)
  const matchedPresets = !item && searchPresets && trimmedName
    ? subscriptionPresets.filter(preset => matchesPreset(preset, trimmedName)).slice(0, 4)
    : []

  function selectPeriod(value: Period) {
    if (value === period) return
    triggerFeedback('key')
    setPeriod(value)
    dateTouched.current = false
    if (!validPeriod(value)) return
    const anchor = typeof value === 'string' && !item && startedAt ? startedAt : today
    setPreferredDay(Number(anchor.slice(8)))
    setRenewal(defaultNextRenewal(anchor, value))
  }

  function selectMonthlyDay(day: number) {
    triggerFeedback('key')
    setPreferredDay(day)
    setRenewal(nextMonthlyDate(today, day))
    dateTouched.current = true
  }

  function applyPreset(preset: SubscriptionPreset) {
    triggerFeedback('select')
    setPickingPreset(false)
    setName(preset.name)
    setSearchPresets(false)
    setCustomAppearance(undefined)
    if (!amountTouched.current) setCurrency(preset.currency)
    if (!dateTouched.current && preset.period !== period) selectPeriod(preset.period)
    const resolved = resolvePresetCategory(preset)
    setCategory(resolved.categoryId)
    setItemId(resolved.itemId)
    if (amountTouched.current) return
    if (preset.amountMinor !== undefined) {
      setAmount(inputAmount(preset.amountMinor, currencyDigits(preset.currency)))
    } else {
      setAmount('')
      requestAnimationFrame(() => amountInput.current?.focus())
    }
  }

  const pickBlob = useImagePicker()

  function attachCover(file?: File) {
    if (!file || imageTask.busy || task.busy) return
    void imageTask.run(async () => adjust(await pickBlob(file)))
  }

  function pickCover(event: ChangeEvent<HTMLInputElement>) {
    attachCover(event.currentTarget.files?.[0])
    event.currentTarget.value = ''
  }

  return (
    <>
    <Sheet title={item ? '编辑契约' : '新增契约'} close={requestClose} busy={task.busy || imageTask.busy}>
      <form className="sheet-form subscription-form" onSubmit={event => {
        event.preventDefault()
        if (imageTask.busy) return
        void task.run(async () => {
          const amountMinor = parseAmount(amount, currencyDigits(currency))
          if (!amountMinor) throw new Error('请输入大于 0 的有效金额')
          if (!validPeriod(period)) throw new Error('请填写有效天数')
          const periodsValue = totalPeriods.trim() ? Number(totalPeriods.trim()) + paidCount : undefined
          if (periodsValue !== undefined && (!Number.isInteger(periodsValue) || periodsValue < 1 || (periodsValue <= paidCount && item?.status !== 'cancelled') || periodsValue > 600)) {
            throw new Error('剩余期数请填写 1 到 ' + (600 - paidCount) + ' 的整数')
          }
          const updated = await repository.saveSubscription({
            name, icon: appearance.icon, color: appearance.color, amountMinor, currency, period,
            startedAt: startedAt || undefined, endDate: endDate || undefined, nextRenewalDate, renewalDay: isMonthly ? monthlyDay : undefined,
            trialEndDate: item?.trialEndDate ?? '', categoryId, itemId,
            reminderDays: reminder, totalPeriods: periodsValue, note: note.trim(), status: item?.status ?? 'active',
            lastUsedDate: item?.lastUsedDate ?? '',
            coverCrop,
            ...(imageId !== item?.imageId ? { imageId } : {}),
          }, item)
          saved(updated)
        })
      }}>
        <div className="sheet-scroll subscription-editor-fields">
          <div className="subscription-name-row" onBlur={event => {
            if (!event.currentTarget.contains(event.relatedTarget)) setSearchPresets(false)
          }} onKeyDown={event => {
            if (event.nativeEvent.isComposing || !matchedPresets.length) return
            if (event.key === 'Escape') {
              event.preventDefault()
              setSearchPresets(false)
            } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault()
              const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('.contract-suggestions button')]
              const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
              buttons[event.key === 'ArrowDown' ? (index + 1) % buttons.length : index <= 0 ? buttons.length - 1 : index - 1].focus()
            }
          }}>
            <button className="subscription-icon-trigger" type="button" aria-label="更换图标或封面" title="更换图标或封面"
              disabled={task.busy} onClick={() => setPickingAppearance(true)}>
              <SubscriptionBadge appearance={{ ...appearance, imageId }} size={36} />
            </button>
            <input required maxLength={40} aria-label="契约名称" placeholder="契约名称" autoComplete="off" value={name}
              onFocus={() => setSearchPresets(!subscriptionPresets.some(preset => preset.name === name))}
              onChange={event => { setName(event.currentTarget.value); setSearchPresets(true) }} />
            {!item && <button type="button" className="contract-template-trigger" onClick={() => {
              setSearchPresets(false)
              setPickingPreset(true)
            }}><Icon name="book" size={17}/>模板</button>}
            {!!matchedPresets.length && <div className="contract-suggestions" role="group" aria-label="匹配的契约模板">
              {matchedPresets.map(preset => <button type="button" key={preset.name}
                onMouseDown={event => event.preventDefault()} onClick={() => applyPreset(preset)}>
                <RecordIcon name={preset.icon} size={26}/>
                <strong>{preset.name}</strong>
                <PresetPrice preset={preset}/>
              </button>)}
            </div>}
          </div>

          {duplicate && <div className="duplicate-contract-hint" role="status">
            <span>已有同名契约「{duplicate.name}」</span>
            {openExisting && <button type="button" className="secondary-button" onClick={() => openExisting(duplicate)}>查看已有</button>}
          </div>}

          <div className="subscription-amount-field">
            <div className="subscription-field-heading full-field">
              <label htmlFor={amountId}>每期金额</label>
              {currency !== 'CNY' && <button type="button" className="contract-rate" aria-label="修改参考汇率" onClick={() => setFxOpen(true)}>
                <span>{cnyFen > 0 ? '约 ' + compactMoney(cnyFen) : '汇率'}</span>
                <Icon name="caret-right" size={12}/>
              </button>}
            </div>
            <input id={amountId} ref={amountInput} required inputMode="decimal" placeholder="0" value={amount}
              onChange={event => { amountTouched.current = true; setAmount(event.currentTarget.value) }} />
            <OptionField title="选择币种" aria-label="币种" columns={2} value={currency}
              options={currencies.map(code => ({ value: code, label: code, hint: currencyLabels[code] }))}
              onChange={next => { amountTouched.current = true; setCurrency(next as Currency) }} />
          </div>

          <div className="field">扣款方式
            <PeriodPicker value={period} change={selectPeriod}/>
          </div>
          <div className="contract-dates">
            {isMonthly && <label className="field">每月{action}日
              <DateField mode="day" title={'每月' + action + '日'} value={String(monthlyDay)} onChange={value => selectMonthlyDay(Number(value))}/>
            </label>}
            {typeof period === 'string' && <label className="field">开通日期
              <DateField title="开通日期" value={startedAt} max={today} clearable onChange={value => {
                setStartedAt(value)
                dateTouched.current = !!value
                if (value && validPeriod(period)) setRenewal(defaultNextRenewal(value,period))
              }}/>
            </label>}
            <label className="field">下次{typeof period === 'string' ? '到期' : action}
              <DateField title="下次扣款日期" value={nextRenewalDate} future onChange={value => {
                if (!isMonthly || (!item && !dateTouched.current)) setPreferredDay(Number(value.slice(8)))
                setRenewal(value); dateTouched.current = true
              }}/>
            </label>
          </div>
          <label className="field">到期提醒<Select value={String(reminder)} onChange={event => setReminder(Number(event.currentTarget.value))}>
            {reminderChoices.map(days => <option key={days} value={days}>{days === 0 ? '当天提醒' : `提前 ${days} 天`}</option>)}
          </Select></label>
          <details className="subscription-options">
            <summary><span>更多设置</span>{optionsSummary && <small>{optionsSummary}</small>}</summary>
            <div className="field-grid">
              <label className="field">支出分类<Select value={categoryId} onChange={event => { setCategory(event.currentTarget.value); setItemId(undefined) }}>
                {categories.map(row => <option key={row.id} value={row.id}>{row.name}{row.disabled && ' · 已停用'}</option>)}
              </Select></label>
              {!!projects.length && <label className="field">项目<Select value={itemId ?? ''}
                onChange={event => setItemId(event.currentTarget.value || undefined)}>
                <option value="">不选项目</option>
                {projects.map(row => <option key={row.id} value={row.id}>{row.name}{row.disabled && ' · 已停用'}</option>)}
              </Select></label>}
              {typeof period !== 'string' && <label className="field">开始日期<DateField title="开始日期" value={startedAt} max={today} clearable onChange={setStartedAt} /></label>}
              <label className="field">结束日期<DateField title="结束日期" value={endDate} future clearable onChange={setEndDate} /></label>
              <label className="field">剩余期数<input inputMode="numeric" maxLength={3} placeholder="不限"
                value={totalPeriods} onChange={event => setTotalPeriods(event.currentTarget.value.replace(/\D/g, ''))} /></label>
              <label className="field full-field">备注<input value={note} maxLength={200} placeholder="选填"
                onChange={event => setNote(event.currentTarget.value)} /></label>
            </div>
          </details>
          {task.error && <p className="form-error full-field" role="alert">{task.error}</p>}
        </div>
        <footer className="sheet-footer"><button type="submit" className="primary-button" disabled={task.busy || imageTask.busy}>
          {task.busy ? '保存中…' : duplicate ? '仍新增契约' : '保存契约'}
        </button></footer>
      </form>
    </Sheet>
    <DialogPresence>{pickingPreset && <PresetPicker select={applyPreset} close={() => setPickingPreset(false)}/>}</DialogPresence>
    <DialogPresence>{fxOpen && <ExchangeRates subscriptions={data.subscriptions} currency={currency} close={() => setFxOpen(false)} notify={notify} />}</DialogPresence>
    <DialogPresence>{pickingAppearance && <Sheet key="subscription-appearance" title="卡面与图标" busy={imageTask.busy}
      close={() => setPickingAppearance(false)}>
      <div className="subscription-appearance" onPaste={event => {
        const file = Array.from(event.clipboardData.files).find(item => item.type.startsWith('image/'))
          ?? Array.from(event.clipboardData.items).find(item => item.kind === 'file' && item.type.startsWith('image/'))?.getAsFile()
        if (file || (event.target instanceof Element && event.target.closest('.subscription-cover-paste'))) event.preventDefault()
        if (file) { setCoverTab('cover'); attachCover(file) }
      }}>
        <div className="sheet-scroll icon-library">
          <SwitchTabs label="卡面方式" options={{ icon: '图标', cover: '自定义封面' }} value={coverTab} onChange={setCoverTab}/>
          {coverTab === 'cover' ? <section className="subscription-cover-picker" aria-label="契约封面" data-dragging={coverDragging} onDragOver={event => {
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
              {imageId ? <button type="button" className="cover-adjust" onClick={() => adjust(imageId)}>
                <StoredImage imageId={imageId} alt="" draggable={false} /><span className="subscription-cover-hint">调整封面</span>
              </button> : <>
                <div className="subscription-cover-paste" role="textbox" aria-label="粘贴图片" inputMode="none" spellCheck={false}
                  contentEditable={!imageTask.busy} onBeforeInput={event => event.preventDefault()}
                  onInput={event => event.currentTarget.replaceChildren()} />
                <div className="subscription-cover-actions subscription-cover-inline">
                  <label className="secondary-button upload-field"><Icon name="upload" size={16} />{imageTask.busy ? '处理中…' : '选图'}
                    <input type="file" accept="image/*" aria-label="选图" disabled={imageTask.busy} onChange={pickCover} />
                  </label>
                  <label className="secondary-button upload-field"><RecordIcon name="camera" size={17} />拍照
                    <input type="file" accept="image/*" capture="environment" aria-label="拍照" disabled={imageTask.busy} onChange={pickCover} />
                  </label>
                </div>
                <span className="subscription-cover-desktop-hint" aria-hidden="true">也可粘贴或拖入图片</span>
              </>}
            </div>
            {imageId && <div className="subscription-cover-actions">
              <label className="secondary-button upload-field"><Icon name="upload" size={16} />换图
                <input type="file" accept="image/*" aria-label="换图" disabled={imageTask.busy} onChange={pickCover} />
              </label>
              <label className="secondary-button upload-field"><RecordIcon name="camera" size={17} />拍照
                <input type="file" accept="image/*" capture="environment" aria-label="拍照" disabled={imageTask.busy} onChange={pickCover} />
              </label>
              <button type="button" className="secondary-button danger-text" disabled={imageTask.busy}
                onClick={() => { replaceImage(undefined); imageTask.clearError() }}>清除封面</button>
            </div>}
            {imageTask.error && <p className="form-error" role="alert">{imageTask.error}</p>}
          </section>
          : <IconPicker brandFirst value={appearance.icon} onChange={icon => {
            replaceImage(undefined)
            setCustomAppearance({ icon })
            setPickingAppearance(false)
          }}/>}
        </div>
        {coverTab === 'cover' && <footer className="sheet-footer">
          <button type="button" className="primary-button" disabled={imageTask.busy} onClick={() => setPickingAppearance(false)}>完成</button>
        </footer>}
      </div>
    </Sheet>}</DialogPresence>
    <DialogPresence>{confirmDiscard && <Confirm key="subscription-discard" title="放弃未保存的修改？"
      description="已修改的内容不会被保存。"
      actionLabel="放弃修改" close={() => setConfirmDiscard(false)}
      action={async () => { setConfirmDiscard(false); close() }} />}</DialogPresence>
    {coverEditor}
    </>
  )
}

const liftOpenSpring = { type: 'spring', stiffness: 295, damping: 24, mass: 0.86 } as const
const flipOpenSpring = { type: 'spring', stiffness: 250, damping: 24, mass: 0.9 } as const
const flipCloseTransition = { duration: 0.24, ease: motionEase } as const
const rankSlots = Array.from({ length: 10 }, (_, index) => index + 1)

function SubscriptionDetail({ item, data, today, origin, focusEvent, close, edit, recorded, editBill }: {
  item: Subscription; data: BookData; today: string; origin: CardOrigin | null; focusEvent?: SubscriptionEvent | null
  close: () => void; edit: () => void; recorded: (bill: Bill, message?: string, undo?: BillUndoInfo) => void; editBill?: (bill: Bill) => void
}) {
  const { compactMoney } = useDisplayMoney()
  const repository = useRepository()
  const dialog = useRef<HTMLDialogElement>(null)
  const tiltRef = useRef<HTMLDivElement>(null)
  const backBodyRef = useRef<HTMLDivElement>(null)
  const focusedHistoryRef = useRef<HTMLElement>(null)
  const dragRef = useRef<{
    id: number; x: number; y: number; at: number; mode: 'pending' | 'tilt' | 'scroll'; canScroll: boolean
  }>(undefined)
  const headingId = useId()
  const [present, safeToRemove] = usePresence()
  const { reduced } = useAnimationPreference()
  const [turns, setTurns] = useState(focusEvent?.paid ? 1 : 0)
  const [menuOpen, setMenuOpen] = useState(false)
  const [payment, setPayment] = useState<Subscription | null>(null)
  const [confirm, setConfirm] = useState<'cancel' | 'delete' | 'skip' | null>(null)
  const task = useAction()
  const exited = useRef(false)
  const finishExit = useCallback(() => {
    if (exited.current) return
    exited.current = true
    if (dialog.current?.open) dialog.current.close()
    safeToRemove?.()
  }, [safeToRemove])

  const side: 'front' | 'back' = Math.abs(turns) % 2 === 1 ? 'back' : 'front'

  const back = () => {
    if (menuOpen) { setMenuOpen(false); return }
    if (!task.busy && !payment && !confirm) close()
  }
  useBackHandler(present && !payment && !confirm, back)

  useLayoutEffect(() => {
    const element = dialog.current
    if (!element) return
    if (!element.open) element.showModal()
    return () => { if (element.open) element.close() }
  }, [])

  useLayoutEffect(() => {
    if (present) return
    if (reduced || !dialog.current?.open) {
      finishExit()
      return
    }
    const timer = window.setTimeout(finishExit, 420)
    return () => window.clearTimeout(timer)
  }, [finishExit, present, reduced])

  const launch = useMemo(() => {
    if (!origin || typeof window === 'undefined') return null
    const vw = window.innerWidth
    const vh = window.innerHeight
    const targetWidth = Math.min(vw * 0.92, 368)
    return {
      x: origin.x + origin.width / 2 - vw / 2,
      y: origin.y + origin.height / 2 - (vh / 2 - 28),
      scale: Math.max(0.45, Math.min(0.95, origin.width / targetWidth)),
    }
  }, [origin])

  const history = useMemo(
    () => data.renewals.filter(row => row.subscriptionId === item.id).sort((a, b) => b.dueDate.localeCompare(a.dueDate)),
    [data.renewals, item.id],
  )
  const historyIds = useMemo(() => history.map(row => row.id), [history])
  const billsById = useBillsByIds(historyIds)
  const active = item.status === 'active'
  const daysUntil = daysBetween(today, item.nextRenewalDate)
  const category = data.categories.find(row => row.id === item.categoryId)
  const kind = contractKind(item.name, item.icon)
  const remaining = remainingPeriods(item, history.length)
  const status = statusLabels[item.status]
  const afterSkip = confirm === 'skip' ? nextRenewal(item.nextRenewalDate, item.period, item.renewalDay) : ''
  const afterRemaining = afterSkip ? remainingPeriods({ ...item, nextRenewalDate: afterSkip }, history.length) : remaining
  const skipResult = !afterRemaining
    ? '跳过后契约结束。'
    : Number.isFinite(remaining)
      ? `剩余 ${afterRemaining} 期，下次${kind.action}日期为 ${afterSkip}。`
      : `下次${kind.action}日期为 ${afterSkip}。`
  const earlierPeriodPending = !!focusEvent && !focusEvent.paid && active && focusEvent.date > item.nextRenewalDate
  const focusedRenewalId = focusEvent?.paid ? focusEvent.id : ''
  useEffect(() => {
    if (!focusedRenewalId) return
    const frame = requestAnimationFrame(() => {
      focusedHistoryRef.current?.scrollIntoView({ block: 'nearest' })
    })
    return () => cancelAnimationFrame(frame)
  }, [focusedRenewalId])
  const cancelMessage = kind.action === '续费' ? '结束后会停止提醒。请在服务商处关闭自动续费。' : '结束后会停止这项契约的提醒。'
  const rank = subscriptionRank(item, history, today)
  const amountFen = toCnyFen(item.amountMinor, item.currency)
  const paidText = compactMoney(history.reduce((sum, row) => sum + row.amountFen, 0))
  const priceText = compactMoney(item.amountMinor,item.currency)
  const [records, setRecords] = useState<string>()
  const [resume, setResume] = useState('')
  const startResume = () => {
    setMenuOpen(false)
    if (item.nextRenewalDate < today) setResume(resumeDate(item,today))
    else void task.run(() => changeStatus('active'))
  }
  const due = active && daysUntil <= 0
  const stampState = !active ? 'inactive' : due ? 'due' : 'pending'
  const stampText = !active ? status : dueLabel(daysUntil)
  const reminderText = item.reminderDays === 0 ? '当天提醒' : `提前 ${item.reminderDays} 天`
  const frontTicket: BinderEntry = {
    subscription: item, daysUntil, amountFen, due,
    trial: trialNotice(item, data.renewals, today), ...rank,
  }
  const changeStatus = (status: SubscriptionStatus) => repository.updateSubscription(item.id, { status })

  const resetTilt = useCallback(() => {
    const element = tiltRef.current
    if (!element) return
    delete element.dataset.dragging
    element.style.setProperty('--tilt-x', '0deg')
    element.style.setProperty('--tilt-y', '0deg')
    element.style.setProperty('--shift-x', '0px')
    element.style.setProperty('--shift-y', '0px')
    element.style.setProperty('--glint-x', '0%')
    element.style.setProperty('--glint-y', '0%')
    element.style.setProperty('--glint-alpha', '0')
  }, [])

  const flipBy = useCallback((delta: number) => {
    if (task.busy) return
    setMenuOpen(false)
    triggerFeedback('card')
    setTurns(current => current + delta)
  }, [task.busy])

  function startPlay(event: PointerEvent<HTMLDivElement>) {
    if (menuOpen) setMenuOpen(false)
    if (reduced || !present || !event.isPrimary || event.button !== 0) return
    const target = event.target instanceof Element ? event.target : null
    if (target?.closest('button, a, input, select')) return
    const body = backBodyRef.current
    const inBody = side === 'back' && !!target?.closest('.card-back-body')
    const canScroll = inBody && !!body && body.scrollHeight > body.clientHeight + 2
    dragRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY, at: event.timeStamp, mode: 'pending', canScroll }
  }

  function movePlay(event: PointerEvent<HTMLDivElement>) {
    const state = dragRef.current
    const element = tiltRef.current
    if (!state || !element || event.pointerId !== state.id || state.mode === 'scroll') return
    const dx = event.clientX - state.x
    const dy = event.clientY - state.y
    if (state.mode === 'pending') {
      if (Math.max(Math.abs(dx), Math.abs(dy)) <= 6) return
      if (state.canScroll && Math.abs(dy) > Math.abs(dx) * 1.15) {
        state.mode = 'scroll'
        return
      }
      state.mode = 'tilt'
      element.dataset.dragging = 'true'
      element.setPointerCapture(event.pointerId)
    }
    const nx = Math.max(-1, Math.min(1, dx / 130))
    const ny = Math.max(-1, Math.min(1, dy / 130))
    const tiltY = Math.max(-52, Math.min(52, dx * 0.36))
    const tiltX = Math.max(-16, Math.min(16, -dy * 0.14))
    const shiftX = Math.max(-14, Math.min(14, dx * 0.08))
    const shiftY = Math.max(-10, Math.min(10, dy * 0.06))
    const glintAlpha = Math.min(0.62, Math.hypot(nx, ny) * 0.68)
    element.style.setProperty('--tilt-x', tiltX.toFixed(2) + 'deg')
    element.style.setProperty('--tilt-y', tiltY.toFixed(2) + 'deg')
    element.style.setProperty('--shift-x', shiftX.toFixed(1) + 'px')
    element.style.setProperty('--shift-y', shiftY.toFixed(1) + 'px')
    element.style.setProperty('--glint-x', (nx * 56).toFixed(1) + '%')
    element.style.setProperty('--glint-y', (ny * 30).toFixed(1) + '%')
    element.style.setProperty('--glint-alpha', glintAlpha.toFixed(2))
  }

  function endPlay(event: PointerEvent<HTMLDivElement>) {
    const state = dragRef.current
    if (!state || event.pointerId !== state.id) return
    dragRef.current = undefined
    resetTilt()
    if (event.type !== 'pointerup' || state.mode !== 'tilt') return
    const dx = event.clientX - state.x
    const distance = Math.abs(dx)
    const velocity = distance / Math.max(1, event.timeStamp - state.at)
    if (distance > 64 || (distance >= 28 && velocity > 0.52)) {
      flipBy(dx > 0 ? 1 : -1)
    }
  }

  const stageInitial = reduced ? { opacity: 0 }
    : launch ? { x: launch.x, y: launch.y, scale: launch.scale, rotate: -2, opacity: 1 }
      : { x: 0, y: 24, scale: 0.78, rotate: 0, opacity: 0 }
  const stageAnimate = present
    ? { x: 0, y: 0, scale: 1, rotate: 0, opacity: 1 }
    : reduced ? { opacity: 0 }
      : launch ? { x: launch.x, y: launch.y, scale: launch.scale, rotate: -2, opacity: 0.12 }
        : { x: 0, y: 20, scale: 0.82, rotate: 0, opacity: 0 }
  const closeRotateY = side === 'back' ? (turns - 1) * 180 : turns * 180
  const rotorAnimate = { rotateY: !present && !reduced ? closeRotateY : turns * 180 }
  const rotorTransition = reduced ? { duration: 0 }
    : !present ? flipCloseTransition
      : flipOpenSpring
  const urgentPay = active && daysUntil <= quickPayDays
  const compactActions = urgentPay || !active
  const subDialogOpen = !!payment || !!confirm

  return (
    <>
      <dialog ref={dialog} className="subscription-flip-dialog" aria-labelledby={headingId} aria-modal="true"
        data-sheet-state={present ? 'open' : 'closing'}
        onCancel={event => { event.preventDefault(); if (present && !subDialogOpen) back() }}
        onClick={event => {
          if (!present || task.busy || subDialogOpen) return
          const target = event.target instanceof Element ? event.target : null
          if (menuOpen && !target?.closest('.card-dock-menu-wrap')) {
            setMenuOpen(false)
            return
          }
          if (event.target === event.currentTarget || target?.matches('.subscription-flip-shell, .subscription-flip-stage')) {
            close()
          }
        }}>
        <div className="subscription-flip-shell" inert={!present || subDialogOpen}>
          <div className="subscription-flip-stage">
            <m.div className="subscription-flip-positioner"
              initial={stageInitial} animate={stageAnimate}
              transition={reduced ? { duration: 0.12 } : present ? liftOpenSpring : flipCloseTransition}
              onAnimationComplete={() => { if (!present) finishExit() }}>
              <div ref={tiltRef} className="subscription-flip-tilt"
                onPointerDown={startPlay} onPointerMove={movePlay}
                onPointerUp={endPlay} onPointerCancel={endPlay}
                onLostPointerCapture={event => { if (event.target === event.currentTarget) endPlay(event) }}>
                <m.div className="subscription-flip-rotor"
                  initial={false} animate={rotorAnimate}
                  transition={rotorTransition}>

                  {/* 卡片正面（纯净收藏卡） */}
                  <div className="subscription-flip-face subscription-flip-face-front" data-tier={rank.tier}
                    data-active={side === 'front' || undefined} inert={side !== 'front'}>
                    <BinderCard ticket={frontTicket} category={category?.name} />
                    <span className="card-inspect-glint" aria-hidden="true" />
                  </div>

                  {/* 卡片背面（纯净高密度契约档案） */}
                  <article className="subscription-flip-face subscription-flip-face-back" data-tier={rank.tier}
                    data-active={side === 'back' || undefined} inert={side !== 'back'}>
                    <div className="card-back-inner">
                      <header className="card-back-header">
                        <div className="card-back-title">
                          <SubscriptionBadge appearance={item} size={30} />
                          <div className="card-back-heading">
                            <h2 id={headingId}>{item.name}</h2>
                            <span className="card-back-sub">{status}</span>
                          </div>
                        </div>
                        <span className="card-back-serial">{category?.name ?? '未分类'}</span>
                      </header>

                      <section className="card-back-hero" aria-label="扣费节奏与金额">
                        <div className="card-back-amount-row">
                          <div className="card-back-price">
                            <strong style={{ '--back-price-width': priceText.length * .66 } as CSSProperties}>{priceText}</strong>
                            <span>/{cycleUnit(item.period)}</span>
                            {item.currency !== 'CNY' && <small className="card-back-fx">≈ {compactMoney(amountFen)}</small>}
                          </div>
                          <span className="subscription-stamp" data-payment={stampState}>{stampText}</span>
                        </div>
                        <div className="card-back-rhythm">
                          <Icon name="calendar-clock" size={15} className="card-back-rhythm-icon" />
                          <strong>{billingRhythm(item)}</strong>
                          <span className="card-back-rhythm-stripes" aria-hidden="true" />
                        </div>
                      </section>

                      <div ref={backBodyRef} className="card-back-body">
                        {earlierPeriodPending && <p className="card-back-period-notice" role="status">
                          <Icon name="bell" size={14} active />
                          <span>点选的是 {shortDate(focusEvent.date)} 期，按顺序先处理 {shortDate(item.nextRenewalDate)} 期</span>
                        </p>}

                        <div className="card-back-metrics">
                          <div>
                            <span>下次{kind.action}</span>
                            <strong>{active ? item.nextRenewalDate.slice(5) : status}</strong>
                            <small>{active ? `${item.nextRenewalDate.slice(0, 4)} · ${shortWeekday(item.nextRenewalDate)}` : '已停扣'}</small>
                          </div>
                          <div>
                            <span>累计已付</span>
                            <strong style={{ fontSize: `min(1.06rem, ${140 / paidText.length}cqi)` }}>{paidText}</strong>
                            {Number.isFinite(remaining) && <small>已扣 {history.length} 期</small>}
                          </div>
                          {Number.isFinite(remaining) ? <div>
                            <span>剩余期数</span>
                            <strong>{remaining} 期</strong>
                            <small>{remaining > 0 ? compactMoney(remaining * amountFen) : '已结清'}</small>
                          </div> : <div>
                            <span>已缴期数</span>
                            <strong>{history.length} 期</strong>
                          </div>}
                        </div>

                        <section className="card-back-history" aria-label={kind.action + '记录'}>
                          <button type="button" className="card-back-history-head" onClick={() => setRecords('')}>
                            <h3>缴费记录</h3>
                            <span>{history.length ? history.length + ' 笔' : '添加记录'} <Icon name="caret-right" size={14}/></span>
                          </button>
                          {history.length > 0 && <div className="card-back-history-list">
                            {history.filter((r,i) => i < 3 || r.id === focusedRenewalId).map(row => {
                              const linkedBill = billsById.get(row.id)
                              const focused = focusedRenewalId === row.id
                              const content = <>
                                <span className="card-back-history-date">
                                  <b>{compactDate(row.dueDate, today)} 期</b>
                                  <small>{compactDate(row.paidDate, today)} 实付{linkedBill ? '' : ' · 账单已删'}</small>
                                </span>
                                <span className="card-back-history-right">
                                  <strong>{compactMoney(row.amountFen)}</strong>
                                  {linkedBill && editBill && <Icon name="caret-right" size={14} />}
                                </span>
                              </>
                              return <button key={row.id} type="button"
                                ref={focused ? element => { focusedHistoryRef.current = element } : undefined}
                                className="card-back-history-row card-back-history-link"
                                data-focused={focused || undefined}
                                onClick={() => setRecords(row.id)}>
                                {content}
                              </button>
                            })}
                          </div>}
                        </section>

                        <dl className="card-back-specs">
                          <div><dt>支出分类</dt><dd>{category?.name ?? '未分类'}</dd></div>
                          <div><dt>到期提醒</dt><dd>{reminderText}</dd></div>
                          <div><dt>开始日期</dt><dd>{rank.startedAt || '未设置'}</dd></div>
                        </dl>
                        {(item.endDate || item.totalPeriods || item.note) && <dl className="card-back-extra">
                          {item.endDate && <div className={item.totalPeriods ? undefined : 'card-back-full'}><dt>结束日期</dt><dd>{item.endDate}</dd></div>}
                          {item.totalPeriods && <div className={item.endDate ? undefined : 'card-back-full'}><dt>总期数</dt><dd>{item.totalPeriods} 期</dd></div>}
                          {item.note && <div className="card-back-note"><dt>备注</dt><dd>{item.note}</dd></div>}
                        </dl>}

                        <div className="card-back-rank-bar" aria-label={`${rankLabel(rank)}，已缔结 ${rank.months} 个月`}>
                          <span className="card-back-rank-badge">{rankLabel(rank)}</span>
                          <span className="card-back-rank-pips" aria-hidden="true">
                            {rankSlots.map(slot => <i key={slot} data-filled={slot <= rank.rank || undefined} />)}
                          </span>
                          <small>{rank.months ? rank.months + '个月' : '未满1个月'}</small>
                        </div>
                      </div>
                    </div>
                    <span className="card-inspect-glint" aria-hidden="true" />
                  </article>
                </m.div>
              </div>
            </m.div>
          </div>

          {/* 外部单行漫画风操作栏：粗黑描边 + 硬阴影，贴合全站波普质感 */}
          <m.footer className="subscription-flip-dock"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 14 }}
            animate={present ? { opacity: 1, y: 0 } : { opacity: 0, y: 10 }}
            transition={reduced ? { duration: 0.1 } : { duration: 0.22, ease: motionEase }}>
            {task.error && <p className="form-error card-dock-error" role="alert">{task.error}</p>}
            <div className="card-dock-bar" data-urgent={urgentPay || undefined} role="toolbar" aria-label="契约操作">
              <button type="button" className={compactActions ? 'icon-button card-dock-icon' : 'secondary-button card-dock-pill'}
                disabled={task.busy} aria-label="编辑契约" onClick={() => { setMenuOpen(false); edit() }}>
                <Icon name="edit" size={16} />
                {!compactActions && <span>编辑</span>}
              </button>

              {!active && <button type="button" className="primary-button card-dock-pay" disabled={task.busy}
                onClick={item.status === 'paused' ? startResume : () => setRecords('')}>{item.status === 'paused' ? '恢复契约' : '缴费记录'}</button>}
              {urgentPay && <button type="button" className="primary-button card-dock-pay"
                disabled={task.busy} onClick={() => { setMenuOpen(false); setPayment(item) }}>
                {earlierPeriodPending
                  ? `先补 ${shortDate(item.nextRenewalDate)} 这期`
                  : daysUntil <= 0 ? paymentLabel(item) + '并记账' : `${paymentLabel(item)}（${dueLabel(daysUntil)}）`}
              </button>}

              <button type="button" className={compactActions ? 'icon-button card-dock-icon' : 'primary-button card-dock-pill'}
                disabled={task.busy} aria-label={side === 'back' ? '翻到正面' : '翻到背面'} onClick={() => flipBy(1)}>
                <Icon name="flip" size={19} />
                {!compactActions && <span>翻转</span>}
              </button>

              <div className="card-dock-menu-wrap">
                <button type="button" className="icon-button card-dock-icon" disabled={task.busy}
                  aria-label="更多操作" aria-haspopup="menu" aria-expanded={menuOpen}
                  onClick={() => { triggerFeedback('select'); setMenuOpen(open => !open) }}>
                  <Icon name="more" size={20} />
                </button>
                {menuOpen && <div className="card-dock-popover" role="menu" aria-label="更多管理操作">
                  {active && !urgentPay && <button type="button" role="menuitem" disabled={task.busy}
                    onClick={() => { setMenuOpen(false); setPayment(item) }}>
                    <Icon name="check-circle" size={16} /><span>提前{paymentLabel(item)}并记账</span>
                  </button>}
                  {active && <button type="button" role="menuitem" disabled={task.busy}
                    onClick={() => { setMenuOpen(false); setConfirm('skip') }}>
                    <Icon name="caret-right" size={16} /><span>跳过本期</span>
                  </button>}
                  {item.status !== 'cancelled' ? <>
                    {active && <button type="button" role="menuitem" disabled={task.busy}
                      onClick={() => { setMenuOpen(false); void task.run(() => changeStatus('paused')) }}>
                      <Icon name="pause" size={16} /><span>暂停契约</span>
                    </button>}
                    <button type="button" role="menuitem" disabled={task.busy}
                      onClick={() => { setMenuOpen(false); setConfirm('cancel') }}>
                      <Icon name="prohibit" size={16} /><span>结束契约</span>
                    </button>
                  </> : remaining > 0 && <button type="button" role="menuitem" disabled={task.busy}
                    onClick={startResume}>
                    <Icon name="play" size={16} /><span>重新启用契约</span>
                  </button>}
                  <button type="button" role="menuitem" className="danger-text" disabled={task.busy}
                    onClick={() => { setMenuOpen(false); setConfirm('delete') }}>
                    <Icon name="delete" size={16} /><span>删除契约</span>
                  </button>
                </div>}
              </div>

              <button type="button" className="icon-button card-dock-icon card-dock-close" disabled={task.busy}
                aria-label="关闭" onClick={close}>
                <Icon name="close" size={18} />
              </button>
            </div>
          </m.footer>
        </div>
      </dialog>

      <DialogPresence>{records !== undefined && <PaymentHistory item={item} data={data} today={today}
        initial={history.find(r => r.id === records)} editBill={editBill} close={() => setRecords(undefined)}/>}</DialogPresence>
      <DialogPresence>{resume && <Sheet title="恢复契约" compact close={() => setResume('')} busy={task.busy}>
        <div className="sheet-scroll payment-list">
          <label className="field">下次{kind.action}<DateField title="下次日期" value={resume} future onChange={setResume}/></label>
          <button className="secondary-button" onClick={() => setResume(item.nextRenewalDate)}>从 {item.nextRenewalDate} 补记</button>
          {task.error && <p className="form-error">{task.error}</p>}
        </div>
        <footer className="sheet-footer"><button className="primary-button" disabled={task.busy} onClick={() => void task.run(async () => {
          await repository.updateSubscription(item.id,{status:'active',nextRenewalDate:resume})
          setResume('')
        })}>确认恢复</button></footer>
      </Sheet>}</DialogPresence>
      <DialogPresence>{payment && <PaymentEditor key="subscription-payment"  item={payment} today={today}
        paidCount={history.length}
        allowEarly={payment.nextRenewalDate > today} close={() => setPayment(null)}
        recorded={(bill, message, undo) => { setPayment(null); recorded(bill, message, undo) }} />}</DialogPresence>
      <DialogPresence>{confirm && <Confirm key="subscription-action" title={confirm === 'skip' ? `跳过「${item.name}」本期？` : confirm === 'cancel' ? `结束「${item.name}」？` : `删除「${item.name}」？`}
        description={confirm === 'skip'
          ? `${item.nextRenewalDate} 这期不记账。${skipResult}`
          : confirm === 'cancel' ? cancelMessage
          : history.length ? '移除契约和扣款记录，保留账单。' : '这项契约将从列表移除。'}
        actionLabel={confirm === 'skip' ? '确认跳过' : confirm === 'cancel' ? '确认结束' : '删除契约'}
        close={() => setConfirm(null)} action={async () => {
          if (confirm === 'skip') { await repository.skipRenewal(item); return }
          if (confirm === 'cancel') await changeStatus('cancelled')
          else { await repository.deleteSubscription(item); close() }
        }} />}</DialogPresence>
    </>
  )
}

function PaymentEditor({ item, today, paidCount, allowEarly = false, close, recorded }: {
  item: Subscription; today: string; paidCount: number; allowEarly?: boolean; close: () => void
  recorded: (bill: Bill, message?: string, undo?: BillUndoInfo) => void
}) {
  const repository = useRepository()
  const [amount, setAmount] = useState(inputAmount(toCnyFen(item.amountMinor, item.currency)))
  const [date, setDate] = useState(today)
  const { action } = contractKind(item.name, item.icon)
  const task = useAction()
  const overdue = item.nextRenewalDate < today
  const [nextDate, setNextDate] = useState(() => nextRenewal(item.nextRenewalDate,item.period,item.renewalDay))
  const hasMore = remainingPeriods({ ...item, nextRenewalDate: nextDate }, paidCount + 1) > 0
  return (
    <Sheet title={paymentLabel(item) + '并记账'} close={close} busy={task.busy} compact>
      <form className="sheet-form subscription-form" onSubmit={event => {
        event.preventDefault()
        void task.run(async () => {
          const amountFen = parseAmount(amount)
          if (!amountFen) throw new Error(item.currency === 'CNY' ? '请输入大于 0 的实扣金额' : '请输入大于 0 的人民币实扣金额')
          const dueDate = item.nextRenewalDate
          const { bill, undo } = await repository.confirmRenewalWithUndo(item, amountFen, date, allowEarly, nextDate)
          const periodText = `${compactMoney(bill.amountFen)} · ${shortDate(dueDate)} 期`
          const message = hasMore && nextDate <= today
            ? `已记 ${periodText}，${shortDate(nextDate)} 仍待记`
            : `已记 ${periodText}`
          recorded(bill, message, undo)
        })
      }}>
        <div className="sheet-scroll field-grid">
          <p className="payment-context full-field"><strong>{item.name}</strong><span>正在处理 {shortDate(item.nextRenewalDate)} 期 · {compactMoney(item.amountMinor, item.currency)}</span></p>
          <label className="field full-field">{item.currency !== 'CNY' ? '人民币实扣金额' : action === '还款' ? '还款金额' : '实扣金额'}<input required inputMode="decimal" value={amount}
            onChange={event => setAmount(event.currentTarget.value)} /></label>
          <div className="field full-field">
            <span className="subscription-field-heading">
              <span>实付日</span>
              {overdue && date !== item.nextRenewalDate && <button type="button" className="payment-use-due"
                onClick={() => { triggerFeedback('key'); setDate(item.nextRenewalDate) }}>用到期日（{shortDate(item.nextRenewalDate)}）</button>}
            </span>
            <DateField title="实付日" value={date} max={today} onChange={setDate} />
          </div>
          {typeof item.period === 'string' && overdue && (!item.totalPeriods || paidCount + 1 < item.totalPeriods)
            ? <label className="field full-field"><span className="subscription-field-heading">下次到期
                {date > item.nextRenewalDate && <button className="payment-use-due" type="button"
                  onClick={() => setNextDate(defaultNextRenewal(date,item.period))}>从实付日起算</button>}</span>
                <DateField title="下次到期" value={nextDate} future onChange={setNextDate}/>
                {!hasMore && <small>本期缴费后结束</small>}</label>
            : <strong className="full-field">{hasMore ? '下次' + action + ' · ' + nextDate : '本期缴费后结束'}</strong>}
          {task.error && <p className="form-error full-field" role="alert">{task.error}</p>}
        </div>
        <footer className="sheet-footer"><button className="primary-button" type="submit" disabled={task.busy}>
          {task.busy ? '记账中…' : '确认记账'}
        </button></footer>
      </form>
    </Sheet>
  )
}
