import {
  Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import type { Snapshot } from '../data/model'
import { resolveIcon } from '../data/icon-catalog'
import { daysInMonth, money, shiftMonth, summarize } from '../data/format'
import { Empty, MonthControl, PageHeader } from '../ui/controls'
import { AnimatedMoney, useChartMotion, useChartSeries } from '../ui/animated-data'
import { EntryHabits } from '../ui/EntryHabits'
import { CategoryBadge, Icon } from '../ui/icons'

const tick = { fill: '#68685e', fontSize: 12 }
const tooltip = (value: unknown) => typeof value === 'number' ? money(Math.round(value * 100)) : ''
const tooltipStyle = { borderRadius: 12, borderColor: '#e9e8df', boxShadow: '0 5px 18px #1c1b1610' }
const axisProps = { tick, tickLine: false, axisLine: false }

export default function Statistics({ data, month, today, onMonth }: {
  data: Snapshot; month: string; today: string; onMonth: (value: string) => void
}) {
  const chartMotion = useChartMotion()
  const monthBills = data.bills.filter(bill => bill.date.startsWith(month))
  const { income, expense, balance } = summarize(monthBills)
  const byDay = new Map<string, bigint>()
  const byCategory = new Map<string, bigint>()
  for (const bill of monthBills) {
    if (bill.type !== 'expense') continue
    const amount = BigInt(bill.amountFen)
    byDay.set(bill.date, (byDay.get(bill.date) ?? 0n) + amount)
    byCategory.set(bill.categoryId, (byCategory.get(bill.categoryId) ?? 0n) + amount)
  }
  const daily = useChartSeries(Array.from({ length: daysInMonth(month) }, (_, index) => {
    const day = String(index + 1).padStart(2, '0')
    return { day: index + 1, expense: Number(byDay.get(month + '-' + day) ?? 0n) / 100 }
  }))
  const cutoff = month.startsWith('0001-') ? Math.min(Number(month.slice(5)), 6) : 6
  const monthly = useChartSeries(Array.from({ length: cutoff }, (_, index) => {
    const key = shiftMonth(month, index - cutoff + 1)
    const { income, expense } = summarize(data.bills.filter(bill => bill.date.startsWith(key)))
    return { month: Number(key.slice(5)) + '月', income: Number(income) / 100, expense: Number(expense) / 100 }
  }))
  const ranked = [...byCategory].sort(([, a], [, b]) => a === b ? 0 : a > b ? -1 : 1)
    .map(([id, amount]) => {
      const category = data.categories.find(row => row.id === id)
      const percentage = Number((amount * 1000n + expense / 2n) / expense) / 10
      return { id, name: category?.name ?? '其他', category,
        amount, yuan: Number(amount) / 100, percentage, color: resolveIcon(category).palette.chart }
    })
  const slices = useChartSeries(ranked.map(({ id, name, yuan, color }) => ({ id, name, yuan, color })))

  return (
    <>
      <PageHeader title="统计" action={<MonthControl month={month} onChange={onMonth} />} />
      <section className="card stats-summary" aria-label="当月收支">
        <div><span className="legend-dot green-dot" />当月收入<AnimatedMoney amount={income} /></div>
        <div><span className="legend-dot yellow-dot" />当月支出<AnimatedMoney amount={expense} /></div>
        <div>结余<AnimatedMoney amount={balance} /></div>
      </section>
      <div className="stats-grid">
        <section className="card chart-card">
          <div className="section-heading"><h2>每日支出</h2></div>
          {expense ? <div className="chart-frame" role="img" aria-label="当月每日支出折线图">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={daily} margin={{ top: 12, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="#eeeeea" strokeDasharray="4 5" />
                <XAxis dataKey="day" minTickGap={14} {...axisProps} />
                <YAxis width={49} tickCount={4} {...axisProps} />
                <Tooltip formatter={tooltip} labelFormatter={value => value + ' 日'} contentStyle={tooltipStyle} />
                <Line type="linear" name="支出" dataKey="expense" stroke="#ce9812" strokeWidth={2.5}
                  dot={false} activeDot={{ r: 5 }} {...chartMotion} />
              </LineChart>
            </ResponsiveContainer>
          </div> : <Empty icon={<Icon name="chart" />} title="当月还没有支出" />}
        </section>
        <section className="card chart-card">
          <div className="section-heading"><h2>月度收支趋势</h2><span>截至所选月份</span></div>
          <div className="chart-frame" role="img" aria-label="近六个月收入与支出对比图">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthly} margin={{ top: 12, right: 12, left: 0, bottom: 0 }} barGap={3}>
                <CartesianGrid vertical={false} stroke="#eeeeea" strokeDasharray="4 5" />
                <XAxis dataKey="month" {...axisProps} />
                <YAxis width={49} tickCount={4} domain={[0, max => max || 1]} {...axisProps} />
                <Tooltip formatter={tooltip} contentStyle={tooltipStyle} />
                <Bar name="收入" dataKey="income" fill="#6c9c87" radius={[4, 4, 0, 0]} maxBarSize={18} {...chartMotion} />
                <Bar name="支出" dataKey="expense" fill="#e8b935" radius={[4, 4, 0, 0]} maxBarSize={18} {...chartMotion} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="chart-legend"><span><i className="legend-dot green-dot" />收入</span><span><i className="legend-dot yellow-dot" />支出</span></div>
        </section>
        <section className="card chart-card breakdown">
          <div className="section-heading"><h2>支出分类</h2></div>
          {ranked.length ? <div className="breakdown-grid">
            <div className="pie-wrap" role="img" aria-label="消费分类占比环形图">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={slices} dataKey="yuan" nameKey="name" innerRadius="70%" outerRadius="92%" paddingAngle={ranked.length > 1 ? 2 : 0}
                    stroke="none" {...chartMotion}>
                    {slices.map(row => <Cell key={row.id} fill={row.color} />)}
                  </Pie>
                  <Tooltip formatter={tooltip} contentStyle={tooltipStyle} />
                </PieChart>
              </ResponsiveContainer>
              <div className="pie-label"><Icon name="pie" size={23} /><span>{ranked.length} 个分类</span></div>
            </div>
            <div className="ranking">
              <h3>支出排行榜</h3>
              {ranked.map(row => <div className="rank-row" key={row.id}>
                <CategoryBadge category={row.category} className="rank-icon" size={18} />
                <div className="rank-content">
                  <div><strong>{row.name}</strong><small>{row.percentage}%</small></div>
                  <div className="rank-track"><span style={{ width: row.percentage + '%', backgroundColor: row.color }} /></div>
                </div>
                <strong className="row-money">{money(row.amount)}</strong>
              </div>)}
            </div>
          </div> : <Empty icon={<Icon name="pie" />} title="记下支出后即可查看分类占比" />}
        </section>
      </div>
      <EntryHabits data={data} month={month} today={today} />
    </>
  )
}
