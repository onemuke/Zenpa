import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { assetPositions, assetTrend } from '../data/assets'
import { localDate, money } from '../data/format'
import { accountTypeLabels } from '../data/model'
import type { Snapshot } from '../data/model'
import { Empty, SubHeader } from '../ui/controls'
import { AnimatedMoney, useChartMotion, useChartSeries } from '../ui/animated-data'
import { Icon, IconBadge } from '../ui/icons'

const axis = { tick: { fill: '#111111', fontSize: 12, fontWeight: 700 }, tickLine: false, axisLine: false } as const
const amounts = new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 1 })

export default function Assets({ data, back }: { data: Snapshot; back: () => void }) {
  const today = localDate()
  const chartMotion = useChartMotion()
  const positions = assetPositions(data, today)
  const trend = useChartSeries(assetTrend(data, today).map(row => ({
    month: Number(row.month.slice(5)) + '月', net: Number(row.net) / 100, formatted: money(row.net),
  })))
  return <>
    <SubHeader title="资产与负债" back={back} />
    <section className="balance-card" aria-label="资产汇总">
      <div className="balance-top">
        <div><span className="balance-label">净资产</span><AnimatedMoney className="balance-value" amount={positions.net} /></div>
        <span className="balance-mark"><Icon name="bank" size={24} /></span>
      </div>
      <div className="balance-pair">
        <div><span>总资产</span><AnimatedMoney amount={positions.totalAssets} /></div>
        <div><span>总负债</span><AnimatedMoney amount={positions.totalLiabilities} /></div>
      </div>
    </section>
    <section className="card chart-card">
      <div className="section-heading"><h2>净资产趋势</h2><span>近六个月</span></div>
      {trend.length > 1 ? <div className="chart-frame" role="img" aria-label="净资产趋势折线图">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={trend} margin={{ top: 11, right: 13, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="#11111124" strokeDasharray="4 4" />
            <XAxis dataKey="month" {...axis} />
            <YAxis width={53} tickCount={4} tickFormatter={value => amounts.format(value)} {...axis} />
            <Tooltip formatter={(value, _name, item) => item.payload?.formatted ?? value}
              contentStyle={{ borderRadius: 2, border: '2px solid #111111', boxShadow: '3px 3px 0 #111111', background: '#fffdf2', color: '#111111', fontWeight: 700 }} />
            <Line type="linear" name="净资产" dataKey="net" stroke="#111111" strokeWidth={2.8}
              dot={{ r: 4, fill: '#ffe000', stroke: '#111111', strokeWidth: 2 }}
              activeDot={{ r: 5.5, fill: '#ffe000', stroke: '#111111', strokeWidth: 2.5 }} {...chartMotion} />
          </LineChart>
        </ResponsiveContainer>
      </div> : <Empty icon={<Icon name="chart" />} title="有跨月记录后可查看趋势" />}
    </section>
    <section className="card budget-card">
      <div className="section-heading"><h2>账户资产分布</h2></div>
      {positions.assets.length ? positions.assets.map(({ account, amount }) => {
        const percent = Number((amount * 1000n + positions.totalAssets / 2n) / positions.totalAssets) / 10
        return <div className="asset-row" key={account.id}>
          <IconBadge appearance={account} fallback="wallet" size={18} />
          <div className="rank-content"><div><strong>{account.name}</strong><small>{account.type === 'credit' ? '溢缴' : accountTypeLabels[account.type]}</small></div>
            <div className="rank-track"><span style={{ width: percent + '%', background: '#ffe000' }} /></div>
          </div>
          <strong className="row-money">{money(amount)}</strong>
        </div>
      }) : <p className="quiet-row">当前没有正余额账户</p>}
    </section>
    <section className="card budget-card">
      <div className="section-heading"><h2>负债账户</h2></div>
      {positions.liabilities.length ? positions.liabilities.map(({ account, amount }) => <div className="asset-row" key={account.id}>
        <IconBadge appearance={account} fallback="wallet" size={18} />
        <span className="row-copy"><strong>{account.name}</strong><small>{accountTypeLabels[account.type]}</small></span>
        <strong className="row-money">{money(amount)}</strong>
      </div>) : <p className="quiet-row">当前没有负债</p>}
    </section>
  </>
}
