import { useMemo, useState } from 'react'
import { amountText } from '../data/format'
import type { Bill } from '../data/model'
import { statementTotals } from '../data/statements'
import { Select } from '../ui/controls'
import { Icon } from '../ui/icons'

const zero = { income: 0n, expense: 0n, balance: 0n }

export function Statements({ bills, today, month, back, openMonth }: {
  bills: Bill[]; today: string; month: string; back: () => void; openMonth: (month: string) => void
}) {
  const currentYear = today.slice(0, 4)
  const [selectedYear, setSelectedYear] = useState(month.slice(0, 4))
  const [annual, setAnnual] = useState(false)
  const { total, months, years } = useMemo(() => statementTotals(bills), [bills])
  const year = years.has(selectedYear) ? selectedYear : currentYear
  const yearOptions = [...new Set([...years.keys(), currentYear])].sort().reverse()
  const monthKeys = year === currentYear
    ? Array.from({ length: Number(today.slice(5, 7)) }, (_, index) => year + '-' + String(index + 1).padStart(2, '0'))
    : [...months.keys()].filter(key => key.startsWith(year))
  const period = annual ? '年' : '月'
  const scope = annual ? '总' : '年'
  const summary = annual ? total : years.get(year) ?? zero
  const rows = annual ? yearOptions : monthKeys.sort().reverse()

  return <div className="statements-page">
    <header className="statements-header">
      <button type="button" className="back-button" onClick={back}><Icon name="arrow-left" size={17} />明细</button>
      <div className="segmented" role="group" aria-label="账单周期">
        <button type="button" aria-pressed={!annual} onClick={() => setAnnual(false)}>月账单</button>
        <button type="button" aria-pressed={annual} onClick={() => setAnnual(true)}>年账单</button>
      </div>
      {!annual && <Select aria-label="选择年份" value={year} onChange={event => setSelectedYear(event.currentTarget.value)}>
        {yearOptions.map(value => <option key={value} value={value}>{Number(value)}年</option>)}
      </Select>}
    </header>
    <section className="statement-summary" aria-label={scope + '账单汇总'}>
      <span className="statement-watermark" aria-hidden="true">¥</span>
      <dl>
        <div><dt>{scope}结余</dt><dd>{amountText(summary.balance, 2, true)}</dd></div>
        <div><dt>{scope}收入</dt><dd>{amountText(summary.income, 2, true)}</dd></div>
        <div><dt>{scope}支出</dt><dd>{amountText(summary.expense, 2, true)}</dd></div>
      </dl>
    </section>
    <table className="statement-table" aria-label={annual ? '年账单明细' : Number(year) + '年月账单明细'}>
      <thead><tr>
        <th scope="col">{annual ? '年份' : '月份'}</th>
        <th scope="col">{period}收入</th>
        <th scope="col">{period}支出</th>
        <th scope="col">{period}结余</th>
        <th aria-hidden="true" />
      </tr></thead>
      <tbody>{rows.map(key => {
        const amounts = (annual ? years : months).get(key) ?? zero
        return <tr key={key}>
          <th scope="row"><button type="button" onClick={() => {
            if (annual) {
              setSelectedYear(key)
              setAnnual(false)
            } else openMonth(key)
          }}>{annual ? Number(key) + '年' : Number(key.slice(5)) + '月'}</button></th>
          <td>{amountText(amounts.income, 2, true)}</td>
          <td>{amountText(amounts.expense, 2, true)}</td>
          <td>{amountText(amounts.balance, 2, true)}</td>
          <td aria-hidden="true"><Icon name="caret-right" size={14} /></td>
        </tr>
      })}</tbody>
    </table>
  </div>
}
