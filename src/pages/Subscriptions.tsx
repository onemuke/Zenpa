import { AnimatePresence, LayoutGroup, m } from 'motion/react'
import { DialogPresence, motionSpring, useAnimationPreference } from '../ui/animation'
import { useEffect, useRef, useState } from 'react'
import { currencyDigits, dayLabel, daysBetween, daysInMonth, inputAmount, money, parseAmount, shortDate, toCnyFen } from '../data/format'
import type { CSSProperties } from 'react'
import { resolveIcon } from '../data/icon-catalog'
import type { IconColor } from '../data/icon-catalog'
import { currencies, periodLabels, periods, statusLabels, statuses } from '../data/model'
import type { Bill, Currency, Period, Snapshot, Subscription, SubscriptionStatus } from '../data/model'
import { accountSubscriptionCoverage, attentionNeeded, countdown, monthSubscriptionEvents, monthSubscriptionSummary, subscriptionAppearance, subscriptionPresets, upcomingTickets } from '../data/subscriptions'
import type { SubscriptionEvent } from '../data/subscriptions'
import { Confirm, Empty, MonthControl, PageHeader, Select, Sheet, useAction } from '../ui/controls'
import { AppearancePicker, Icon, IconBadge } from '../ui/icons'
import { Spark } from '../ui/p4'
import { useRepository } from '../ui/RepositoryProvider'

const views = { overview: '概览', calendar: '日历', all: '全部' } as const
const weekdays = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
const weekdayIndex = (date: string) => (new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7

function ticketPalette(item: Subscription): CSSProperties {
  const { tint, ink } = resolveIcon(item, 'repeat').palette
  return { '--ticket-tint': tint, '--ticket-ink': ink } as CSSProperties
}

export function Subscriptions({ data, today, jump, recorded }: {
  data: Snapshot; today: string; jump: number; recorded: (bill: Bill) => void
}) {
  const [view, setView] = useState<keyof typeof views>('overview')
  const [edit, setEdit] = useState<Subscription | 'new' | null>(null)
  const [selectedId, setSelectedId] = useState('')
  const [payment, setPayment] = useState<Subscription | null>(null)
  const [filter, setFilter] = useState<SubscriptionStatus | 'all'>('all')
  const [accountFilter, setAccountFilter] = useState('')
  const [query, setQuery] = useState('')
  const [ticketId, setTicketId] = useState('')
  const [ticketDirection, setTicketDirection] = useState(1)
  const [month, setMonth] = useState(today.slice(0, 7))
  const [day, setDay] = useState<string | null>(null)
  const stage = useRef<HTMLElement>(null)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const swiped = useRef(false)
  const { reduced } = useAnimationPreference()

  const { subscriptions, renewals, accounts, bills, transfers } = data
  const currentMonth = today.slice(0, 7)
  const tickets = upcomingTickets(subscriptions, renewals, today)
  const index = Math.max(0, tickets.findIndex(ticket => ticket.subscription.id === ticketId))
  const current = tickets[index]
  const ticketAmount = current ? money(current.amountFen) : ''
  const attentionId = tickets.find(({ subscription }) => attentionNeeded(subscription, renewals, today))?.subscription.id
  const focusJump = useRef(0)
  useEffect(() => {
    if (!jump || focusJump.current === jump) return
    setView('overview')
    setTicketId(attentionId ?? '')
    const frame = requestAnimationFrame(() => {
      focusJump.current = jump
      stage.current?.focus({ preventScroll: true })
      stage.current?.scrollIntoView({ block: 'nearest' })
    })
    return () => cancelAnimationFrame(frame)
  }, [jump, attentionId])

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
  const coverage = view === 'overview' ? accountSubscriptionCoverage(subscriptions, accounts, bills, transfers, renewals, currentMonth, today) : []
  const reminders = tickets.flatMap(({ subscription, trial }) => {
    const unusedDays = subscription.lastUsedDate ? daysBetween(subscription.lastUsedDate, today) : 0
    const notes = []
    if (trial) notes.push(`${shortDate(subscription.trialEndDate)}试用结束`)
    if (unusedDays >= 30) notes.push(`${unusedDays} 天未使用`)
    return notes.length ? [{ subscription, note: notes.join(' · ') }] : []
  })
  const annualFen = tickets.reduce((sum, { subscription, amountFen }) => sum + amountFen * (12 / subscription.period), 0)
  const monthlyCost = money(Math.round(annualFen / 12))
  const annualCost = money(annualFen)
  const visible = view === 'all' ? subscriptions.filter(item => (filter === 'all' || item.status === filter)
    && (!accountFilter || item.accountId === accountFilter) && item.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
    .sort((a, b) => a.nextRenewalDate.localeCompare(b.nextRenewalDate) || a.name.localeCompare(b.name, 'zh-CN')) : []
  const eventList = (rows: SubscriptionEvent[]) => <div className="subscription-tickets">
    {rows.map(event => <TicketRow key={event.id} item={event.subscription} subtitle={[dayLabel(event.date), accountName(event.subscription.accountId)].filter(Boolean).join(' · ')}
      amountFen={event.amountFen} paid={event.paid} open={open}
      pay={!event.paid && event.date <= today && event.date === event.subscription.nextRenewalDate ? setPayment : undefined} />)}
  </div>

  return <div className="subscriptions-page">
    <PageHeader title="订阅" action={<button className="primary-button header-action" type="button" onClick={() => setEdit('new')}>
      <Icon name="plus" size={19} />新增订阅
    </button>} />
    <LayoutGroup id="subscription-tabs"><div className="segmented subscription-tabs" role="group" aria-label="订阅视角">
      {(Object.keys(views) as (keyof typeof views)[]).map(key => <button type="button" key={key}
        aria-pressed={key === view} onClick={() => setView(key)}>
        {key === view && <m.span className="subscription-tab-active" aria-hidden="true"
          layoutId={reduced ? undefined : 'active-view'} transition={motionSpring} />}
        {views[key]}
      </button>)}
    </div></LayoutGroup>

    {view === 'overview' && <>
      <section className="subscription-stage" ref={stage} tabIndex={-1} aria-label="近期扣款">
        {current ? <>
          <div className="subscription-stage-header">
            <div aria-live="polite"><h2>{countdown(current.daysUntil)}<Spark className="subscription-stage-spark" /></h2>
              <small>{weekdays[weekdayIndex(current.subscription.nextRenewalDate)]} · {shortDate(current.subscription.nextRenewalDate)}</small></div>
            <div className="subscription-arrows">
              <span>{index + 1} / {tickets.length}</span>
              <button type="button" className="icon-button" aria-label="上一张票根" disabled={index === 0}
                onClick={() => changeTicket(index - 1)}><Icon name="caret-left" size={18} /></button>
              <button type="button" className="icon-button" aria-label="下一张票根" disabled={index + 1 === tickets.length}
                onClick={() => changeTicket(index + 1)}><Icon name="caret-right" size={18} /></button>
            </div>
          </div>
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
              const side = offset < 0 ? 'left' : 'right'
              return neighbor ? <button type="button" key={offset}
                className={`subscription-side-ticket ${side}`} style={ticketPalette(neighbor.subscription)}
                aria-label={neighbor.subscription.name} onClick={() => changeTicket(index + offset)}>
                <IconBadge appearance={neighbor.subscription} fallback="repeat" size={23} />
              </button> : <span key={offset} className={`subscription-side-ticket ${side}`} aria-hidden="true" />
            })}
            <AnimatePresence initial={false} mode="popLayout" custom={ticketDirection}>
            <m.div className="subscription-main-ticket" key={current.subscription.id} style={ticketPalette(current.subscription)}
              initial={reduced ? false : { opacity: .25, x: ticketDirection * 21, skewX: ticketDirection * -5 }}
              animate={{ opacity: 1, x: 0, skewX: 0 }} exit="exit"
              variants={{ exit: (direction: number) => ({ opacity: 0, x: reduced ? 0 : direction * -21, pointerEvents: 'none' }) }}
              transition={reduced ? { duration: 0 } : motionSpring}>
              <button type="button" className="subscription-ticket-face" onClick={() => open(current.subscription)}>
                <span className="subscription-ticket-top"><IconBadge appearance={current.subscription} fallback="repeat" size={44} />
                  <strong>{current.subscription.name}</strong>
                  <small className="subscription-account-pill">{accountName(current.subscription.accountId)}</small>
                </span>
                <span className="subscription-ticket-value">
                  <span className="subscription-stamp" data-payment="pending">待扣</span>
                  <span><strong data-long={ticketAmount.length > 11}>{ticketAmount}</strong>
                    {current.subscription.currency !== 'CNY' && <small>{money(current.subscription.amountMinor, current.subscription.currency)}</small>}</span>
                </span>
              </button>
              {current.due && <button type="button" className="primary-button subscription-ticket-pay"
                onClick={() => setPayment(current.subscription)}>确认扣款</button>}
            </m.div>
            </AnimatePresence>
          </div>
          <div className="subscription-ruler" aria-label="扣款日期">
            {[-2, -1, 0, 1, 2].map(offset => {
              const ticket = tickets[index + offset]
              return ticket ? <button type="button" key={offset} aria-pressed={offset === 0}
                aria-label={dayLabel(ticket.subscription.nextRenewalDate) + ' ' + ticket.subscription.name}
                onClick={() => changeTicket(index + offset)}>{shortDate(ticket.subscription.nextRenewalDate)}</button>
                : <span key={offset} aria-hidden="true" />
            })}
          </div>
        </> : <div className="subscription-stage-empty">
          <Empty icon={<Icon name="repeat" />} title="还没有使用中的订阅" />
        </div>}
      </section>
      <section className="card subscription-panel" aria-label="本月订阅进度">
        <div className="subscription-month-total"><div><h2>本月订阅</h2><strong>{money(summary.totalFen)}</strong></div><small>{summary.totalCount} 笔</small></div>
        <div className="subscription-progress" role="img" aria-label={`已扣 ${money(summary.paidFen)}，待扣 ${money(summary.pendingFen)}`}>
          <span style={{ width: `${summary.totalFen ? 100 * summary.paidFen / summary.totalFen : 0}%` }} />
        </div>
        <div className="subscription-progress-labels">
          <span><small className="subscription-stamp" data-payment="paid">已扣</small><strong>{money(summary.paidFen)}</strong></span>
          <span><small className="subscription-stamp" data-payment="pending">待扣</small><strong>{money(summary.pendingFen)}</strong></span>
        </div>
      </section>
      {!!coverage.length && <section>
        <div className="section-heading"><h2>扣款账户</h2></div>
        <div className="subscription-accounts">
          {coverage.map(({ account, balance, available, pendingFen, shortfallFen, firstShortfallDate }) =>
            <button className="card subscription-account" type="button" key={account.id} onClick={() => {
              setAccountFilter(account.id); setFilter('all'); setQuery(''); setView('all')
            }}>
              <span><IconBadge appearance={account} fallback="wallet" size={17} /><strong>{account.name}</strong></span>
              <small>{account.type === 'credit' && available !== undefined ? '可用额度' : '当前余额'}</small>
              <b>{money(account.type === 'credit' ? available ?? balance : balance)}</b>
              <small>本月待扣 {money(pendingFen)}</small>
              {shortfallFen > 0n && <span className="subscription-shortfall">
                <small className="subscription-stamp" data-payment="shortfall">缺口</small><strong>{money(shortfallFen)}</strong>
                {firstShortfallDate && <small>{shortDate(firstShortfallDate)}不足</small>}
              </span>}
            </button>)}
        </div>
      </section>}
      {!!reminders.length && <section className="card subscription-panel">
        <div className="section-heading"><h2><Icon name="bell" size={18} />关注提醒</h2></div>
        {reminders.map(({ subscription, note }) => <button type="button" className="subscription-reminder" key={subscription.id}
          onClick={() => open(subscription)}><strong>{subscription.name}</strong><small>{note}</small><Icon name="caret-right" size={15} /></button>)}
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
      {accountFilter && <button type="button" className="secondary-button subscription-filter-chip" onClick={() => setAccountFilter('')}
        aria-label={`清除账户筛选 ${accountName(accountFilter)}`}>{accountName(accountFilter)} <span aria-hidden="true">×</span></button>}
      {visible.length ? <div className="subscription-tickets">
        {visible.map(item => <TicketRow key={item.id} item={item} open={open} amountFen={toCnyFen(item.amountMinor, item.currency)}
          subtitle={[statusLabels[item.status], periodLabels[item.period], accountName(item.accountId)].filter(Boolean).join(' · ')} />)}
      </div> : <div className="card"><Empty icon={<Icon name="repeat" />} title={subscriptions.length ? '没有匹配的订阅' : '还没有订阅'} /></div>}
    </>}

    <DialogPresence>{selected && !edit && <SubscriptionDetail key="subscription-detail" item={selected} data={data} today={today}
      close={() => setSelectedId('')} edit={() => setEdit(selected)} recorded={recorded} />}</DialogPresence>
    <DialogPresence>{edit && <SubscriptionEditor key="subscription-editor" item={edit === 'new' ? undefined : edit} data={data} today={today}
      close={() => setEdit(null)} saved={item => { setEdit(null); setFilter('all'); open(item) }} />}</DialogPresence>
    <DialogPresence>{payment && <PaymentEditor key="quick-payment" item={payment} today={today} close={() => setPayment(null)}
      recorded={bill => { setPayment(null); recorded(bill) }} />}</DialogPresence>
  </div>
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
            name, icon: appearance.icon, color: appearance.color, amountMinor, currency, period, nextRenewalDate, trialEndDate, categoryId, accountId,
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
            {item.trialEndDate && <div><dt>试用结束</dt><dd>{item.trialEndDate}</dd></div>}
            <div><dt>支付账户</dt><dd>{account?.name}</dd></div>
            <div><dt>支出分类</dt><dd>{category?.name}</dd></div>
            <div><dt>提前提醒</dt><dd>{item.reminderDays} 天</dd></div>
            <div><dt>最近使用</dt><dd>{useText}</dd></div>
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

function PaymentEditor({ item, today, close, recorded }: {
  item: Subscription; today: string; close: () => void; recorded: (bill: Bill) => void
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
          recorded(await repository.confirmRenewal(item, amountFen, date))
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
