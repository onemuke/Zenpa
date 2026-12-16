import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { daysInMonth, localDate, shiftDate, shiftMonth } from '../data/format'
import { DialogPresence } from './animation'
import { Sheet } from './controls'
import { Icon } from './icons'

const rowHeight = 46
const pad = (n: number) => String(n).padStart(2, '0')
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max))

function Wheel({ unit, value, min, max, years, month, change }: {
  unit: string; value: number; min: number; max: number; years?: string[]; month?: string; change: (n: number) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const ready = useRef(false)
  const index = years ? years.findIndex(year => Number(year) === value) : value - min
  const count = years?.length ?? max - min + 1
  const numberAt = (i: number) => years ? Number(years[i]) : i + min
  const firstDay = month ? new Date(month + '-01T00:00:00Z').getUTCDay() : 0
  const weekday = (day: number) => (firstDay + day - 1) % 7

  useLayoutEffect(() => {
    const element = ref.current!
    function align() {
      ready.current = true
      if (Math.round(element.scrollTop / rowHeight) !== index) element.scrollTop = index * rowHeight
    }
    // 父弹窗在子组件挂载后才显示。
    if (element.clientHeight) align()
    else {
      const frame = requestAnimationFrame(align)
      return () => cancelAnimationFrame(frame)
    }
  }, [index, min])

  // 保留完整滚动距离，只渲染当前年份附近的选项。
  const start = Math.max(0, index - 40)
  const end = Math.min(count, index + 41)
  return <div className="date-wheel" ref={ref} role="spinbutton" tabIndex={0}
    aria-label={unit} aria-valuenow={value} aria-valuemin={numberAt(0)} aria-valuemax={numberAt(count - 1)}
    aria-valuetext={value + unit + (month ? ' 周' + '日一二三四五六'[weekday(value)] : '')}
    onScroll={event => {
      if (!ready.current) return
      const next = clamp(Math.round(event.currentTarget.scrollTop / rowHeight), 0, count - 1)
      if (next !== index) change(numberAt(next))
    }}
    onKeyDown={event => {
      const steps: Record<string, number> = { ArrowUp: -1, ArrowDown: 1, PageUp: -10, PageDown: 10, Home: -count, End: count }
      if (!(event.key in steps)) return
      event.preventDefault()
      change(numberAt(clamp(index + steps[event.key], 0, count - 1)))
    }}>
    <div aria-hidden="true" style={{ paddingTop: start * rowHeight, paddingBottom: (count - end) * rowHeight }}>
      {Array.from({ length: end - start }, (_, offset) => {
        const i = start + offset
        const n = numberAt(i)
        const week = weekday(n)
        return <div key={n} className="wheel-row" data-selected={i === index || undefined} onClick={() => change(n)}>
          <b>{n}</b><span>{unit}</span>
          {month && <small data-weekend={week === 0 || week === 6 || undefined}>周{'日一二三四五六'[week]}</small>}
        </div>
      })}
    </div>
  </div>
}

type PickerProps = {
  title: string; value: string; onChange: (value: string) => void
  mode?: 'date' | 'month' | 'year' | 'day'; min?: string; max?: string; years?: string[]
  future?: boolean; clearable?: boolean
}

export function DateSheet({ title, value, onChange, close, mode = 'date', min = '0001-01-01', max = '9999-12-31',
  future, clearable, years }: PickerProps & { close: () => void }) {
  const today = localDate()
  const [draft, setDraft] = useState(() => {
    if (mode !== 'date') return value
    const date = value || today
    return date < min ? min : date > max ? max : date
  })
  const [y, m, d] = draft.split('-').map(Number)
  // 连续滑过短月份时保留原来选的日号。
  const preferredDay = useRef(d)
  const month = draft.slice(0, 7)
  const [minY, minM, minD] = min.split('-').map(Number)
  const [maxY, maxM, maxD] = max.split('-').map(Number)
  function setMonth(year: number, monthNumber: number) {
    const key = String(year).padStart(4, '0') + '-' + pad(monthNumber)
    if (mode === 'month') return setDraft(key)
    const date = key + '-' + pad(Math.min(preferredDay.current, daysInMonth(key)))
    setDraft(date < min ? min : date > max ? max : date)
  }
  function commit(next: string) {
    if (next !== value) onChange(next)
    close()
  }
  const shortcuts = mode === 'month'
    ? ['上月', '本月', '下月'].map((label, i) => ({ label, key: shiftMonth(today.slice(0, 7), i - 1) }))
    : mode === 'date' ? (future ? ['今天', '明天', '后天'] : ['今天', '昨天', '前天'])
      .map((label, i) => ({ label, key: shiftDate(today, future ? i : -i) })) : []
  return createPortal(<Sheet title={title} compact close={close} confirm={() => commit(draft)}>
    <div className="sheet-scroll date-picker">
      {!!shortcuts.length && <div className="date-shortcuts">
        {shortcuts.map(({ label, key }) => <button type="button" key={key} aria-pressed={key === draft}
          disabled={mode === 'date' && (key < min || key > max)} onClick={() => commit(key)}>{label}</button>)}
      </div>}
      <div className="date-wheels" data-mode={mode} data-single={years?.length === 1 || (mode === 'date' && min === max) || undefined}
        style={{ '--row': rowHeight + 'px' } as React.CSSProperties}>
        {mode !== 'day' && <Wheel unit="年" min={minY} max={maxY} years={years} value={y}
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
      </div>
      {clearable && value && <button className="date-clear" type="button" onClick={() => commit('')}>清空日期</button>}
    </div>
  </Sheet>, document.body)
}

export function DateField(props: PickerProps) {
  const [open, setOpen] = useState(false)
  const { mode, title, value } = props
  const label = mode === 'year' ? Number(value) + '年' : mode === 'day' ? '每月 ' + value + ' 日' : value.replaceAll('-', '/') || '选择日期'
  return <>
    <button className="date-field" type="button" aria-label={title + '，' + label} aria-haspopup="dialog" onClick={() => setOpen(true)}>
      {label}<Icon name={mode ? 'caret-down' : 'calendar'} size={16} />
    </button>
    <DialogPresence>{open && <DateSheet {...props} close={() => setOpen(false)} />}</DialogPresence>
  </>
}

export function MonthControl({ month, onChange, trigger }: {
  month: string; onChange: (value: string) => void; trigger: (open: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  return <>
    {trigger(() => setOpen(true))}
    <DialogPresence>{open && <DateSheet mode="month" title="选择月份" value={month} onChange={onChange} close={() => setOpen(false)} />}</DialogPresence>
  </>
}
