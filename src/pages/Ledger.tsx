import { AnimatePresence, m } from 'motion/react'
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { budgetUsage, monthlySpending } from '../data/budgets'
import { emptyFilters, queryBills } from '../data/bill-query'
import { amountText, compactMoney, shortDate, monthLabel, summarize } from '../data/format'
import type { Bill, MonthlyReminder, Snapshot } from '../data/model'
import television from '../assets/zenpa-tv.webp?inline'
import { monthlyReminderDate } from '../data/reminders'
import { triggerFeedback } from '../native/feedback'
import { setPrivacyMode, usePrivacyMode } from '../native/preferences'
import { Sunshine } from './Sunshine'
import { LedgerDays, type LedgerActions } from '../ui/BillDay'
import { motionEase, motionTime, useAnimationPreference } from '../ui/animation'
import { Empty, MonthControl, useAction } from '../ui/controls'
import { FeatureIcon, Icon } from '../ui/icons'
import { P4HeroTitle } from '../ui/p4'
import { useMonthPull } from '../ui/use-month-pull'
import { useRepository } from '../ui/RepositoryProvider'

const shortcuts = [
  { id: 'statements', label: '账单' },
  { id: 'statistics', label: '图表' },
  { id: 'budgets', label: '预算' },
  { id: 'calendar', label: '日历' },
] as const

const summaryCards = [
  { type: 'income', label: '收入', code: 'IN' },
  { type: 'expense', label: '支出', code: 'OUT' },
] as const

function DeckAntennas() {
  return <svg className="ledger-antennas" viewBox="0 0 120 48" aria-hidden="true" focusable="false">
    {/* 玫红漫画偏置硬影（呼应品牌 LOGO） */}
    <g fill="#ff2185" transform="translate(2.5 2)">
      <circle cx="24" cy="17" r="6.5" />
      <circle cx="77" cy="11" r="7.5" />
    </g>
    {/* 左天线（短一点、俏皮左歪） */}
    <g className="ledger-antenna-left">
      <path d="M43 44 24 19l4-2.5L47 42Z" fill="var(--ink)" />
      <path d="M43.5 41 26.5 19" stroke="white" strokeWidth="1.7" strokeLinecap="round" opacity=".9" />
      <circle cx="24" cy="17" r="6.5" fill="var(--ink)" />
      <ellipse cx="21.8" cy="14.6" rx="2.4" ry="1.4" transform="rotate(-32 21.8 14.6)" fill="white" />
    </g>
    {/* 右天线（更长、带一点搞怪小折角 + 品牌三道强调线） */}
    <g className="ledger-antenna-right">
      <path d="M51 43 65 24l11-12 3.5 2.5-10.5 12-13.5 18Z" fill="var(--ink)" />
      <path d="M53.5 40 66 23.5 75.5 13.5" fill="none" stroke="white" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" opacity=".9" />
      <circle cx="77" cy="11" r="7.5" fill="var(--ink)" />
      <ellipse cx="74.4" cy="8.4" rx="2.7" ry="1.5" transform="rotate(-30 74.4 8.4)" fill="white" />
      {/* 品牌 LOGO 同款三道电波强调线 */}
      <path d="M89 16 97 5l4 2.5-9.5 10ZM92 22l14-6 2 4.5-15 3.5ZM92 28l13 1-1 4.5-12-3Z" fill="var(--ink)" />
    </g>
    {/* 搞怪电波小闪电（在双球之间跳动） */}
    <path className="ledger-antenna-zap" d="M47 18 52 9l-1 6 5-2-6 10 1-6Z"
      fill="#00e8ed" stroke="var(--ink)" strokeWidth="1.6" strokeLinejoin="round" />
    {/* 复古半圆天线底座 */}
    <path d="M32 48c3-11 29-11 32 0Z" fill="var(--ink)" />
    <path d="M38 43.5q10-4.5 19-1" fill="none" stroke="#00e8ed" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
}

function ReminderStrip({ rows, month, record }: {
  rows: MonthlyReminder[]; month: string; record: (row: MonthlyReminder) => void
}) {
  const repository = useRepository()
  const privacy = usePrivacyMode()
  const task = useAction()
  const [position, setPosition] = useState(0)
  const index = position % rows.length
  const row = rows[index]
  const start = useRef(0)
  const swiped = useRef(false)
  const cycle = (step: number) => setPosition((index + step + rows.length) % rows.length)

  return <section className="monthly-prompts" aria-label="到期日程">
    <div className="monthly-prompt">
      <button type="button" className="monthly-prompt-record" disabled={task.busy}
        onPointerDown={event => {
          swiped.current = false
          start.current = event.clientX
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerUp={event => {
          const delta = event.clientX - start.current
          swiped.current = Math.abs(delta) > 28
          if (swiped.current && rows.length > 1) cycle(delta < 0 ? 1 : -1)
        }}
        onClick={event => { if (!event.detail || !swiped.current) record(row) }}>
        <img src={television} alt="" />
        <span className="monthly-prompt-copy" key={row.id} aria-live="polite">
          <strong>{row.title}</strong>
          <small>{shortDate(monthlyReminderDate(month, row.dayOfMonth))}{row.amountFen !== undefined && ` · ${privacy ? '••••' : compactMoney(row.amountFen)}`}</small>
        </span>
        <span className="monthly-prompt-label">记一笔</span>
      </button>
      {rows.length > 1 && <button type="button" disabled={task.busy} aria-label={`下一条提醒，当前第${index + 1}条，共${rows.length}条`}
        onClick={() => cycle(1)}>{index + 1}/{rows.length}<Icon name="caret-right" size={13} /></button>}
      <button type="button" aria-label={'本月忽略' + row.title} title="本月忽略" disabled={task.busy}
        onClick={() => void task.run(() => repository.markMonthlyReminderHandled(row.id, month))}>
        <Icon name="close" size={18} />
      </button>
    </div>
    {task.error && <p className="form-error" role="alert">{task.error}</p>}
  </section>
}

export function Ledger({ data, month, today, onMonth, newBill, editBill, shortcut, search, reminders, recordReminder, dailyPrompt, dismissDaily, actions, chart, highlight }: {
  data: Snapshot; month: string; today: string; onMonth: (value: string) => void; newBill: (date?: string) => void
  editBill: (bill: Bill) => void; shortcut: (value: typeof shortcuts[number]['id'], button: HTMLButtonElement) => void
  actions: LedgerActions; chart: (type: Bill['type']) => void
  highlight?: { id: string; sequence: number; totals: Bill['type'][] }
  search: () => void; reminders: MonthlyReminder[]; recordReminder: (row: MonthlyReminder) => void
  dailyPrompt?: { today: string; dueToday: boolean; missedDate?: string }
  dismissDaily?: () => void
}) {
  const page = useRef<HTMLDivElement>(null)
  const { reduced } = useAnimationPreference()
  const privacy = usePrivacyMode()
  useLayoutEffect(() => {
    if (highlight && !page.current?.closest('[hidden]')) {
      page.current?.querySelector('[data-bill-highlight]')?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    }
  }, [highlight])
  const current = today.slice(0, 7)
  const latest = useMemo(() => data.bills.reduce((last, bill) => bill.date.slice(0, 7) > last ? bill.date.slice(0, 7) : last, current), [data.bills, current])
  const [tuning, setTuning] = useState<'up' | 'down'>()
  const tuneMonth = useCallback((value: string) => {
    if (value === month) return
    setTuning(value < month ? 'up' : 'down')
    onMonth(value)
  }, [month, onMonth])
  const { pull, scan, offset } = useMonthPull(page, month, latest, tuneMonth)
  const { results: monthBills } = useMemo(() => queryBills(data.bills, month, emptyFilters), [data.bills, month])
  const totals = useMemo(() => summarize(monthBills), [monthBills])
  const balance = compactMoney(totals.balance)
  const overBudget = useMemo(() => {
    const budgets = data.budgets.filter(row => row.month === month)
    if (!budgets.length) return false
    const spending = monthlySpending(monthBills, month)
    return budgets.some(row => budgetUsage(row, spending).over)
  }, [monthBills, month, data.budgets])
  const volume = totals.income + totals.expense
  const gaugeState = privacy || volume === 0n ? 'empty' : totals.income === 0n ? 'expense-only' : totals.expense === 0n ? 'income-only' : 'split'
  const incomeShare = gaugeState === 'split'
    ? Math.min(94, Math.max(6, Number((totals.income * 1000n) / volume) / 10))
    : gaugeState === 'income-only' ? 100 : 0
  const gauge = useRef<HTMLDivElement>(null)
  const previousShare = useRef<number | undefined>(undefined)
  useLayoutEffect(() => {
    const bar = gauge.current
    const from = previousShare.current
    previousShare.current = gaugeState === 'empty' ? undefined : incomeShare
    if (!bar || reduced || from === undefined || from === incomeShare || gaugeState === 'empty') return
    // 用最终宽度绘制纹理，只在过渡期间缩放两个色块。
    const timing = { duration: 260, easing: 'cubic-bezier(' + motionEase.join(',') + ')' }
    const animations: Animation[] = []
    if (incomeShare) animations.push(bar.firstElementChild!.animate(
      { scale: [from / incomeShare + ' 1', '1 1'] }, timing))
    if (incomeShare < 100) animations.push(bar.lastElementChild!.animate(
      { scale: [(100 - from) / (100 - incomeShare) + ' 1', '1 1'] }, timing))
    const divider = bar.querySelector('.ledger-gauge-clash')
    if (divider && from > 0 && from < 100) animations.push(divider.animate(
      { translate: [(from - incomeShare) * bar.clientWidth / 100 + 'px', '0px'] }, timing))
    bar.toggleAttribute('data-shifting', true)
    animations[0].onfinish = () => bar.removeAttribute('data-shifting')
    return () => {
      bar.removeAttribute('data-shifting')
      animations.forEach(animation => animation.cancel())
    }
  }, [incomeShare, gaugeState, reduced])
  const balanceSign = privacy ? 'zero' : totals.balance < 0n ? 'negative' : totals.balance > 0n ? 'positive' : 'zero'

  return <div className="ledger-page" ref={page} data-tuning={tuning}>
    <header className="ledger-hero">
      <P4HeroTitle title="明细">
        <div className="ledger-hero-tools">
          <Sunshine data={data} today={today} />
          <button type="button" className="icon-button ledger-privacy-button"
            aria-label={privacy ? '显示金额' : '隐藏金额'} aria-pressed={privacy}
            onClick={() => { triggerFeedback('select'); setPrivacyMode(!privacy) }}>
            <Icon name={privacy ? 'hide' : 'show'} size={21} />
          </button>
          <button type="button" className="icon-button ledger-search-button" aria-label="搜索账单" onClick={search}><Icon name="search" size={23} /></button>
        </div>
      </P4HeroTitle>
      <section className="ledger-summary" aria-label={monthLabel(month) + '收支总览'}
        data-sign={balanceSign} data-armed={pull?.armed}>
        <div className="ledger-deck">
          <DeckAntennas key={month} />
          <div className="ledger-deck-top">
            <div className="ledger-deck-channel">
              <i className="ledger-deck-dot" aria-hidden="true" />
              <MonthControl month={month} onChange={tuneMonth} trigger={open =>
                <button type="button" className="ledger-month" aria-label={'选择月份，当前 ' + monthLabel(month)} onClick={open}>
                  <span className="ledger-month-pill">
                    <span>{Number(month.slice(0, 4))}年{Number(month.slice(5))}月</span>
                    <Icon name="caret-down" size={11} />
                  </span>
                </button>} />
              {month !== current && <button type="button" className="ledger-current-month" aria-label="回本月" onClick={() => tuneMonth(current)}>
                <span>今</span>
              </button>}
            </div>
            <div className="ledger-deck-brand" aria-hidden="true">
              <span className="ledger-deck-stamp">ZENPA</span>
              <span className="ledger-deck-vents"><i /><i /><i /></span>
              <span className="ledger-deck-knobs"><i /><i /></span>
            </div>
          </div>
          <div className="ledger-screen">
            <div className="ledger-screen-split">
              {summaryCards.map(({ type, label, code }) => {
                const [whole, fraction] = amountText(totals[type], 2, true).split('.')
                const cents = fraction === '00' ? '' : '.' + fraction
                // Rubik Black Italic 的 1 和千分位逗号比其他数字窄。
                const width = [...whole].reduce((sum, char) => sum + (char === ',' ? .32 : char === '1' ? .57 : .76), 0)
                const refreshed = highlight?.totals.includes(type)
                return <button key={type} type="button" className={'ledger-total ledger-total-' + type}
                  aria-label={privacy ? label + '，查看图表' : `${label} ${whole}${cents}，查看图表`} onClick={() => chart(type)}>
                  <span className="ledger-total-label">
                    <span>{type === 'income' ? `${code} · ${label}` : `${label} · ${code}`}</span>
                  </span>
                  <span className="ledger-reel" aria-hidden="true">
                    {privacy ? <span className="ledger-reel-value ledger-mask">••••</span> : <AnimatePresence initial={false}>
                      <m.span className="ledger-reel-value" key={month} style={{ '--whole-width': width } as CSSProperties}
                        initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '-100%' }}
                        transition={{ duration: reduced ? 0 : motionTime.page, ease: motionEase }}>
                        <span className="ledger-total-amount" key={refreshed ? highlight?.sequence : 0} data-refreshed={refreshed ? '' : undefined}>
                          <span className="ledger-digits" data-whole={whole}>{whole}</span>{cents && <small>{cents}</small>}
                        </span>
                      </m.span>
                    </AnimatePresence>}
                  </span>
                </button>
              })}
              <span className="ledger-screen-slash" aria-hidden="true" />
            </div>
            <div ref={gauge} className="ledger-gauge" data-state={gaugeState} style={{ '--income-share': incomeShare + '%' } as CSSProperties} aria-hidden="true">
              <span className="ledger-gauge-in" />
              {gaugeState === 'split' && <span className="ledger-gauge-clash" />}
              <span className="ledger-gauge-out" />
            </div>
            <span className="ledger-screen-glare" aria-hidden="true" />
            <span className="ledger-screen-scanlines" aria-hidden="true" />
            <m.span style={{ opacity: scan }} className="ledger-screen-static" key={month} aria-hidden="true" />
          </div>
          <div className="ledger-balance" data-sign={balanceSign}>
            <span className="ledger-balance-label">
              <i className="ledger-balance-bars" aria-hidden="true" />
              <span>{month === current ? '本月结余' : '当月结余'}</span>
            </span>
            <strong>{privacy ? '••••' : balance}</strong>
          </div>
        </div>
      </section>
      <nav className="ledger-shortcuts" aria-label="快捷入口">
        {shortcuts.map(({ id, label }) =>
          <button type="button" key={id} onClick={event => shortcut(id, event.currentTarget)}
            aria-label={id === 'budgets' && overBudget ? '预算，有超支' : undefined}>
            <span className="ledger-shortcut-icon">
              <FeatureIcon name={id} size={29} />
              {id === 'budgets' && overBudget && <i className="ledger-budget-dot" aria-hidden="true" />}
            </span>
            <span className="sticker-label">{label}</span>
          </button>)}
      </nav>
    </header>
    {month === current && reminders.length > 0 && <ReminderStrip rows={reminders} month={current} record={recordReminder} />}
    {month === current && dailyPrompt && <section className="reminder-banner card" aria-label="记账提醒">
      <span className="record-icon"><Icon name="bell" size={19} /></span>
      <div className="reminder-copy">
        <p role="status"><strong>{dailyPrompt.dueToday ? '今天还没有记账' : '昨天还没有记账'}</strong>
          {dailyPrompt.dueToday && dailyPrompt.missedDate && <small>昨天的账单也可以补记</small>}
        </p>
        <div className="reminder-actions">
          {dailyPrompt.dueToday && <button type="button" className="secondary-button"
            onClick={() => newBill(dailyPrompt.today)}>记今天</button>}
          {dailyPrompt.missedDate && <button type="button" className="secondary-button"
            onClick={() => newBill(dailyPrompt.missedDate)}>补记昨天</button>}
        </div>
      </div>
      {dismissDaily && <button type="button" className="icon-button" aria-label="关闭记账提醒" onClick={dismissDaily}>
        <Icon name="close" size={18} />
      </button>}
    </section>}
    {monthBills.length ? <LedgerDays key={month} bills={monthBills} data={data} today={today} editBill={editBill} actions={actions} />
    : <Empty icon={<Icon name="receipt" />} title="本月还没有账单">
      <button type="button" className="secondary-button" onClick={() => newBill()}>记一笔</button>
    </Empty>}
    {pull && <m.div className="ledger-pull-hint" data-direction={pull.direction} data-armed={pull.armed}
      style={{ '--pull-distance': offset } as CSSProperties} role="status">
      {pull.armed ? '松手' : pull.direction === 'up' ? '上拉' : '下拉'}查看 {Number(pull.target.slice(5))} 月
    </m.div>}
  </div>
}
