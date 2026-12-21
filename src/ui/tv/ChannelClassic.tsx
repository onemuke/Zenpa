import { AnimatePresence, m } from 'motion/react'
import type { CSSProperties } from 'react'
import { amountText, compactMoney } from '../../data/format'
import { motionEase, motionTime } from '../animation'
import type { TvChannelProps } from './types'

const summaryCards = [
  { type: 'income', label: '收入' },
  { type: 'expense', label: '支出' },
] as const

export function ChannelClassic({ month, current, totals, chart, highlight, privacy, reduced, children }: TvChannelProps) {
  const [balance, balanceCents] = compactMoney(totals.balance).split('.')
  const balanceSign = privacy ? 'zero' : totals.balance < 0n ? 'negative' : totals.balance > 0n ? 'positive' : 'zero'
  const scores = summaryCards.map(card => {
    const [whole, fraction] = amountText(totals[card.type], 2, true).split('.')
    const cents = fraction === '00' ? '' : '.' + fraction
    // 两侧统一字号，按 Rubik 数字、逗号和 45% 大小的小数分别预留空间。
    const width = [...whole].reduce((sum, char) => sum + (char === ',' ? .32 : char === '1' ? .57 : .76), 0)
    return { ...card, whole, cents, width }
  })
  const fit = Math.max(...scores.map(score => score.width + (score.cents ? .9 : 0)))
  const integerWidth = Math.max(...scores.map(score => score.cents ? score.width : 0), 1)

  return <>
    <div className="ledger-screen-split">
      {scores.map(({ type, label, whole, cents }) => {
        const refreshed = highlight?.totals.includes(type)
        return <button key={type} type="button" className={'ledger-total ledger-total-' + type}
          aria-label={privacy ? label + '，查看图表' : `${label} ${whole}${cents}，查看图表`} onClick={() => chart(type)}>
          <span className="ledger-total-label">{label}</span>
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
    </div>
    <div className="ledger-screen-foot">
      <div className="ledger-balance" data-sign={balanceSign} data-long={!privacy && fit > 6.5 || undefined}>
        <span className="ledger-balance-label">{current ? '本月结余' : '当月结余'}</span>
        <strong>{privacy ? '••••' : <>{balance}{balanceCents && <small>.{balanceCents}</small>}</>}</strong>
      </div>
      {children}
    </div>
  </>
}
