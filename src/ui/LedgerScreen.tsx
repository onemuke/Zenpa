import { AnimatePresence, m, type MotionValue } from 'motion/react'
import { useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { amountText, compactMoney } from '../data/format'
import type { Bill } from '../data/model'
import { triggerFeedback } from '../native/feedback'
import { motionEase, motionTime, useAnimationPreference } from './animation'

const channelKey = 'zenpa:tv-channel'

function savedChannel() {
  try { return localStorage.getItem(channelKey) === '1' ? 1 : 2 } catch { return 2 }
}

export function LedgerScreen({ month, current, monthControl, totals, chart, highlight, privacy = false, scan, demo, children }: {
  month: string
  current: boolean
  monthControl: ReactNode
  totals: { expense: bigint; income: bigint; balance: bigint }
  chart: (type: Bill['type']) => void
  highlight?: { sequence: number; totals: Bill['type'][] }
  privacy?: boolean
  scan?: MotionValue<number>
  demo?: (channel: number) => void
  children?: ReactNode
}) {
  const { reduced } = useAnimationPreference()
  const [channel, setChannel] = useState(() => demo ? 2 : savedChannel())
  const [changed, setChanged] = useState(false)
  function changeChannel() {
    const next = channel === 1 ? 2 : 1
    triggerFeedback('select')
    setChannel(next)
    setChanged(!reduced)
    if (demo) demo(next)
    else {
      try { localStorage.setItem(channelKey, String(next)) } catch { /* 本次使用仍可换台 */ }
    }
  }

  const [expenseWhole, expenseFraction] = amountText(totals.expense, 2, true).split('.')
  const expenseCents = expenseFraction === '00' ? '' : '.' + expenseFraction
  // 按 Rubik 字宽预留位置，黄金频道的货币符号、小数更大，字距更紧。
  const digitWidth = (text: string) => [...text].reduce((sum, char) => sum + (char === ',' || char === '.' ? .32 : char === '1' ? .57 : .76), 0)
  const expenseWidth = digitWidth(expenseWhole)
  const expenseFit = channel === 2
    ? .62 + expenseWidth - expenseWhole.length * .05 + digitWidth(expenseCents) * .56
    : .52 + expenseWidth + (expenseCents ? .92 : 0)
  const [incomeWhole, incomeFraction] = amountText(totals.income, 2, true).split('.')
  const incomeCents = incomeFraction === '00' ? '' : '.' + incomeFraction
  const [balance, balanceCents] = compactMoney(totals.balance).split('.')
  const subLength = Math.max(incomeWhole.length + incomeCents.length, balance.length + (balanceCents ? balanceCents.length + 1 : 0))
  const expenseRefreshed = highlight?.totals.includes('expense')
  const incomeRefreshed = highlight?.totals.includes('income')
  const screenDrag = useRef<{ id: number; x: number; y: number } | undefined>(undefined)
  const swiped = useRef(false)
  const balanceSign = privacy ? 'zero' : totals.balance < 0n ? 'negative' : totals.balance > 0n ? 'positive' : 'zero'

  return <div className="ledger-screen" data-channel={channel}
    onPointerDown={event => {
      swiped.current = false
      screenDrag.current = event.isPrimary && event.button === 0
        && !(event.target instanceof Element && event.target.closest('.ledger-broadcast:not(.ledger-news)'))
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
      changeChannel()
    }}
    onClickCapture={event => { if (event.detail && swiped.current) event.stopPropagation() }}>
    <div className="ledger-screen-head">
      <div className="ledger-deck-channel">
        {monthControl}
      </div>
      <span className="ledger-tuner" aria-hidden="true" />
      <button type="button" className="ledger-osd-meta" onClick={changeChannel}
        aria-label={`切换频道，当前 CH.0${channel}`}>
        <span className="ledger-osd-ch">CH.0{channel}</span>
        <span className="ledger-osd-bars" />
      </button>
    </div>
    <div className="ledger-screen-stage">
      <button type="button" className="ledger-total ledger-total-expense ledger-hero-expense"
        aria-label={privacy ? '支出，查看图表' : `${current ? '本月支出' : '当月支出'} ¥${expenseWhole}${expenseCents}，查看图表`}
        onClick={() => chart('expense')}>
        <span className="ledger-stage-label">{current ? '本月支出' : '当月支出'}</span>
        <span className="ledger-reel ledger-stage-reel" aria-hidden="true">
          {privacy ? <span className="ledger-reel-value ledger-mask">••••</span> : <AnimatePresence initial={false}>
            <m.span className="ledger-reel-value ledger-stage-value" key={month} data-long={expenseFit > 8 || undefined}
              style={{ '--score-width': expenseFit } as CSSProperties}
              initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '-100%' }}
              transition={{ duration: reduced ? 0 : motionTime.page, ease: motionEase }}>
              <span className="ledger-total-amount" key={expenseRefreshed ? highlight?.sequence : 0} data-refreshed={expenseRefreshed ? '' : undefined}>
                <span className="ledger-currency">¥</span>
                <span className="ledger-digits" data-whole={expenseWhole}>{expenseWhole}</span>{expenseCents && <small>{expenseCents}</small>}
              </span>
            </m.span>
          </AnimatePresence>}
        </span>
      </button>
    </div>
    <div className="ledger-screen-foot">
      <div className="ledger-subtotals" data-long={(!privacy && subLength > 9) || undefined}
        style={{ '--sub-length': subLength } as CSSProperties}>
        <button type="button" className="ledger-sub ledger-sub-income ledger-total-income"
          aria-label={privacy ? '收入，查看图表' : `收入 ¥${incomeWhole}${incomeCents}，查看图表`}
          onClick={() => chart('income')}>
          <span className="ledger-sub-label">收入</span>
          <strong className="ledger-total-amount" key={incomeRefreshed ? highlight?.sequence : 0} data-refreshed={incomeRefreshed ? '' : undefined}>
            {privacy ? '••••' : <>¥{incomeWhole}{incomeCents && <small>{incomeCents}</small>}</>}
          </strong>
        </button>
        <div className="ledger-sub ledger-sub-balance" data-sign={balanceSign}>
          <span className="ledger-sub-label">结余</span>
          <strong>{privacy ? '••••' : <>{balance}{balanceCents && <small>.{balanceCents}</small>}</>}</strong>
        </div>
      </div>
      {children}
    </div>
    {changed && !reduced && <span key={channel} className="ledger-channel-static" onAnimationEnd={() => setChanged(false)} aria-hidden="true" />}
    <span className="ledger-screen-glare" aria-hidden="true" />
    <span className="ledger-screen-scanlines" aria-hidden="true" />
    <m.span style={{ opacity: scan }} className="ledger-screen-static" key={month} aria-hidden="true" />
  </div>
}
