import { AnimatePresence, m } from 'motion/react'
import { useEffect, useState, type CSSProperties } from 'react'
import { compactMoney } from '../../data/format'
import type { LedgerHeadline } from '../../data/ledger-news'
import { triggerFeedback } from '../../native/feedback'
import { useMotionVisibility } from '../use-motion-visibility'
import { motionEase } from '../animation'
import { Icon } from '../icons'
import { useReminderStrip } from '../ReminderStrip'
import type { TvChannelProps } from './types'
import { ZenpaEyes } from './ZenpaEyes'

function PrintedAmount({ value }: { value: string }) {
  const [whole, cents] = value.split('.')
  return <strong>{whole}{cents && <small>.{cents}</small>}</strong>
}

function ReceiptTotals({ current, monthControl, totals, chart, privacy }: TvChannelProps) {
  const price = (amount: bigint) => privacy ? '••••' : compactMoney(amount)
  const expense = price(totals.expense)
  const income = price(totals.income)
  const balance = price(totals.balance)
  const label = current ? '本月支出' : '当月支出'
  const [whole, cents] = expense.split('.')
  const width = [...whole].reduce((sum, ch) => sum + (ch === ',' ? .28 : ch === '1' ? .54 : .71), cents ? .91 : 0)
  const longest = Math.max(income.length, balance.length)
  return <>
    {monthControl}
    <button type="button" className="zenpa-expense" onClick={() => chart('expense')}
      aria-label={privacy ? '支出，查看图表' : label + ' ' + expense + '，查看图表'}>
      <span className="zenpa-amount" style={{ '--print-width': width } as CSSProperties}>
        <PrintedAmount value={expense} />
      </span>
    </button>
    <div className="zenpa-totals" data-long={income.length + balance.length > 12 || undefined}
      data-rows={longest > 10 || undefined}
      style={{ '--print-length': longest } as CSSProperties}>
      <button type="button" onClick={() => chart('income')} aria-label={privacy ? '收入，查看图表' : '收入 ' + income + '，查看图表'}>
        收入<PrintedAmount value={income} />
      </button>
      <i aria-hidden="true" />
      <span data-negative={!privacy && totals.balance < 0n || undefined}>结余<PrintedAmount value={balance} /></span>
    </div>
  </>
}

function NewsLine({ item }: { item: LedgerHeadline }) {
  return <span className="zenpa-line" data-wide={item.label.length + item.value.length > 14 || undefined}>
    <span>{item.label}</span><i /><b>{item.value}</b>
  </span>
}

export function ChannelZenpa(props: TvChannelProps) {
  const { month, currentControl, switchChannel, headlines, reminders, highlight, reduced, privacy } = props
  const reminder = useReminderStrip(reminders, 'receipt')
  const showingReminder = !!reminder && !reminder.collapsed
  const [observeNews, newsVisible] = useMotionVisibility()
  const [observeEyes, eyesVisible] = useMotionVisibility()
  const [expanded, setExpanded] = useState(false)
  const [index, setIndex] = useState(0)
  const count = headlines.length
  const canCycle = count > 1 && !showingReminder && !expanded
  const first = Math.max(0, headlines.findIndex(item => item.lead))
  const headline = count ? headlines[(first + index) % count] : undefined
  const entry = highlight?.totals.at(-1)
  useEffect(() => {
    setIndex(0)
    setExpanded(false)
  }, [month, privacy, showingReminder, reminder?.count, highlight?.sequence])
  useEffect(() => {
    if (!canCycle || reduced || !newsVisible) return
    const timer = window.setTimeout(() => setIndex(i => i + 1), 4500)
    return () => window.clearTimeout(timer)
  }, [canCycle, reduced, newsVisible, index, month, headlines])

  function toggleNews() {
    triggerFeedback('select')
    setExpanded(value => !value)
  }
  function speaker() {
    if (!canCycle) return toggleNews()
    triggerFeedback('select')
    setIndex(i => i + 1)
  }

  return <>
    <div className="zenpa-glass" data-privacy={privacy || undefined} data-entry={entry}
      data-broadcast={!!(count || reminder) || undefined}>
      <div className="zenpa-head" ref={observeEyes}>
        <ZenpaEyes visible={eyesVisible} privacy={privacy} reduced={reduced} entry={entry} />
        {currentControl}
      </div>
      <div className="zenpa-slot" />
      <div className="zenpa-printer">
        <AnimatePresence initial={false} mode="wait" key={String(privacy)}>
          <m.div className="zenpa-paper" key={month + (expanded ? '-news' : '')}
            initial={{ y: '-100%' }} animate={{ y: 0 }} exit={{ y: '-100%', transition: { duration: reduced ? 0 : .1 } }}
            transition={{ duration: reduced ? 0 : .2, ease: motionEase }}>
            {expanded ? <>
              <button type="button" className="zenpa-caption zenpa-back" onClick={toggleNews} aria-label="返回收支小票">
                月度快讯<Icon name="close" size={15} />
              </button>
              <div className="zenpa-list" role="region" aria-label="月度快讯" tabIndex={0}>
                {headlines.map(item => <NewsLine key={item.label} item={item} />)}
                {!count && <span>暂无快讯</span>}
              </div>
            </> : <>
              <ReceiptTotals {...props} />
              {!showingReminder && headline && <button type="button" className="zenpa-headline" ref={observeNews} onClick={toggleNews}
                aria-label={headline.text + '，查看全部快讯'}>
                <NewsLine item={headline} key={index} />
              </button>}
            </>}
            {showingReminder && reminder.strip}
          </m.div>
        </AnimatePresence>
      </div>
    </div>
    <div className="zenpa-panel">
      <button type="button" className="zenpa-tune" onClick={switchChannel} aria-label="切换频道，当前 CH.04">
        CH.04<span className="zenpa-knob" />
      </button>
      {reminder ? <button type="button" className="zenpa-reminders" aria-expanded={showingReminder}
        aria-label={`查看提醒，共${reminder.count}条`} onClick={() => {
          triggerFeedback('select')
          setExpanded(false)
          reminder.expand()
        }}>
        <span className="zenpa-light" data-pending>{reminder.count}</span>
      </button> : <span className="zenpa-light" aria-hidden="true" />}
      <button type="button" className="zenpa-speaker" onClick={speaker}
        aria-label={canCycle ? '下一条快讯' : expanded ? '收起快讯' : '查看全部快讯'}>
        <span className="zenpa-grille" aria-hidden="true"><i /><i /><i /></span>
        NEWS
      </button>
    </div>
  </>
}
