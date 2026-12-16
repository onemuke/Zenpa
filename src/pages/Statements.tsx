import { useDisplayMoney } from '../native/preferences'
import { DateField } from '../ui/DatePicker'
import { Fragment, useMemo, useState, type CSSProperties } from 'react'
import { amountText } from '../data/format'
import type { Bill } from '../data/model'
import { statementTotals } from '../data/statements'
import { Icon } from '../ui/icons'
import { LedgerBackButton, Spark, SwitchTabs } from '../ui/p4'

const zero = { income: 0n, expense: 0n, balance: 0n }

function amountEmWidth(text: string, bold = false) {
  let width = 0
  for (const ch of text) width += ch === ',' || ch === '.' ? (bold ? .36 : .34) : (bold ? .72 : .68)
  return width
}

function StatementAmount({ value }: { value: bigint }) {
  const { amountText } = useDisplayMoney()
  const groups = amountText(value, 2, true).split(',')
  return groups.map((group, index) => <Fragment key={index}>
    {group}{index < groups.length - 1 && <>,<wbr /></>}
  </Fragment>)
}

export function Statements({ bills, today, month, back, openMonth }: {
  bills: Bill[]; today: string; month: string; back: () => void; openMonth: (month: string) => void
}) {
  const { money, privacy } = useDisplayMoney()
  const currentYear = today.slice(0, 4)
  const [selectedYear, setSelectedYear] = useState(month.slice(0, 4))
  const [annual, setAnnual] = useState(false)
  const { total, months, years } = useMemo(() => statementTotals(bills), [bills])
  const year = years.has(selectedYear) ? selectedYear : currentYear
  const yearOptions = [...new Set([...years.keys(), currentYear])].sort()
  const monthsInYear = [...months.keys()].filter(key => key.startsWith(year))
  const monthKeys = year === currentYear
    ? [...new Set([
      ...Array.from({ length: Number(today.slice(5, 7)) }, (_, index) => year + '-' + String(index + 1).padStart(2, '0')),
      ...monthsInYear,
    ])]
    : monthsInYear
  const period = annual ? '年' : '月'
  const scope = annual ? '总' : '年'
  const summary = annual ? total : years.get(year) ?? zero
  const balance = money(summary.balance)
  const rows = annual ? yearOptions : monthKeys.sort().reverse()
  const activePeriod = annual ? year : month
  const rowItems = rows.map(key => ({ key, amounts: (annual ? years : months).get(key) ?? zero }))
  const activeMonthsCount = annual ? Math.max(1, months.size) : Math.max(1, rows.length)
  const avgMonthlyExpense = summary.expense / BigInt(activeMonthsCount)
  const savingsRate = summary.income > 0n
    ? Number((summary.balance * 1000n) / summary.income) / 10
    : undefined
  let flowWidth = 1
  let balanceWidth = 1
  for (const { amounts } of rowItems) {
    flowWidth = Math.max(
      flowWidth,
      amountEmWidth(amountText(amounts.income, 2, true)),
      amountEmWidth(amountText(amounts.expense, 2, true)),
    )
    balanceWidth = Math.max(
      balanceWidth,
      amountEmWidth((amounts.balance > 0n ? '+' : '') + amountText(amounts.balance, 2, true), true),
    )
  }

  return <div className="statements-page">
    <header className="statements-header detail-toolbar">
      <LedgerBackButton back={back} />
      <SwitchTabs label="账单周期" options={{ month: '月账单', year: '年账单' }}
        value={annual ? 'year' : 'month'} onChange={value => setAnnual(value === 'year')} />
      {!annual && <DateField mode="year" title="选择年份" value={year} years={yearOptions} onChange={setSelectedYear} />}
    </header>
    <section className="statement-summary" aria-label={scope + '账单汇总'}>
      <span className="statement-watermark" aria-hidden="true">¥<Spark className="statement-spark" /></span>
      <dl>
        <div className="statement-balance"><dt>{scope}结余</dt><dd data-long={balance.length > 11}>{privacy ? balance : <>{balance.slice(0, -3)}<small>{balance.slice(-3)}</small></>}</dd></div>
        <div className="statement-subtotal"><dt>{scope}收入</dt><dd data-long={summary.income >= 100_000_000n}><StatementAmount value={summary.income} /></dd></div>
        <div className="statement-subtotal"><dt>{scope}支出</dt><dd data-long={summary.expense >= 100_000_000n}><StatementAmount value={summary.expense} /></dd></div>
      </dl>
      {((!privacy && savingsRate !== undefined) || summary.expense > 0n) && <p className="statement-meta">
        {!privacy && savingsRate !== undefined && <span>结余率 <b>{savingsRate.toFixed(1)}%</b></span>}
        {summary.expense > 0n && <span>月均支出 <b>{money(avgMonthlyExpense).replace(/\.00$/, '')}</b></span>}
      </p>}
    </section>
    <table className="statement-table" aria-label={annual ? '年账单明细' : Number(year) + '年月账单明细'}
      style={{ '--flow-width': flowWidth, '--balance-width': balanceWidth } as CSSProperties}>
      <thead><tr>
        <th scope="col">{annual ? '年份' : '月份'}</th>
        <th scope="col">{period}收入</th>
        <th scope="col">{period}支出</th>
        <th scope="col">{period}结余</th>
        <th aria-hidden="true" />
      </tr></thead>
      <tbody>{rowItems.map(({ key, amounts }) => {
        const current = key === activePeriod
        return <tr key={key} data-current={current}>
          <th scope="row"><button type="button" aria-current={current || undefined} onClick={() => {
            if (annual) {
              setSelectedYear(key)
              setAnnual(false)
            } else openMonth(key)
          }}>{annual ? Number(key) + '年' : Number(key.slice(5)) + '月'}</button></th>
          <td><StatementAmount value={amounts.income} /></td>
          <td><StatementAmount value={amounts.expense} /></td>
          <td data-sign={privacy ? undefined : amounts.balance > 0n ? 'positive' : amounts.balance < 0n ? 'negative' : undefined}>{!privacy && amounts.balance > 0n && '+'}<StatementAmount value={amounts.balance} /></td>
          <td aria-hidden="true"><Icon name="caret-right" size={14} /></td>
        </tr>
      })}</tbody>
    </table>
  </div>
}
