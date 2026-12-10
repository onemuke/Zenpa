import { requestBookieNotifications } from '../native/notifications'
import { AnimatePresence, LayoutGroup, m } from 'motion/react'
import { DialogPresence, motionSpring, useAnimationPreference } from '../ui/animation'
import { useEffect, useRef, useState } from 'react'
import { currencyDigits, dayLabel, daysBetween, daysInMonth, inputAmount, money, parseAmount, shortDate, toCnyFen } from '../data/format'
import type { IconColor } from '../data/icon-catalog'
import { currencies, periodLabels, periods, statusLabels, statuses } from '../data/model'
import type { Bill, Currency, Period, Snapshot, Subscription, SubscriptionStatus } from '../data/model'
import { attentionNeeded, countdown, monthSubscriptionEvents, monthSubscriptionSummary, subscriptionAppearance, subscriptionPresets, subscriptionRank, trialNotice, upcomingTickets } from '../data/subscriptions'
import type { SubscriptionEvent } from '../data/subscriptions'
import { Confirm, Empty, MonthControl, Select, Sheet, useAction } from '../ui/controls'
import { AppearancePicker, Icon, IconBadge, RecordIcon } from '../ui/icons'
import { P4HeroTitle } from '../ui/p4'
import { useRepository } from '../ui/RepositoryProvider'

const views = { overview: '总览', calendar: '日历' } as const
const cycleUnits: Record<Period, string> = { 1: '月', 3: '季度', 6: '半年', 12: '年' }
const twoDigits = (number: number) => String(number).padStart(2, '0')
type BinderEntry = ReturnType<typeof upcomingTickets>[number] & ReturnType<typeof subscriptionRank>

function dueLabel(days: number) {
  return days === 0 ? '今日到期' : countdown(days)
}
const weekdays = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
const weekdayIndex = (date: string) => (new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7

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
  const [ticketDirection, setTicketDirection] = useState(1)
  const [month, setMonth] = useState(today.slice(0, 7))
  const [day, setDay] = useState<string | null>(null)
  const stage = useRef<HTMLElement>(null)
  const upcoming = useRef<HTMLElement>(null)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const swiped = useRef(false)
  const { reduced } = useAnimationPreference()

  const { subscriptions, renewals, accounts } = data
  const activeView = view === 'all' ? 'overview' : view
  const currentMonth = today.slice(0, 7)
  const tickets = upcomingTickets(subscriptions, renewals, today)
    .map(ticket => ({ ...ticket, ...subscriptionRank(ticket.subscription, renewals, today) }))
  const index = Math.max(0, tickets.findIndex(ticket => ticket.subscription.id === ticketId))
  const current = tickets[index]
  const dotStart = Math.max(0, Math.min(index - 2, tickets.length - 5))
  const attentionId = tickets.find(({ subscription }) => attentionNeeded(subscription, renewals, today))?.subscription.id
  const targetDue = tickets.some(({ subscription, due }) => subscription.id === attentionId && due)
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
  const accountName = (id: string) => accounts.find(account => account.id === id)?.name ?? ''
  const open = (item: Subscription) => setSelectedId(item.id)
  const changeTicket = (target: number) => {
    const ticket = tickets[target]
    if (!ticket || target === index) return
    setTicketDirection(target > index ? 1 : -1)
    setTicketId(ticket.subscription.id)
  }

  const events = monthSubscriptionEvents(subscriptions, renewals, view === 'calendar' ? month : currentMonth, today)
  const summary = monthSubscriptionSummary(events)
  const selectedDay = day ?? (events.some(event => event.date === today) ? today : events[0]?.date ?? '')
  const dayEvents = events.filter(event => event.date === selectedDay)
  const paidThisMonth = new Set(events.filter(row => row.paid).map(row => row.subscription.id))
  const annualFen = tickets.reduce((sum, { subscription, amountFen }) => sum + amountFen * (12 / subscription.period), 0)
  const monthlyCost = money(Math.round(annualFen / 12))
  const annualCost = money(annualFen)
  const visible = view === 'all' ? subscriptions.filter(item => (filter === 'all' || item.status === filter)
    && item.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
    .sort((a, b) => a.nextRenewalDate.localeCompare(b.nextRenewalDate) || a.name.localeCompare(b.name, 'zh-CN')) : []
  const eventList = (rows: SubscriptionEvent[]) => <div className="subscription-tickets">
    {rows.map(event => <TicketRow key={event.id} item={event.subscription} subtitle={[dayLabel(event.date), accountName(event.subscription.accountId)].filter(Boolean).join(' · ')}
      amountFen={event.amountFen} paid={event.paid} open={open}
      pay={!event.paid && event.date <= today && event.date === event.subscription.nextRenewalDate ? setPayment : undefined} />)}
  </div>

  return <div className="subscriptions-page">
    <P4HeroTitle title="订阅"><button className="primary-button p4-hero-action" type="button" onClick={() => setEdit('new')}>
      <Icon name="plus" size={19} />新增订阅
    </button></P4HeroTitle>
    <LayoutGroup id="subscription-tabs"><div className="segmented subscription-tabs" role="group" aria-label="订阅视角">
      {(Object.keys(views) as (keyof typeof views)[]).map(key => <button type="button" key={key}
        aria-pressed={key === activeView} onClick={() => setView(key)}>
        {key === activeView && <m.span className="subscription-tab-active" aria-hidden="true"
          layoutId={reduced ? undefined : 'active-view'} transition={motionSpring} />}
        {views[key]}
      </button>)}
    </div></LayoutGroup>

    {view === 'overview' && <>
      <section className="subscription-meter" aria-labelledby="subscription-month-title">
        <h2 id="subscription-month-title" className="binder-heading">本月订阅</h2>
        <strong className="subscription-month-amount">{money(summary.totalFen)}</strong>
        <div className="subscription-meter-detail">
          <p>已扣 {summary.paidCount} / {summary.totalCount} 笔 · 折合 {annualCost}/年</p>
          <div className="subscription-progress" role="progressbar" aria-label="本月扣款进度"
            aria-valuetext={`已扣 ${summary.paidCount} / ${summary.totalCount} 笔`}
            aria-valuenow={summary.totalCount ? Math.round(100 * summary.paidCount / summary.totalCount) : 0}>
            <span style={{ width: `${summary.totalCount ? 100 * summary.paidCount / summary.totalCount : 0}%` }} />
          </div>
          <div className="subscription-progress-labels">
            <span>已扣 <strong>{money(summary.paidFen)}</strong></span>
            <span>待扣 <strong>{money(summary.pendingFen)}</strong></span>
          </div>
        </div>
      </section>

      <section className="subscription-binder" ref={stage} tabIndex={-1} aria-labelledby="subscription-binder-title">
        <div className="binder-section-heading">
          <h2 id="subscription-binder-title" className="binder-heading">我的订阅</h2>
          <button type="button" className="binder-all" onClick={() => setView('all')}>全部 <Icon name="caret-right" size={15} /></button>
        </div>
        <div className="subscription-stage">
          {current ? <>
            <div className="subscription-fan" onPointerDown={() => { swiped.current = false }} onTouchStart={event => {
              swiped.current = false
              const finger = event.touches[0]
              touch.current = event.touches.length === 1 ? { x: finger.clientX, y: finger.clientY } : null
            }} onTouchCancel={() => { touch.current = null }} onTouchEnd={event => {
              const start = touch.current
              touch.current = null
              if (!start) return
              const finger = event.changedTouches[0]
              const dx = finger.clientX - start.x
              if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(finger.clientY - start.y)) {
                swiped.current = true
                changeTicket(index + (dx < 0 ? 1 : -1))
              }
            }} onClickCapture={event => {
              if (swiped.current && event.detail !== 0) { swiped.current = false; event.stopPropagation() }
            }}>
              {[-1, 1].map(offset => {
                const neighbor = tickets[index + offset]
                return neighbor && <button type="button" key={offset} className="subscription-side-ticket"
                  data-side={offset < 0 ? 'left' : 'right'} data-tier={neighbor.tier}
                  aria-label={`翻到 ${neighbor.subscription.name}`} onClick={() => changeTicket(index + offset)}>
                  <BinderTags ticket={neighbor} number={index + offset + 1} />
                  <span className="binder-art"><RecordIcon name={neighbor.subscription.icon || 'repeat'} size={44} /></span>
                  <strong>{neighbor.subscription.name}</strong>
                  <small>{money(neighbor.amountFen)}/{cycleUnits[neighbor.subscription.period]}</small>
                </button>
              })}
              <AnimatePresence initial={false} mode="popLayout" custom={ticketDirection}>
                <m.article className="subscription-main-ticket" key={current.subscription.id} data-tier={current.tier}
                  initial={reduced ? false : { opacity: .25, x: ticketDirection * 21, skewX: ticketDirection * -5 }}
                  animate={{ opacity: 1, x: 0, skewX: 0 }} exit="exit"
                  variants={{ exit: (direction: number) => ({ opacity: 0, x: reduced ? 0 : direction * -21, pointerEvents: 'none' }) }}
                  transition={reduced ? { duration: 0 } : motionSpring}>
                  <BinderCard ticket={current} number={index + 1} paid={paidThisMonth.has(current.subscription.id)}
                    open={() => open(current.subscription)} />
                </m.article>
              </AnimatePresence>
            </div>
            <div className="subscription-arrows">
              <button type="button" aria-label="上一张订阅卡" disabled={index === 0}
                onClick={() => changeTicket(index - 1)}><Icon name="caret-left" size={19} /></button>
              <div aria-live="polite" aria-label={`第 ${index + 1} 张，共 ${tickets.length} 张`}>
                <strong>{twoDigits(index + 1)}</strong> / {twoDigits(tickets.length)}
                <span className="binder-dots" aria-hidden="true">
                  {tickets.slice(dotStart, dotStart + 5)
                    .map(ticket => <i key={ticket.subscription.id} data-current={ticket === current} />)}
                </span>
              </div>
              <button type="button" aria-label="下一张订阅卡" disabled={index === tickets.length - 1}
                onClick={() => changeTicket(index + 1)}><Icon name="caret-right" size={19} /></button>
            </div>
          </> : <Empty icon={<Icon name="repeat" />} title="还没有使用中的订阅">
            <button type="button" className="primary-button" onClick={() => setEdit('new')}>新增订阅</button>
          </Empty>}
        </div>
      </section>

      {tickets.length > 0 && <section ref={upcoming} tabIndex={-1} aria-labelledby="subscription-upcoming-title">
        <h2 id="subscription-upcoming-title" className="binder-heading">近期扣款</h2>
        <div className="subscription-upcoming">
          {tickets.map(({ subscription, daysUntil, due, amountFen }, position) => <div className="subscription-due-card"
            key={subscription.id} data-highlight={due || position === 0}>
            <button type="button" className="subscription-due-info" onClick={() => open(subscription)}>
              <small>{due ? dueLabel(daysUntil) : `${countdown(daysUntil)} · ${Number(subscription.nextRenewalDate.slice(5, 7))}/${Number(subscription.nextRenewalDate.slice(8))}`}</small>
              <strong>{subscription.name}</strong>
            </button>
            <div className="subscription-due-payment">
              <strong>{money(amountFen)}</strong>
              {due || position === 0 ? <button type="button" onClick={() => setPayment(subscription)}>确认扣款</button> : <small>待扣</small>}
            </div>
          </div>)}
        </div>
      </section>}
    </>}

    {view === 'calendar' && <>
      <section className="card subscription-panel subscription-calendar">
        <MonthControl month={month} onChange={value => { setMonth(value); setDay(null) }} />
        <div className="subscription-month-total"><div><small>{summary.totalCount} 笔</small><strong>{money(summary.totalFen)}</strong></div>
          <small>待扣 {money(summary.pendingFen)}</small></div>
        <div className="subscription-calendar-grid">
          {weekdays.map(label => <small key={label}>{label}</small>)}
          {Array.from({ length: weekdayIndex(month + '-01') }, (_, i) => <span key={i} />)}
          {Array.from({ length: daysInMonth(month) }, (_, i) => {
            const date = month + '-' + String(i + 1).padStart(2, '0')
            const rows = events.filter(event => event.date === date)
            return <button type="button" key={date} aria-label={dayLabel(date) + (rows.length ? `，${rows.length} 笔` : '')}
              aria-current={date === today ? 'date' : undefined} aria-pressed={date === selectedDay}
              data-payment={rows.length ? (rows.every(row => row.paid) ? 'paid' : 'pending') : undefined}
              onClick={() => setDay(date === selectedDay ? '' : date)}>
              <span className="subscription-day-number">{i + 1}</span>
              {!!rows.length && <IconBadge appearance={rows[0].subscription} fallback="repeat" size={20} />}
              {rows.length > 1 && <sup>{rows.length}</sup>}
            </button>
          })}
        </div>
      </section>
      {selectedDay && <section>
        <div className="section-heading"><h2>{dayLabel(selectedDay)}{selectedDay === today && ' · 今天'}</h2>
          <span>{money(monthSubscriptionSummary(dayEvents).totalFen)}</span></div>
        {dayEvents.length ? eventList(dayEvents) : <p className="quiet-row">当天没有扣款</p>}
      </section>}
      <section>
        <div className="section-heading"><h2>本月全部</h2><span>{summary.totalCount} 笔</span></div>
        <p className="subscription-list-caption">已扣 {money(summary.paidFen)} · 待扣 {money(summary.pendingFen)}</p>
        {events.length ? eventList(events) : <div className="card"><Empty icon={<Icon name="calendar" />} title="本月没有扣款" /></div>}
      </section>
    </>}

    {view === 'all' && <>
      <div className="binder-section-heading">
        <h2 className="binder-heading">全部订阅</h2>
        <button type="button" className="binder-all" onClick={() => setView('overview')}><Icon name="arrow-left" size={16} />返回总览</button>
      </div>
      <section className="card subscription-all-summary" aria-label="订阅成本">
        <span>使用中 <strong>{tickets.length} 项</strong></span>
        <span>月均 <strong data-long={monthlyCost.length > 12}>{monthlyCost}</strong></span>
        <span>年计 <strong data-long={annualCost.length > 12}>{annualCost}</strong></span>
      </section>
      <div className="subscription-filters">
        <label className="search-field"><Icon name="search" size={18} />
          <input type="search" aria-label="搜索订阅名称" placeholder="搜索订阅" value={query} onChange={event => setQuery(event.currentTarget.value)} /></label>
        <Select aria-label="订阅状态" value={filter} onChange={event => setFilter(event.currentTarget.value as SubscriptionStatus | 'all')}>
          <option value="all">全部</option>
          {statuses.map(status => <option key={status} value={status}>{statusLabels[status]}</option>)}
        </Select>
      </div>
      {visible.length ? <div className="subscription-tickets">
        {visible.map(item => <TicketRow key={item.id} item={item} open={open} amountFen={toCnyFen(item.amountMinor, item.currency)}
          subtitle={[statusLabels[item.status], periodLabels[item.period], accountName(item.accountId)].filter(Boolean).join(' · ')} />)}
      </div> : <div className="card"><Empty icon={<Icon name="repeat" />} title={subscriptions.length ? '没有匹配的订阅' : '还没有订阅'} /></div>}
    </>}

    <DialogPresence>{selected && !edit && <SubscriptionDetail key="subscription-detail" item={selected} data={data} today={today}
      close={() => setSelectedId('')} edit={() => setEdit(selected)} recorded={recorded} />}</DialogPresence>
    <DialogPresence>{edit && <SubscriptionEditor key="subscription-editor" item={edit === 'new' ? undefined : edit} data={data} today={today}
      close={() => setEdit(null)} saved={item => { setEdit(null); setFilter('all'); setTicketId(item.id); open(item); if (item.status === 'active') void requestBookieNotifications(notify) }} />}</DialogPresence>
    <DialogPresence>{payment && <PaymentEditor key="quick-payment" item={payment} today={today} allowEarly close={() => setPayment(null)}
      recorded={bill => { setPayment(null); recorded(bill) }} />}</DialogPresence>
  </div>
}

function BinderTags({ ticket, number }: { ticket: BinderEntry; number: number }) {
  return <span className="binder-tags">
    <span>NO.{twoDigits(number)}</span>
    <span className="binder-rank">RANK {ticket.isMax ? 'MAX' : ticket.rank}</span>
  </span>
}

function BinderCard({ ticket, number, paid, open }: {
  ticket: BinderEntry; number: number; paid: boolean; open: () => void
}) {
  const { subscription, amountFen, months, daysUntil, due, trial } = ticket
  const payment = due ? 'due' : paid ? 'paid' : 'pending'
  const status = daysUntil < 0 ? '已逾期' : due ? '今日到期' : paid ? '已扣' : '待扣'
  const renewal = subscription.period === 1 ? `每月${subscription.renewalDay}日续费` : `${shortDate(subscription.nextRenewalDate)}续费`
  return <>
    <div className="binder-card-content">
      <BinderTags ticket={ticket} number={number} />
      <h3>{subscription.name}</h3>
      <div className="binder-art">
        <RecordIcon name={subscription.icon || 'repeat'} size={76} />
        <span className="subscription-stamp" data-payment={payment}>{status}</span>
      </div>
      <div className="binder-price"><strong>{money(amountFen)}</strong><span>/{cycleUnits[subscription.period]}</span></div>
      <small className="binder-renewal">
        {subscription.period !== 12 && <span>折合 {money(amountFen * (12 / subscription.period))}/年 · </span>}
        <span>{renewal}</span>
      </small>
      {trial && <small className="binder-trial">{shortDate(subscription.trialEndDate)}试用结束</small>}
    </div>
    <footer className="binder-card-footer">
      <span>已订 {months} 个月</span>
      <button type="button" onClick={open}>详情 <Icon name="caret-right" size={15} /></button>
    </footer>
  </>
}

function TicketRow({ item, subtitle, amountFen, paid, open, pay }: {
  item: Subscription; subtitle: string; amountFen: number; paid?: boolean
  open: (item: Subscription) => void; pay?: (item: Subscription) => void
}) {
  const amount = money(amountFen)
  return <div className="subscription-row">
    <button className="subscription-row-main" type="button" onClick={() => open(item)}>
      <span className="subscription-row-info"><IconBadge appearance={item} fallback="repeat" />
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

function SubscriptionEditor({ item, data, today, close, saved }: {
  item?: Subscription; data: Snapshot; today: string; close: () => void; saved: (item: Subscription) => void
}) {
  const repository = useRepository()
  const categories = data.categories.filter(row => row.type === 'expense')
  const [name, setName] = useState(item?.name ?? '')
  const [customAppearance, setCustomAppearance] = useState<{ icon: string; color?: IconColor }>()
  const [pickingAppearance, setPickingAppearance] = useState(false)
  const [currency, setCurrency] = useState<Currency>(item?.currency ?? 'CNY')
  const [amount, setAmount] = useState(item ? inputAmount(item.amountMinor, currencyDigits(item.currency)) : '')
  const [period, setPeriod] = useState<Period>(item?.period ?? 1)
  const [startedAt, setStartedAt] = useState(item ? item.startedAt ?? '' : today)
  const [nextRenewalDate, setRenewal] = useState(item?.nextRenewalDate ?? today)
  const [trialEndDate, setTrialEnd] = useState(item?.trialEndDate ?? '')
  const [categoryId, setCategory] = useState(item?.categoryId ?? (categories.find(row => row.name === '订阅服务')?.id ?? categories[0]?.id ?? ''))
  const [accountId, setAccount] = useState(item?.accountId ?? (data.accounts.find(row => !row.disabled && row.id === data.settings.defaultAccountId)?.id
    ?? data.accounts.find(row => !row.disabled)?.id ?? ''))
  const [reminder, setReminder] = useState(String(item?.reminderDays ?? 3))
  const [lastUsedDate, setLastUsedDate] = useState(item?.lastUsedDate ?? '')
  const [note, setNote] = useState(item?.note ?? '')
  const task = useAction()
  const appearance = customAppearance ?? item ?? subscriptionAppearance(name)
  return (
    <>
    <Sheet title={item ? '编辑订阅' : '新增订阅'} close={close} busy={task.busy}>
      <form className="sheet-form subscription-form" onSubmit={event => {
        event.preventDefault()
        void task.run(async () => {
          const amountMinor = parseAmount(amount, currencyDigits(currency))
          if (!amountMinor) throw new Error('请输入大于 0 的有效金额')
          const updated = await repository.saveSubscription({
            name, icon: appearance.icon, color: appearance.color, amountMinor, currency, period, startedAt: startedAt || undefined,
            nextRenewalDate, trialEndDate, categoryId, accountId,
            reminderDays: Number(reminder), note: note.trim(), status: item?.status ?? 'active', lastUsedDate,
          }, item)
          saved(updated)
        })
      }}>
        <div className="sheet-scroll field-grid">
          <div className="full-field subscription-name-field">
            <label className="field">名称<input required maxLength={40} value={name}
              onChange={event => setName(event.currentTarget.value)} /></label>
            <button className="icon-button" type="button" aria-label="更换图标和颜色" onClick={() => setPickingAppearance(true)}>
              <IconBadge appearance={appearance} fallback="repeat" size={29} />
            </button>
          </div>
          {!item && <div className="subscription-presets full-field"><strong>常见服务</strong>
            <div className="subscription-preset-list">
              {subscriptionPresets.map(preset => <button className="secondary-button" type="button" key={preset.name} onClick={() => {
                setName(preset.name); setCustomAppearance(undefined); setCurrency(preset.currency); setPeriod(preset.period)
              }}><IconBadge appearance={preset} size={22} />{preset.name}</button>)}
            </div>
          </div>}
          <label className="field">每期金额<input required inputMode="decimal" value={amount}
            onChange={event => setAmount(event.currentTarget.value)} /></label>
          <label className="field">币种<Select value={currency} onChange={event => setCurrency(event.currentTarget.value as Currency)}>
            {currencies.map(code => <option key={code}>{code}</option>)}
          </Select></label>
          <label className="field">扣费周期<Select value={period} onChange={event => setPeriod(Number(event.currentTarget.value) as Period)}>
            {periods.map(value => <option key={value} value={value}>{periodLabels[value]}</option>)}
          </Select></label>
          <label className="field">下次续费日期<input type="date" required value={nextRenewalDate}
            min="0001-01-01" max="9999-12-31" onChange={event => setRenewal(event.currentTarget.value)} /></label>
          <label className="field">开始日期<input type="date" value={startedAt}
            min="0001-01-01" max={today} onChange={event => setStartedAt(event.currentTarget.value)} /></label>
          <label className="field full-field">支付账户<Select value={accountId} onChange={event => setAccount(event.currentTarget.value)}>
            {data.accounts.filter(row => !row.disabled || row.id === item?.accountId)
              .map(row => <option key={row.id} value={row.id}>{row.name}{row.disabled ? ' · 已停用' : ''}</option>)}
          </Select></label>
          <details className="subscription-options full-field">
            <summary>更多选项</summary>
            <div className="field-grid">
              <label className="field">试用结束日期<input type="date" value={trialEndDate}
                min="0001-01-01" max="9999-12-31" onChange={event => setTrialEnd(event.currentTarget.value)} /></label>
              <label className="field">提前提醒天数<input type="number" required min="0" max="365" inputMode="numeric" value={reminder}
                onChange={event => setReminder(event.currentTarget.value)} /></label>
              <label className="field">支出分类<Select value={categoryId} onChange={event => setCategory(event.currentTarget.value)}>
                {categories.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
              </Select></label>
              <label className="field full-field">最近使用日期<input type="date" value={lastUsedDate} min="0001-01-01"
                max={today} onChange={event => setLastUsedDate(event.currentTarget.value)} /></label>
              <label className="field full-field">备注<input value={note} maxLength={200} placeholder="选填"
                onChange={event => setNote(event.currentTarget.value)} /></label>
            </div>
          </details>
          {task.error && <p className="form-error full-field" role="alert">{task.error}</p>}
        </div>
        <footer className="sheet-footer"><button type="submit" className="primary-button" disabled={task.busy}>
          {task.busy ? '保存中…' : '保存订阅'}
        </button></footer>
      </form>
    </Sheet>
    <DialogPresence>{pickingAppearance && <Sheet key="subscription-appearance" title="图标与颜色" close={() => setPickingAppearance(false)}>
      <div className="sheet-scroll subscription-appearance">
        <AppearancePicker value={appearance.icon} color={appearance.color}
          onIcon={icon => setCustomAppearance({ icon, color: customAppearance ? customAppearance.color : item?.color })}
          onColor={color => setCustomAppearance({ icon: appearance.icon, color })} />
      </div>
      <footer className="sheet-footer">
        <button type="button" className="primary-button" onClick={() => setPickingAppearance(false)}>完成</button>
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
  const useText = item.lastUsedDate ? item.lastUsedDate === today ? '今天用过' : item.lastUsedDate : '未记录'
  const unusedDays = item.lastUsedDate ? daysBetween(item.lastUsedDate, today) : 0
  const changeStatus = (status: SubscriptionStatus) => repository.updateSubscription(item.id, { status })
  return (
    <>
      <Sheet title="订阅详情" close={close} busy={task.busy}>
        <div className="sheet-scroll detail-panel subscription-detail">
          <div className="detail-hero">
            <IconBadge appearance={item} fallback="repeat" size={23} />
            <div><h3>{item.name}</h3><small>{statusLabels[item.status]} · {periodLabels[item.period]}</small></div>
            <span className="subscription-detail-price"><strong>{money(toCnyFen(item.amountMinor, item.currency))}</strong>
              {item.currency !== 'CNY' && <small>{money(item.amountMinor, item.currency)}</small>}
            </span>
          </div>
          <dl className="detail-list">
            <div><dt>下次续费</dt><dd>{item.nextRenewalDate}{active && <small>{countdown(daysUntil)}</small>}</dd></div>
            {item.startedAt && <div><dt>开始日期</dt><dd>{item.startedAt}</dd></div>}
            {item.trialEndDate && <div><dt>试用结束</dt><dd>{item.trialEndDate}
              {active && trialNotice(item, data.renewals, today) && <small>{item.trialEndDate < today ? '已到期' : '即将到期'}</small>}</dd></div>}
            <div><dt>支付账户</dt><dd>{account?.name}</dd></div>
            <div><dt>支出分类</dt><dd>{category?.name}</dd></div>
            <div><dt>提前提醒</dt><dd>{item.reminderDays} 天</dd></div>
            <div><dt>最近使用</dt><dd>{useText}{active && unusedDays >= 30 && <small>{unusedDays} 天未使用</small>}</dd></div>
            {item.note && <div><dt>备注</dt><dd>{item.note}</dd></div>}
          </dl>
          <div className="detail-actions">
            <button type="button" className="secondary-button" onClick={edit} disabled={task.busy}><Icon name="edit" size={16} />编辑</button>
            {item.status !== 'cancelled' && <>
              <button type="button" className="secondary-button" disabled={task.busy}
                onClick={() => void task.run(() => changeStatus(active ? 'paused' : 'active'))}>
                {active ? <><Icon name="pause" size={16} />暂停</> : <><Icon name="play" size={16} />恢复</>}
              </button>
              <button type="button" className="secondary-button" disabled={task.busy} onClick={() => setConfirm('cancel')}>取消订阅</button>
            </>}
            {active && item.lastUsedDate !== today && <button type="button" className="secondary-button" disabled={task.busy}
              onClick={() => void task.run(() => repository.updateSubscription(item.id, { lastUsedDate: today }))}><Icon name="check" size={16} />今天用过</button>}
            <button type="button" className="icon-button danger-text" aria-label="删除订阅" disabled={task.busy}
              onClick={() => setConfirm('delete')}><Icon name="delete" size={19} /></button>
          </div>
          {task.error && <p className="form-error" role="alert">{task.error}</p>}
          {!!history.length && <section className="renewal-history">
            <h3>续费记录</h3>
            {history.map(row => <div key={row.id}><span>{row.paidDate}<small>{row.dueDate} 周期{billIds.has(row.id) ? '' : ' · 账单已删除'}</small></span>
              <strong>{money(row.amountFen)}</strong></div>)}
          </section>}
        </div>
        {active && daysUntil <= 0 && <footer className="sheet-footer">
          <button type="button" className="primary-button" disabled={task.busy} onClick={() => setPayment(item)}>确认扣款并记账</button>
        </footer>}
      </Sheet>
      <DialogPresence>{payment && <PaymentEditor key="subscription-payment" item={payment} today={today} close={() => setPayment(null)}
        recorded={bill => { setPayment(null); recorded(bill) }} />}</DialogPresence>
      <DialogPresence>{confirm && <Confirm key="subscription-action" title={confirm === 'cancel' ? `取消「${item.name}」？` : `删除「${item.name}」？`}
        description={confirm === 'cancel' ? 'Bookie 将停止这项订阅的续费提醒，并保留历史记录。请在服务商处关闭自动续费。'
          : history.length ? '这项订阅及其续费记录将移除，已入账的扣款会留在账单中。' : '这项订阅将从列表移除。'}
        actionLabel={confirm === 'cancel' ? '确认取消' : '删除订阅'}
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
