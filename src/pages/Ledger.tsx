import { AnimatePresence, m } from 'motion/react'
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { budgetsForMonth, budgetUsage, monthlySpending } from '../data/budgets'
import { emptyFilters, queryBills } from '../data/bill-query'
import { amountText, compactMoney, shiftMonth, monthLabel, summarize } from '../data/format'
import type { Bill, MonthlyReminder, Snapshot } from '../data/model'
import type { dailyReminder } from '../data/reminders'
import { triggerFeedback } from '../native/feedback'
import { setPrivacyMode, usePrivacyMode } from '../native/preferences'
import { Sunshine } from './Sunshine'
import { ReminderStrip } from '../ui/ReminderStrip'
import { LedgerDays, type LedgerActions } from '../ui/BillDay'
import { motionEase, motionTime, useAnimationPreference } from '../ui/animation'
import { MonthControl } from '../ui/DatePicker'
import { Empty } from '../ui/controls'
import { FeatureIcon, Icon } from '../ui/icons'
import { P4HeroTitle } from '../ui/p4'
import { useMonthPull } from '../ui/use-month-pull'

const shortcuts = [
  { id: 'statements', label: '账单' },
  { id: 'statistics', label: '图表' },
  { id: 'budgets', label: '预算' },
  { id: 'calendar', label: '日历' },
] as const

const summaryCards = [
  { type: 'income', label: '收入' },
  { type: 'expense', label: '支出' },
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

function DeckFeet() {
  return <svg className="ledger-tv-feet" viewBox="0 0 320 26" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    {/* 玫红漫画立体侧厚 + 墨黑描边（呼应品牌 LOGO 底脚） */}
    <path d="M31 0h42l-5 20c-1 3-3 4.5-6.5 4.5H27c-3.5 0-5.5-2-4.5-5.5Z" fill="#ff2185" stroke="#111" strokeWidth="2.5" strokeLinejoin="round" />
    <path d="M251 0h42l8.5 19c1 3.5-1 5.5-4.5 5.5h-34.5c-3.5 0-5.5-1.5-6.5-4.5Z" fill="#ff2185" stroke="#111" strokeWidth="2.5" strokeLinejoin="round" />
    {/* 墨黑电视短腿主体 */}
    <path d="M25 0h42l-6 17c-1 2.5-3 3.5-6 3.5H20.5c-3 0-5-2-4-4.5Z" fill="#111" />
    <path d="M245 0h42l8.5 16c1 2.5-.5 4.5-4 4.5H257c-3 0-5-1-6-3.5Z" fill="#111" />
    {/* 漫画白色硬切高光 */}
    <path d="M26.5 9.5 23 16.5h11" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M254 9.5l3 7h10" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
}

export function Ledger({ data, month, today, onMonth, newBill, editBill, shortcut, search, reminders, recordReminder, dailyPrompt, reminderBook, actions, chart, highlight }: {
  data: Snapshot; month: string; today: string; onMonth: (value: string) => void; newBill: (date?: string) => void
  editBill: (bill: Bill) => void; shortcut: (value: typeof shortcuts[number]['id'], label: string, button: HTMLButtonElement) => void
  actions: LedgerActions; chart: (type: Bill['type']) => void
  highlight?: { id: string; sequence: number; totals: Bill['type'][] }
  search: () => void; reminders: MonthlyReminder[]; recordReminder: (row: MonthlyReminder) => void
  dailyPrompt: ReturnType<typeof dailyReminder>
  reminderBook?: string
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
  const [balance, balanceCents] = compactMoney(totals.balance).split('.')
  const scores = summaryCards.map(card => {
    const [whole, fraction] = amountText(totals[card.type], 2, true).split('.')
    const cents = fraction === '00' ? '' : '.' + fraction
    // 左右共用字号，按 Rubik 数字、逗号和小数的宽度分别预留空间。
    const width = [...whole].reduce((sum, char) => sum + (char === ',' ? .32 : char === '1' ? .57 : .76), 0)
    return { ...card, whole, cents, width }
  })
  const fit = Math.max(...scores.map(score => score.width + (score.cents ? 1 : 0)))
  const integerWidth = Math.max(...scores.map(score => score.cents ? score.width : 0), 1)
  const screenDrag = useRef<{ id: number; x: number; y: number } | undefined>(undefined)
  const swiped = useRef(false)
  const overBudget = useMemo(() => {
    const budgets = budgetsForMonth(data.budgets, month)
    if (!budgets.length) return false
    const spending = monthlySpending(monthBills, month)
    return budgets.some(row => budgetUsage(row, spending).over)
  }, [monthBills, month, data.budgets])
  const volume = totals.income + totals.expense
  const emptyGauge = privacy || volume === 0n
  const incomeShare = emptyGauge ? 0 : Number(totals.income) / Number(volume) * 100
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
          <div className="ledger-screen"
            onPointerDown={event => {
              swiped.current = false
              screenDrag.current = event.isPrimary && event.button === 0
                ? { id: event.pointerId, x: event.clientX, y: event.clientY } : undefined
            }}
            onPointerMove={event => {
              const start = screenDrag.current
              if (start?.id !== event.pointerId || swiped.current) return
              const dx = Math.abs(event.clientX - start.x)
              const dy = Math.abs(event.clientY - start.y)
              if (dy > 10 && dy > dx) screenDrag.current = undefined
              else if (dx > 10 && dx > dy * 1.4) {
                swiped.current = true
                event.currentTarget.setPointerCapture(event.pointerId)
              }
            }}
            onPointerCancel={() => { screenDrag.current = undefined }}
            onPointerUp={event => {
              const start = screenDrag.current
              screenDrag.current = undefined
              if (start?.id !== event.pointerId || !swiped.current) return
              const dx = event.clientX - start.x
              if (Math.abs(dx) < 46 || Math.abs(dx) < Math.abs(event.clientY - start.y) * 1.4) return
              if (dx > 0 ? month > '0001-01' : month < latest) tuneMonth(shiftMonth(month, dx > 0 ? -1 : 1))
            }}
            onClickCapture={event => { if (event.detail && swiped.current) event.stopPropagation() }}>
            <div className="ledger-screen-head">
              <div className="ledger-deck-channel">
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
              <div className="ledger-osd-meta" aria-hidden="true">
                <span className="ledger-osd-ch">CH.{month.slice(5)}</span>
                <span className="ledger-osd-bars" />
              </div>
            </div>
            <div className="ledger-screen-split">
              {scores.map(({ type, label, whole, cents }) => {
                const refreshed = highlight?.totals.includes(type)
                return <button key={type} type="button" className={'ledger-total ledger-total-' + type}
                  aria-label={privacy ? label + '，查看图表' : `${label} ${whole}${cents}，查看图表`} onClick={() => chart(type)}>
                  <span className="ledger-total-label">{label}</span>
                  <span className="ledger-reel" aria-hidden="true">
                    {privacy ? <span className="ledger-reel-value ledger-mask">••••</span> : <AnimatePresence initial={false}>
                      <m.span className="ledger-reel-value" key={month} style={{ '--score-width': fit, '--integer-width': integerWidth } as CSSProperties}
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
            <div className="ledger-screen-foot">
              <div className="ledger-gauge" data-empty={emptyGauge || undefined}
                data-split={incomeShare > 0 && incomeShare < 100 || undefined} aria-hidden="true">
                {!emptyGauge && <m.span initial={false} animate={{ width: incomeShare + '%' }}
                  transition={{ duration: reduced ? 0 : .26, ease: motionEase }} />}
              </div>
              <div className="ledger-balance" data-sign={balanceSign}>
                <span className="ledger-balance-label">{month === current ? '本月结余' : '当月结余'}</span>
                <strong>{privacy ? '••••' : <>{balance}{balanceCents && <small>.{balanceCents}</small>}</>}</strong>
              </div>
            </div>
            <span className="ledger-screen-glare" aria-hidden="true" />
            <span className="ledger-screen-scanlines" aria-hidden="true" />
            <m.span style={{ opacity: scan }} className="ledger-screen-static" key={month} aria-hidden="true" />
          </div>
          <div className="ledger-tv-chin" aria-hidden="true">
            <div className="ledger-tv-chin-left">
              <i className="ledger-deck-dot" />
              <span className="ledger-deck-vents"><i /><i /><i /><i /></span>
            </div>
            <span className="ledger-tv-brand">ZENPA</span>
            <span className="ledger-deck-knobs" key={month}><i /><i /></span>
          </div>
        </div>
        <DeckFeet />
      </section>
      <nav className="ledger-shortcuts" aria-label="快捷入口">
        {shortcuts.map(({ id, label }) =>
          <button type="button" key={id} data-feature={id} onClick={event => shortcut(id, label, event.currentTarget)}
            data-over={id === 'budgets' && overBudget || undefined}
            aria-label={id === 'budgets' && overBudget ? '预算，有超支' : undefined}>
            <span className="ledger-shortcut-inner">
              <FeatureIcon name={id} size={30} />
              <span>{label}</span>
            </span>
          </button>)}
      </nav>
    </header>
    {month === current && reminderBook && <ReminderStrip key={today} book={reminderBook} today={today}
      rows={reminders} daily={dailyPrompt} record={recordReminder} newBill={newBill} />}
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
