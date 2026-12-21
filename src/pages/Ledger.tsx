import { m } from 'motion/react'
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { budgetsForMonth, budgetUsage, monthlySpending } from '../data/budgets'
import { emptyFilters, queryBills } from '../data/bill-query'
import { monthLabel, summarize } from '../data/format'
import { ledgerNews } from '../data/ledger-news'
import type { Bill, BookData } from '../data/model'
import type { dailyReminder, DueReminder } from '../data/reminders'
import { triggerFeedback } from '../native/feedback'
import { setPrivacyMode, usePrivacyMode } from '../native/preferences'
import { Sunshine } from './Sunshine'
import { NewsStrip, ReminderStrip } from '../ui/ReminderStrip'
import { LedgerDays, type LedgerActions } from '../ui/BillDay'
import { LedgerScreen } from '../ui/tv/LedgerScreen'
import { MonthControl } from '../ui/DatePicker'
import { Empty } from '../ui/controls'
import { EmptyArt } from '../ui/EmptyArt'
import { FeatureIcon, Icon } from '../ui/icons'
import { P4HeroTitle } from '../ui/p4'
import { useMonthPull } from '../ui/use-month-pull'

const shortcuts = [
  { id: 'statements', label: '账单' },
  { id: 'statistics', label: '图表' },
  { id: 'budgets', label: '预算' },
  { id: 'calendar', label: '日历' },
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

export function Ledger({ coldStart, data, bills, month, today, onMonth, newBill, editBill, openTips, shortcut, search, reminders, recordReminder, skipReminder, dailyPrompt, showReminders, actions, chart, highlight }: {
  data: BookData; bills: Bill[]; month: string; today: string; onMonth: (value: string) => void; newBill: (date?: string) => void
  editBill: (bill: Bill) => void; openTips: () => void; shortcut: (value: typeof shortcuts[number]['id'], label: string, button: HTMLButtonElement) => void
  actions: LedgerActions; chart: (type: Bill['type']) => void
  highlight?: { id: string; sequence: number; totals: Bill['type'][] }
  search: () => void; reminders: DueReminder[]; skipReminder: (row: DueReminder) => void; recordReminder: (row: DueReminder) => void
  dailyPrompt: ReturnType<typeof dailyReminder>
  coldStart: boolean
  showReminders?: boolean
}) {
  const page = useRef<HTMLDivElement>(null)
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
  const { overBudget, remaining } = useMemo(() => {
    const budgets = budgetsForMonth(data.budgets, month)
    if (!budgets.length) return { overBudget: false }
    const spending = monthlySpending(monthBills, month)
    const total = budgets.find(row => !row.categoryId)
    return {
      overBudget: budgets.some(row => budgetUsage(row, spending).over),
      remaining: total && budgetUsage(total, spending).remaining,
    }
  }, [monthBills, month, data.budgets])
  const hasReminder = month === current && (reminders.length > 0 || dailyPrompt)
  const headlines = useMemo(() => hasReminder ? [] : ledgerNews(data, monthBills, month, today, privacy, remaining),
    [hasReminder, data, monthBills, month, today, privacy, remaining])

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
      <section className="ledger-summary" aria-label={monthLabel(month) + '收支总览'}>
        <div className="ledger-deck">
          <DeckAntennas />
          <LedgerScreen month={month} current={month === current} totals={totals} chart={chart}
            highlight={highlight} privacy={privacy} scan={scan} monthControl={<>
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
            </>}>
            {showReminders && (hasReminder
              ? <ReminderStrip key={today} today={today} rows={reminders} daily={dailyPrompt}
                  record={recordReminder} skip={skipReminder} newBill={newBill} />
              : <NewsStrip key={month} headlines={headlines} />)}
          </LedgerScreen>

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
      </section>
    </header>
    {monthBills.length ? <LedgerDays skipEntrance={coldStart} key={month} bills={monthBills} data={data} today={today} editBill={editBill} actions={actions} highlightId={highlight?.id} />
    : <div className="ledger-empty-wrap">
      <section className="ledger-empty-card">
        <Empty art={<EmptyArt name="ledger" size={108} />} title="本月还没有账单">
          <button type="button" className="primary-button ledger-empty-cta" onClick={() => newBill()}>
            <Icon name="plus" size={18} />记一笔
          </button>
        </Empty>
      </section>
      <button type="button" className="ledger-tips-link" onClick={openTips}>
        <span className="ledger-tips-icon" aria-hidden="true"><Icon name="book" size={16} /></span>
        <span className="ledger-tips-copy">
          <strong>隐藏使用技巧</strong>
          <small>长按记账 · 左滑再记 · 滑动换台</small>
        </span>
        <Icon name="caret-right" size={16} />
      </button>
    </div>}
    {pull && <m.div className="ledger-pull-hint" data-direction={pull.direction} data-armed={pull.armed}
      style={{ '--pull-distance': offset } as CSSProperties} role="status">
      {pull.armed ? '松手' : pull.direction === 'up' ? '上拉' : '下拉'}查看 {month.slice(0, 4) === pull.target.slice(0, 4) ? Number(pull.target.slice(5)) + ' 月' : monthLabel(pull.target)}
    </m.div>}
  </div>
}
