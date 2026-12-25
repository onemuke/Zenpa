import { useEffect, useMemo, useState } from 'react'
import { SunIcon } from '@phosphor-icons/react/dist/csr/Sun'
import { CloudFogIcon } from '@phosphor-icons/react/dist/csr/CloudFog'
import { fogCategory, sunshine } from '../data/sunshine'
import { daysBetween } from '../data/format'
import { useRepository } from '../ui/RepositoryProvider'
import { monthDates } from '../data/calendar'
import type { BookData } from '../data/model'
import { DialogPresence } from '../ui/animation'
import { CalendarWeek } from '../ui/MonthGrid'
import { MonthPicker } from '../ui/p4'
import { Sheet, SubHeader } from '../ui/controls'
import { useBillsByCategory } from '../ui/use-bills'

export function Sunshine({ data, today }: { data: Pick<BookData, 'categories'>; today: string }) {
  const fog = useMemo(() => fogCategory(data.categories), [data.categories])
  const repository = useRepository()
  const [last, setLast] = useState<string>()
  const [open, setOpen] = useState(false)
  const [month, setMonth] = useState(today.slice(0, 7))
  useEffect(() => {
    if (!fog) return
    const sub = repository.observeLatestCategoryDate(fog.id, today, setLast)
    return () => sub.unsubscribe()
  }, [repository, fog, today])
  const fogBills = useBillsByCategory(fog?.id, '', today, open)
  const record = useMemo(() => open ? sunshine({ categories: data.categories, bills: fogBills }, today) : undefined,
    [open, fogBills, data.categories, today])
  if (!fog || !last) return null
  const current = daysBetween(last, today)
  return <>
    <button className="sun-chip" type="button" aria-label={'晴天记录，连续 ' + current + ' 天'}
      onClick={() => { setMonth(today.slice(0, 7)); setOpen(true) }}>
      <SunIcon weight="fill" size={23} />{current} 天
    </button>
    <DialogPresence>{record && <Sheet key="sunshine" title="晴天记录" close={() => setOpen(false)} fullHeight>
      <SubHeader title="晴天记录" backLabel="明细" back={() => setOpen(false)} />
      <SunshineHistory record={record} month={month} setMonth={setMonth} today={today} />
    </Sheet>}</DialogPresence>
  </>
}

function SunshineHistory({ record, month, setMonth, today }: {
  record: NonNullable<ReturnType<typeof sunshine>>; month: string; setMonth: (month: string) => void; today: string
}) {
  const { current, best, dates, counts, first, trend } = record
  const { days, offset } = monthDates(month)
  const sunnyDays = days.filter(row => row.date >= first && row.date <= today && !dates.has(row.date)).length
  const peak = Math.max(1, ...trend.map(row => row.count))
  return <div className="sheet-scroll sunshine">
    <section className="sun-score">
      <SunIcon weight="fill" size={92} />
      <div>连续晴天<strong>{current} <small>天</small></strong></div>
      <div>最长晴天<b>{best} 天</b></div>
    </section>
    <section className="subscription-calendar sun-calendar" aria-label="晴天日历">
      <MonthPicker month={month} onMonth={setMonth} />
      <CalendarWeek />
      <div className="subscription-calendar-grid" key={month}>
        {days.map(({ date, day }) => {
          const fog = dates.has(date)
          const tracked = date >= first && date <= today
          return <div className="sun-day" key={date} style={day === 1 ? { gridColumnStart: offset + 1 } : undefined}
            data-weather={tracked ? fog ? 'fog' : 'sun' : undefined} aria-current={date === today ? 'date' : undefined}
            aria-label={date + (tracked ? fog ? ' 迷雾' : ' 晴天' : '')}>
            <span className="subscription-day-number">{day}</span>
            {tracked && (fog ? <CloudFogIcon size={18} weight="bold" /> : <SunIcon weight="fill" size={18} />)}
          </div>
        })}
      </div>
      <div className="calendar-insights">
        <span>晴天 <b>{sunnyDays}</b> 天</span>
        <span>迷雾 <b>{counts.get(month) ?? 0}</b> 次</span>
      </div>
    </section>
    <section className="sun-history"><h3>每月迷雾次数</h3>
      <div className="sun-trend">{trend.map(row => <button key={row.month} type="button"
        aria-pressed={month === row.month} onClick={() => setMonth(row.month)}>
        {row.count}<i style={{ height: Math.max(3, 56 * row.count / peak) }} />
        {Number(row.month.slice(5))}月
      </button>)}</div>
    </section>
  </div>
}
