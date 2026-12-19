import { AnimatePresence, m } from 'motion/react'
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { budgetsForMonth, budgetUsage, monthlySpending } from '../data/budgets'
import { emptyFilters, queryBills } from '../data/bill-query'
import { amountText, compactMoney, shiftMonth, monthLabel, summarize } from '../data/format'
import type { Bill, BookData } from '../data/model'
import type { dailyReminder, DueReminder } from '../data/reminders'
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
  return <svg className="ledger-antennas" viewBox="0 0 110 44" aria-hidden="true" focusable="false">
    <g fill="none" strokeLinecap="round">
      <path d="M53 37 22 13M62 37 87 6" stroke="var(--tv-edge)" strokeWidth="5" />
      <path d="M53 37 22 13M62 37 87 6" stroke="#92948a" strokeWidth="2.5" />
      <path d="M48 33 25 15M66 32 85 8" stroke="#e1dfd3" />
      <path d="M54 38 45 31M61 38l7-9" stroke="var(--tv-edge)" strokeWidth="6" />
      <path d="M53 36 45 30M61 36l6-8" stroke="#999c90" strokeWidth="1.7" />
    </g>
    <path d="M44 44v-4q0-5 6-5h16q6 0 6 5v4Z" fill="var(--tv-back)" stroke="var(--tv-edge)" strokeWidth="2" />
    <path d="M48 39q0-2 4-2h12" fill="none" stroke="var(--tv-rim)" strokeLinecap="round" />
    <g fill="var(--tv-shell)" stroke="var(--tv-edge)" strokeWidth="1.4">
      <circle cx="22" cy="13" r="3.5" />
      <circle cx="87" cy="6" r="3.5" />
    </g>
  </svg>
}

function ScoreTV({ type }: { type: Bill['type'] }) {
  return <svg className="ledger-score-tv" viewBox="0 0 44 36" fill="none" stroke="#090912" strokeWidth="2.5"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="m12 4 7 6 9-8" stroke="white" strokeWidth="4" />
    <path d="m12 4 7 6 9-8M10 31l-1 3m23-3 1 3" />
    <rect x="4" y="11" width="38" height="22" rx="5" fill="var(--panel-shadow)" />
    <rect x="2" y="8" width="38" height="22" rx="5" fill="currentColor" />
    <rect x="6" y="12" width="24" height="14" rx="4" fill="#fffef2" strokeWidth="2" />
    {type === 'income' ? <path d="m11 19 2-2 2 2m6 0 2-2 2 2m-10 2q3 4 6 0" strokeWidth="1.9" />
      : <>
        <path d="M7 15h22l-2 5h-6l-3-4-3 4H9Z" fill="#090912" strokeWidth="1.5" />
        <path d="m12 16-1 2m13-2-1 2" stroke="white" strokeWidth="1.5" />
        <path d="m17 23 4-1" strokeWidth="1.9" />
      </>}
    <path d="M35 15v.5M35 21v.5" strokeWidth="3.5" />
  </svg>
}

function DeckStand() {
  return <svg className="ledger-tv-stand" viewBox="0 0 320 28" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <path d="M29 21h56l20 4H17zm198 0h65l18 4h-86z" fill="#3d3222" opacity=".34" />
    <g stroke="var(--tv-edge)" strokeWidth="2.5" strokeLinejoin="round">
      <path d="M31 0h253l19 15v6q0 4-7 5h-56q-4 0-7-3l-8-7H97l-10 8q-2 2-6 2H27q-6 0-6-4v-3z"
        fill="var(--tv-back)" vectorEffect="non-scaling-stroke" />
      <path d="M26 0h253l17 15v5q0 4-6 4h-56q-3 0-6-3l-8-8H94l-10 8q-3 3-6 3H24q-6 0-6-4v-1z"
        fill="var(--tv-shell)" vectorEffect="non-scaling-stroke" />
    </g>
    <path d="M28 8h251l12 9h-53l-12-7H89l-12 7H21z" fill="var(--tv-rim)" />
    <path d="M25 17h50m165 0h49" fill="none" stroke="#c3c3b270" strokeWidth="1.4"
      strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    <path d="M27 21h46l-2 3H28zm212 0h45l-1 3h-41z" fill="var(--tv-edge)" />
  </svg>
}

export function Ledger({ coldStart, data, bills, month, today, onMonth, newBill, editBill, shortcut, search, reminders, recordReminder, skipReminder, dailyPrompt, showReminders, actions, chart, highlight }: {
  data: BookData; bills: Bill[]; month: string; today: string; onMonth: (value: string) => void; newBill: (date?: string) => void
  editBill: (bill: Bill) => void; shortcut: (value: typeof shortcuts[number]['id'], label: string, button: HTMLButtonElement) => void
  actions: LedgerActions; chart: (type: Bill['type']) => void
  highlight?: { id: string; sequence: number; totals: Bill['type'][] }
  search: () => void; reminders: DueReminder[]; skipReminder: (row: DueReminder) => void; recordReminder: (row: DueReminder) => void
  dailyPrompt: ReturnType<typeof dailyReminder>
  coldStart: boolean
  showReminders?: boolean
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
  const latest = useMemo(() => {
    const lastDay = data.dayStats.at(-1)?.date.slice(0, 7)
    return lastDay && lastDay > current ? lastDay : current
  }, [data.dayStats, current])
  const [tuning, setTuning] = useState<'up' | 'down'>()
  const tuneMonth = useCallback((value: string) => {
    if (value === month) return
    setTuning(value < month ? 'up' : 'down')
    onMonth(value)
  }, [month, onMonth])
  const { pull, scan, offset } = useMonthPull(page, month, latest, tuneMonth)
  const { results: monthBills } = useMemo(() => queryBills(bills, month, emptyFilters), [bills, month])
  const totals = useMemo(() => summarize(monthBills), [monthBills])
  const [balance, balanceCents] = compactMoney(totals.balance).split('.')
  const scores = summaryCards.map(card => {
    const [whole, fraction] = amountText(totals[card.type], 2, true).split('.')
    const cents = fraction === '00' ? '' : '.' + fraction
    // 两侧统一字号，按 Rubik 数字、逗号和 45% 大小的小数分别预留空间。
    const width = [...whole].reduce((sum, char) => sum + (char === ',' ? .32 : char === '1' ? .57 : .76), 0)
    return { ...card, whole, cents, width }
  })
  const fit = Math.max(...scores.map(score => score.width + (score.cents ? .9 : 0)))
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

        style={{ '--channel': Number(month.slice(5)) } as CSSProperties}>
        <div className="ledger-deck">
          <DeckAntennas />
          <div className="ledger-screen"
            onPointerDown={event => {
              swiped.current = false
              screenDrag.current = event.isPrimary && event.button === 0
                && !(event.target instanceof Element && event.target.closest('.ledger-broadcast'))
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
                <MonthControl month={month} max={latest + '-01'} onChange={tuneMonth} trigger={open =>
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
              <span className="ledger-tuner" aria-hidden="true" />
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
                  <span className="ledger-total-label">
                    <ScoreTV type={type} />
                    <span>{label}</span>
                  </span>
                  <span className="ledger-reel" aria-hidden="true">
                    {privacy ? <span className="ledger-reel-value ledger-mask">••••</span> : <AnimatePresence initial={false}>
                      <m.span className="ledger-reel-value" key={month} data-long={fit > 6.5 || undefined}
                        style={{ '--score-width': fit, '--integer-width': integerWidth } as CSSProperties}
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
              <svg className="ledger-screen-slash" viewBox="0 0 44 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
                <path d="M31-4h13L24 39l17-6L7 104H3l11-49-14 6Z" fill="var(--yellow)" stroke="#080812" strokeWidth="5" />
                <path d="m33 0-23 47 9-6L40 0ZM20 49l-9 35 21-41Z" fill="#fff8bb" />
              </svg>
            </div>
            <div className="ledger-screen-foot">
              <div className="ledger-signal-slot">
                <div className="ledger-gauge" data-empty={emptyGauge || undefined}
                  data-split={incomeShare > 0 && incomeShare < 100 || undefined} aria-hidden="true">
                  {!emptyGauge && <m.span initial={false} animate={{ width: incomeShare + '%' }}
                    transition={{ duration: reduced ? 0 : .26, ease: motionEase }} />}
                </div>
                {month === current && showReminders && <ReminderStrip key={today} today={today}
                  rows={reminders} daily={dailyPrompt} record={recordReminder} skip={skipReminder} newBill={newBill} />}
              </div>
              <div className="ledger-balance" data-sign={balanceSign} data-long={!privacy && fit > 6.5 || undefined}>
                <span className="ledger-balance-label">{month === current ? '本月结余' : '当月结余'}</span>
                <strong>{privacy ? '••••' : <>{balance}{balanceCents && <small>.{balanceCents}</small>}</>}</strong>
              </div>
            </div>
            <span className="ledger-screen-glare" aria-hidden="true" />
            <span className="ledger-screen-scanlines" aria-hidden="true" />
            <m.span style={{ opacity: scan }} className="ledger-screen-static" key={month} aria-hidden="true" />
          </div>

          <nav className="ledger-shortcuts" aria-label="快捷入口">
            {shortcuts.map(({ id, label }) =>
              <button type="button" key={id} data-feature={id} onClick={event => shortcut(id, label, event.currentTarget)}
                data-over={id === 'budgets' && overBudget || undefined}
                aria-label={id === 'budgets' && overBudget ? '预算，有超支' : undefined}>
                <span className="ledger-shortcut-inner">
                  <FeatureIcon name={id} size={20} />
                  <span>{label}</span>
                </span>
              </button>)}
          </nav>
        </div>
        <DeckStand />
      </section>
    </header>
    {monthBills.length ? <LedgerDays skipEntrance={coldStart} key={month} bills={monthBills} data={data} today={today} editBill={editBill} actions={actions} highlightId={highlight?.id} />
    : <Empty icon={<Icon name="receipt" />} title="本月还没有账单">
      <button type="button" className="secondary-button" onClick={() => newBill()}>记一笔</button>
    </Empty>}
    {pull && <m.div className="ledger-pull-hint" data-direction={pull.direction} data-armed={pull.armed}
      style={{ '--pull-distance': offset } as CSSProperties} role="status">
      {pull.armed ? '松手' : pull.direction === 'up' ? '上拉' : '下拉'}查看 {month.slice(0, 4) === pull.target.slice(0, 4) ? Number(pull.target.slice(5)) + ' 月' : monthLabel(pull.target)}
    </m.div>}
  </div>
}
