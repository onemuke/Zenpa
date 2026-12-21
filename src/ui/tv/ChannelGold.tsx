import { AnimatePresence, m } from 'motion/react'
import type { CSSProperties } from 'react'
import { amountText, compactMoney } from '../../data/format'
import { motionEase, motionTime } from '../animation'
import type { TvChannelProps } from './types'

function digitWidth(text: string) {
  return [...text].reduce((sum, char) => sum + (char === ',' || char === '.' ? .32 : char === '1' ? .57 : .76), 0)
}

export function ChannelGold({ month, current, totals, chart, highlight, privacy, reduced, children }: TvChannelProps) {
  const [expenseWhole, expenseFraction] = amountText(totals.expense, 2, true).split('.')
  const expenseCents = expenseFraction === '00' ? '' : '.' + expenseFraction
  // 按 Rubik 字宽预留位置，黄金频道的货币符号、小数更大，字距更紧。
  const expenseFit = .62 + digitWidth(expenseWhole) - expenseWhole.length * .05 + digitWidth(expenseCents) * .56
  const [incomeWhole, incomeFraction] = amountText(totals.income, 2, true).split('.')
  const incomeCents = incomeFraction === '00' ? '' : '.' + incomeFraction
  const [balance, balanceCents] = compactMoney(totals.balance).split('.')
  const subLength = Math.max(incomeWhole.length + incomeCents.length, balance.length + (balanceCents ? balanceCents.length + 1 : 0))
  const expenseRefreshed = highlight?.totals.includes('expense')
  const incomeRefreshed = highlight?.totals.includes('income')
  const balanceSign = privacy ? 'zero' : totals.balance < 0n ? 'negative' : totals.balance > 0n ? 'positive' : 'zero'

  return <>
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
  </>
}
