import '../styles/statements.css'
import { useDisplayMoney } from '../native/preferences'
import { DateField } from '../ui/DatePicker'
import { useMemo, useState } from 'react'
import type { DayStat } from '../data/model'
import { periodAverage } from '../data/statistics'
import { statementTotalsFromDays } from '../data/statements'
import { Icon } from '../ui/icons'
import { LedgerBackButton, Spark } from '../ui/p4'
import { SwitchTabs } from '../ui/SwitchTabs'

const zero = { income: 0n, expense: 0n, balance: 0n }

export function Statements({ dayStats, today, month, back, openMonth }: {
  dayStats: readonly DayStat[]; today: string; month: string; back: () => void; openMonth: (month: string) => void
}) {
  const { compactMoney, amountText, privacy } = useDisplayMoney()
  const currentYear = today.slice(0, 4)
  const [year, setYear] = useState(month.slice(0, 4))
  const [annual, setAnnual] = useState(false)
  const { total, months, years } = useMemo(() => statementTotalsFromDays(dayStats), [dayStats])
  const yearOptions = [...new Set([...years.keys(), month.slice(0, 4), currentYear])].sort().reverse()
  const monthCount = year === currentYear ? Number(today.slice(5, 7)) : 12
  const rows = annual ? yearOptions : Array.from({ length: monthCount }, (_, index) =>
    year + '-' + String(monthCount - index).padStart(2, '0'))
  const scope = annual ? '总' : '年'
  const summary = annual ? total : years.get(year) ?? zero
  const [whole, fraction] = compactMoney(summary.balance).split('.')
  const activePeriod = annual ? year : month
  function display(value: bigint) {
    return amountText(value, 2, true).replace(/\.00$/, '')
  }
  const totalIncome = display(summary.income)
  const totalExpense = display(summary.expense)
  const avgMonthlyExpense = !annual && summary.expense > 0n ? periodAverage(summary.expense, 'year', year, today) : undefined
  const savingsRate = summary.income > 0n
    ? Number((summary.balance * 1000n) / summary.income) / 10
    : undefined
  return <div className="statements-page">
    <header className="statements-header detail-toolbar">
      <LedgerBackButton back={back} />
      <SwitchTabs label="账单周期" options={{ month: '月账单', year: '年账单' }}
        value={annual ? 'year' : 'month'} onChange={value => setAnnual(value === 'year')} />
      {!annual && <DateField mode="year" title="选择年份" value={year} years={yearOptions} onChange={setYear} />}
    </header>
    <section className="statement-summary" aria-label={scope + '账单汇总'}>
      <span className="statement-watermark" aria-hidden="true">¥<Spark className="statement-spark" /></span>
      <dl>
        <div className="statement-balance"><dt>{scope}结余</dt>
          <dd data-long={whole.length + (fraction ? 2 : 0) > 10}>{whole}{fraction && <small>.{fraction}</small>}</dd>
        </div>
        <div className="statement-subtotal"><dt>{scope}收入</dt><dd data-long={totalIncome.length > 11}>{totalIncome}</dd></div>
        <div className="statement-subtotal"><dt>{scope}支出</dt><dd data-long={totalExpense.length > 11}>{totalExpense}</dd></div>
      </dl>
      {((!privacy && savingsRate !== undefined) || avgMonthlyExpense !== undefined) && <p className="statement-meta">
        {!privacy && savingsRate !== undefined && <span>结余率 <b>{savingsRate.toFixed(1)}%</b></span>}
        {avgMonthlyExpense !== undefined && <span>月均支出 <b>{compactMoney(avgMonthlyExpense)}</b></span>}
      </p>}
    </section>
    <section className="statement-table" aria-label={annual ? '年账单明细' : Number(year) + '年月账单明细'}>
      <div className="statement-columns" aria-hidden="true">
        <span>{annual ? '年份' : '月份'}</span><span>收入</span><span>支出</span><span>结余</span>
      </div>
      {rows.map(key => {
        const amounts = (annual ? years : months).get(key)
        const label = annual ? Number(key) + '年' : Number(key.slice(5)) + '月'
        const income = amounts ? display(amounts.income) : '—'
        const expense = amounts ? display(amounts.expense) : '—'
        const balance = amounts ? (!privacy && amounts.balance > 0n ? '+' : '') + display(amounts.balance) : '—'
        const length = Math.max(income.length, expense.length, balance.length)
        return <button key={key} type="button" className="statement-row" aria-current={key === activePeriod || undefined}
          aria-label={amounts ? `${label}，收入 ${income}，支出 ${expense}，结余 ${balance}` : label + '，无记录'}
          data-empty={!amounts || undefined} data-size={length > 10 ? 'large' : length > 8 ? 'medium' : undefined}
          onClick={() => {
            if (annual) {
              setYear(key)
              setAnnual(false)
            } else openMonth(key)
          }}>
          <strong>{label}</strong>
          <span><small>收入</small>{income}</span>
          <span><small>支出</small>{expense}</span>
          <b data-sign={!amounts || privacy || !amounts.balance ? undefined : amounts.balance > 0n ? 'positive' : 'negative'}>
            <small>结余</small>{balance}
          </b>
          <Icon name="caret-right" size={14} />
        </button>
      })}
    </section>
  </div>
}
