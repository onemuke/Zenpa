import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { daysInMonth, localDate, shiftDate, shiftMonth } from '../data/format'
import { wheelTick } from '../native/feedback'
import { DialogPresence, useAnimationPreference } from './animation'
import { Sheet, useEventCallback } from './controls'
import { Icon } from './icons'

const rowHeight = 46
const pad = (n: number) => String(n).padStart(2, '0')
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max))

function Wheel({ unit, value, min, max, years, month, change }: {
  unit: string; value: number; min: number; max: number; years?: string[]; month?: string; change: (n: number) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const alignedCount = useRef<number | undefined>(undefined)
  const { reduced } = useAnimationPreference()
  const index = years ? years.findIndex(year => Number(year) === value) : value - min
  const count = years?.length ?? max - min + 1
  // 月份与时间滚轮可跨首尾循环，停稳后回到中间一组，年份保持独立。
  const padded = unit === '时' || unit === '分'
  const loop = (unit === '月' && count === 12) || (unit === '时' && count === 24) || (unit === '分' && count === 60)
  const center = loop ? count * 3 : 0
  const length = count + center * 2
  const numberAt = (i: number) => years ? Number(years[i]) : i % count + min
  const firstDay = month ? new Date(month + '-01T00:00:00Z').getUTCDay() : 0
  const weekday = (day: number) => (firstDay + day - 1) % 7

  useLayoutEffect(() => {
    const element = ref.current!
    function align() {
      const current = Math.round(element.scrollTop / rowHeight)
      if (alignedCount.current !== count || current >= length || current % count !== index) {
        element.scrollTop = (center + index) * rowHeight
      }
      alignedCount.current = count
    }
    // 父弹窗在子组件挂载后才显示。
    if (element.clientHeight) align()
    else {
      const frame = requestAnimationFrame(align)
      return () => cancelAnimationFrame(frame)
    }
  }, [index, min, center, count, length])

  // 保留完整滚动距离，只渲染当前年份附近的选项。
  const start = loop ? 0 : Math.max(0, index - 40)
  const end = loop ? length : Math.min(count, index + 41)
  function moveTo(i: number) {
    ref.current?.scrollTo({ top: i * rowHeight, behavior: reduced ? 'instant' : 'smooth' })
  }
  return <div className="date-wheel" ref={ref} role="spinbutton" tabIndex={0}
    aria-label={unit} aria-valuenow={value} aria-valuemin={numberAt(0)} aria-valuemax={numberAt(count - 1)}
    aria-valuetext={(padded ? pad(value) : value) + unit + (month ? ' 周' + '日一二三四五六'[weekday(value)] : '')}
    onScroll={event => {
      if (!alignedCount.current) return
      const next = clamp(Math.round(event.currentTarget.scrollTop / rowHeight), 0, length - 1)
      if (next % count !== index) {
        wheelTick()
        change(numberAt(next))
      }
    }}
    onScrollEnd={event => {
      if (!loop || !alignedCount.current) return
      const wheel = event.currentTarget
      const i = Math.round(wheel.scrollTop / rowHeight)
      if (i < center || i >= center + count) wheel.scrollTop = (center + i % count) * rowHeight
    }}
    onKeyDown={event => {
      const steps: Record<string, number> = { ArrowUp: -1, ArrowDown: 1, PageUp: -10, PageDown: 10, Home: -count, End: count }
      if (!(event.key in steps)) return
      event.preventDefault()
      const next = index + steps[event.key]
      change(numberAt(loop && event.key.startsWith('Arrow') ? (next + count) % count : clamp(next, 0, count - 1)))
    }}>
    <div aria-hidden="true" style={{ paddingTop: start * rowHeight, paddingBottom: (length - end) * rowHeight }}>
      {Array.from({ length: end - start }, (_, offset) => {
        const i = start + offset
        const n = numberAt(i)
        const week = weekday(n)
        return <div key={i} className="wheel-row" data-selected={i % count === index || undefined} onClick={() => moveTo(i)}>
          <div className="wheel-label">
            <b>{padded ? pad(n) : n}</b><span>{unit}</span>
            {month && <small data-weekend={week === 0 || week === 6 || undefined}>周{'日一二三四五六'[week]}</small>}
          </div>
        </div>
      })}
    </div>
  </div>
}

type PickerProps = {
  title: string; value: string; onChange: (value: string) => void
  mode?: 'date' | 'month' | 'year' | 'day' | 'time'; min?: string; max?: string; years?: string[]
  future?: boolean; clearable?: boolean; disabled?: boolean
}

export function DateSheet({ title, value, onChange, close, mode = 'date', min = '0001-01-01', max = '9999-12-31',
  future, clearable, years }: PickerProps & { close: () => void }) {
  const today = localDate()
  const [draft, setDraft] = useState(() => {
    if (mode === 'time') return /^\d{2}:\d{2}$/.test(value) ? value : '09:00'
    if (mode !== 'date') return value
    const date = value || today
    return date < min ? min : date > max ? max : date
  })
  const [settled, setSettled] = useState(draft)
  const touching = useRef(false)
  const settle = useEventCallback(() => {
    if (!touching.current) setSettled(draft)
  })
  const timer = useRef<number>(undefined)
  useLayoutEffect(() => () => window.clearTimeout(timer.current), [])
  function scheduleHighlight() {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(settle, 100)
  }
  function release() {
    touching.current = false
    scheduleHighlight()
  }
  const [y, m, d] = draft.split('-').map(Number)
  const [hour = 9, minute = 0] = mode === 'time' ? draft.split(':').map(Number) : []
  // 连续滑过短月份时保留原来选的日号。
  const preferredDay = useRef(d)
  const month = draft.slice(0, 7)
  const [minY, minM, minD] = min.split('-').map(Number)
  const [maxY, maxM, maxD] = max.split('-').map(Number)
  function setMonth(year: number, monthNumber: number) {
    const key = String(year).padStart(4, '0') + '-' + pad(monthNumber)
    if (mode === 'month') return setDraft(key > max.slice(0, 7) ? max.slice(0, 7) : key)
    const date = key + '-' + pad(Math.min(preferredDay.current, daysInMonth(key)))
    setDraft(date < min ? min : date > max ? max : date)
  }
  function commit(next: string) {
    if (next !== value) onChange(next)
    close()
  }
  const shortcuts = mode === 'month'
    ? ['上月', '本月', '下月'].map((label, i) => ({ label, key: shiftMonth(today.slice(0, 7), i - 1) }))
      .filter(row => row.key <= max.slice(0, 7))
    : mode === 'time' ? ['09:00', '12:00', '21:00'].map(key => ({ label: key, key }))
      : mode === 'date' ? (future ? ['今天', '明天', '后天'] : ['今天', '昨天', '前天'])
        .map((label, i) => ({ label, key: shiftDate(today, future ? i : -i) })) : []
  return createPortal(<Sheet title={title} compact close={close} confirm={() => commit(draft)}>
    <div className="sheet-scroll date-picker">
      {!!shortcuts.length && <div className="date-shortcuts">
        {shortcuts.map(({ label, key }) => <button type="button" key={key} aria-pressed={key === settled}
          disabled={mode === 'date' && (key < min || key > max)} onClick={() => commit(key)}>{label}</button>)}
      </div>}
      <div className="date-wheels" data-mode={mode}
        onTouchStart={() => { touching.current = true }} onTouchEnd={release} onTouchCancel={release}
        onScrollCapture={scheduleHighlight} data-single={years?.length === 1 || (mode === 'date' && min === max) || undefined}
        style={{ '--row': rowHeight + 'px' } as React.CSSProperties}>
        {mode !== 'day' && mode !== 'time' && <Wheel unit="年" min={minY} max={maxY} years={years} value={y}
          change={n => mode === 'year' ? setDraft(String(n).padStart(4, '0')) : setMonth(n, m)} />}
        {(mode === 'date' || mode === 'month') && <Wheel unit="月" value={m}
          min={y === minY ? minM : 1} max={y === maxY ? maxM : 12} change={n => setMonth(y, n)} />}
        {mode === 'date' && <Wheel unit="日" value={d} month={month}
          min={month === min.slice(0, 7) ? minD : 1} max={month === max.slice(0, 7) ? maxD : daysInMonth(month)}
          change={n => {
            preferredDay.current = n
            setDraft(month + '-' + pad(n))
          }} />}
        {mode === 'day' && <Wheel unit="日" value={Number(draft)} min={1} max={31} change={n => setDraft(String(n))} />}
        {mode === 'time' && <>
          <Wheel unit="时" value={hour} min={0} max={23} change={n => setDraft(pad(n) + ':' + pad(minute))} />
          <Wheel unit="分" value={minute} min={0} max={59} change={n => setDraft(pad(hour) + ':' + pad(n))} />
        </>}
      </div>
      {clearable && value && <button className="date-clear" type="button" onClick={() => commit('')}>清空日期</button>}
    </div>
  </Sheet>, document.body)
}

export function DateField(props: PickerProps) {
  const [open, setOpen] = useState(false)
  const { mode, title, value, disabled } = props
  const label = mode === 'year' ? Number(value) + '年'
    : mode === 'day' ? '每月 ' + value + ' 日'
      : mode === 'time' ? value || '选择时间'
        : value.replaceAll('-', '/') || '选择日期'
  return <>
    <button className="date-field" type="button" disabled={disabled} aria-label={title + '，' + label} aria-haspopup="dialog" onClick={() => setOpen(true)}>
      {label}<Icon name={mode ? 'caret-down' : 'calendar'} size={16} />
    </button>
    <DialogPresence>{open && <DateSheet {...props} close={() => setOpen(false)} />}</DialogPresence>
  </>
}

export function MonthControl({ month, max, onChange, trigger }: {
  month: string; max?: string; onChange: (value: string) => void; trigger: (open: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  return <>
    {trigger(() => setOpen(true))}
    <DialogPresence>{open && <DateSheet mode="month" max={max} title="选择月份" value={month} onChange={onChange} close={() => setOpen(false)} />}</DialogPresence>
  </>
}
