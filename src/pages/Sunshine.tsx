import { useMemo, useState } from 'react'
import { SunIcon } from '@phosphor-icons/react/dist/csr/Sun'
import { CloudFogIcon } from '@phosphor-icons/react/dist/csr/CloudFog'
import { sunshine } from '../data/sunshine'
import { monthDates } from '../data/calendar'
import type { Snapshot } from '../data/model'
import { DialogPresence } from '../ui/animation'
import { MonthControl, Sheet, SubHeader } from '../ui/controls'

export function Sunshine({ data, today }: { data: Snapshot; today: string }) {
  const record = useMemo(() => sunshine(data, today), [data.bills, data.categories, today])
  const [open, setOpen] = useState(false)
  const [month, setMonth] = useState(today.slice(0, 7))
  if (!record) return null
  const { current, best, dates, counts, first, trend } = record
  const { days, offset } = monthDates(month)
  const peak = Math.max(1, ...trend.map(row => row.count))
  return <>
    <button className="sun-chip" type="button" aria-label={'晴天记录，连续 ' + current + ' 天'}
      onClick={() => { setMonth(today.slice(0, 7)); setOpen(true) }}>
      <SunIcon weight="fill" size={23} />{current} 天
    </button>
    <DialogPresence>{open && <Sheet key="sunshine" title="晴天记录" close={() => setOpen(false)} fullHeight>
      <SubHeader title="晴天记录" backLabel="明细" back={() => setOpen(false)} />
      <div className="sheet-scroll sunshine">
        <section className="sun-score">
          <SunIcon weight="fill" size={92} />
          <div>连续晴天<strong>{current} 天</strong></div>
          <div>最长晴天<b>{best} 天</b></div>
        </section>
        <section>
          <MonthControl month={month} onChange={setMonth} />
          <div className="sun-calendar">
            {Array.from('一二三四五六日').map(label => <b key={label}>{label}</b>)}
            {days.map(({ date, day }) => {
              const fog = dates.has(date)
              const tracked = date >= first && date <= today
              return <span key={date} style={day === 1 ? { gridColumnStart: offset + 1 } : undefined}
                data-weather={tracked ? fog ? 'fog' : 'sun' : undefined} aria-current={date === today ? 'date' : undefined}
                aria-label={date + (tracked ? fog ? ' 迷雾' : ' 晴天' : '')}>
                {tracked && (fog ? <CloudFogIcon size={19} weight="bold" /> : <SunIcon weight="fill" size={19} />)}{day}
              </span>
            })}
          </div>
          <p>晴天 {days.filter(row => row.date >= first && row.date <= today && !dates.has(row.date)).length} 天
            <b>迷雾 {counts.get(month) ?? 0} 次</b></p>
        </section>
        <section><h3>每月迷雾次数</h3>
          <div className="sun-trend">{trend.map(row => <button key={row.month} type="button"
            aria-pressed={month === row.month} onClick={() => setMonth(row.month)}>
            {row.count}<i style={{ height: Math.max(3, 56 * row.count / peak) }} />
            {Number(row.month.slice(5))}月
          </button>)}</div>
        </section>
      </div>
    </Sheet>}</DialogPresence>
  </>
}
