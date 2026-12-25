import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { compactMoney, shortDate } from '../data/format'
import { type DueReminder, type dailyReminder } from '../data/reminders'
import { usePrivacyMode } from '../native/preferences'
import { useAnimationPreference } from './animation'
import { useMotionVisibility } from './use-motion-visibility'
import { Icon } from './icons'

type Message = { id: string; title: string; date: string; action: string; open: () => void; schedule?: DueReminder }

function readDisplay(key: string, today: string) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (saved?.today === today && Array.isArray(saved.seen)) return saved as { seen: string[]; collapsed: boolean }
  } catch { /* Display preferences are optional. */ }
  return { seen: [] as string[], collapsed: false }
}

function BroadcastButton({ count, cycle, open, label, children }: {
  count: number; cycle: (step: number) => void; open: () => void; label: string; children: ReactNode
}) {
  const drag = useRef<{ id: number; x: number; y: number }>(null)
  const swiped = useRef(false)
  return <button type="button" className="broadcast-record" aria-label={label}
    onPointerDown={event => {
      if (!event.isPrimary || event.button !== 0) return
      swiped.current = false
      drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY }
      event.currentTarget.setPointerCapture(event.pointerId)
    }}
    onPointerUp={event => {
      const start = drag.current
      if (start?.id !== event.pointerId) return
      drag.current = null
      const dx = event.clientX - start.x
      const dy = event.clientY - start.y
      swiped.current = Math.hypot(dx, dy) > 28
      if (count > 1 && Math.abs(dx) > 28 && Math.abs(dx) > 1.4 * Math.abs(dy)) cycle(dx < 0 ? 1 : -1)
    }}
    onPointerCancel={() => { drag.current = null }}
    onClick={event => { if (!event.detail || !swiped.current) open() }}>
    <span className="broadcast-tag" aria-hidden="true">NEWS</span>
    {children}
  </button>
}

function newsText(text: string) {
  // 续费快讯突出实际笔数，保留前面的统计天数为正文。
  const score = [...text.matchAll(/¥[\d,]+(?:\.\d+)?|\d+(?= [天笔])/g)].at(-1)
  if (!score) return text
  const value = score[0]
  return <>{text.slice(0, score.index)}<b className="news-score" data-money={value.startsWith('¥') || undefined}>
    {value}
  </b>{text.slice(score.index + value.length)}</>
}

export function NewsStrip({ headlines }: { headlines: string[] }) {
  const { reduced } = useAnimationPreference()
  const track = useRef<HTMLElement>(null)
  const count = headlines.length
  const rolling = count > 1 && !reduced
  const [observe, visible] = useMotionVisibility()
  const signature = headlines.join('\0')
  useLayoutEffect(() => {
    const element = track.current
    if (!element || !rolling) return
    let lastWidth = 0
    // 首次尺寸也由浏览器布局后回报，避免首页挂载期间同步测量整页。
    const observer = new ResizeObserver(([entry]) => {
      const width = Math.round(entry.borderBoxSize[0].inlineSize) / 2
      if (width <= 0) {
        lastWidth = 0
        delete element.dataset.ready
        element.style.removeProperty('--news-duration')
        return
      }
      if (Math.abs(width - lastWidth) < 1) return
      lastWidth = width
      // 按实际宽度配速，长短快讯都以每秒 22 像素匀速滚动。
      element.style.setProperty('--news-duration', width / 22 + 's')
      element.dataset.ready = ''
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [signature, rolling])
  if (!count) return null
  return <section className="ledger-broadcast ledger-news" aria-label="账本快讯">
    <span className="broadcast-tag" aria-hidden="true">NEWS</span>
    <span className="news-window" ref={rolling ? observe : undefined} data-rolling={rolling || undefined}>
      {rolling ? <strong className="news-track" ref={track} style={{ animationPlayState: visible ? undefined : 'paused' }}>
        <span className="news-group">
          {headlines.map((headline, i) => <span className="news-item" key={i}>{newsText(headline)}</span>)}
        </span>
        <span className="news-group" aria-hidden="true">
          {headlines.map((headline, i) => <span className="news-item" key={i}>{newsText(headline)}</span>)}
        </span>
      </strong> : newsText(headlines[0])}
    </span>
  </section>
}

export function ReminderStrip({ today, rows, daily, record, skip, newBill }: {
  today: string; rows: DueReminder[]; daily: ReturnType<typeof dailyReminder>
  skip: (row: DueReminder) => void; record: (row: DueReminder) => void; newBill: (date: string) => void
}) {
  const privacy = usePrivacyMode()
  const key = 'zenpa-reminder-display'
  const [display, setDisplay] = useState(() => readDisplay(key, today))
  const [selected, select] = useState('')
  const messages: Message[] = rows.map(row => ({
    id: row.id + row.dueDate, title: row.title, date: row.dueDate,
    action: row.dueDate < today ? '补记' : '记一笔', open: () => record(row), schedule: row,
  }))
  if (daily?.dueToday) messages.push({ id: 'daily', title: '今天还没有记账', date: today, action: '记今天', open: () => newBill(today) })
  const missed = daily?.missedDate
  if (missed) messages.push({ id: 'missed', title: '昨天还没有记账', date: missed, action: '补记昨天', open: () => newBill(missed) })

  const unseen = messages.filter(message => !display.seen.includes(message.id))
  const index = Math.max(0, messages.findIndex(message => message.id === selected))
  const message = messages[index]
  const count = messages.length
  function cycle(step: number) {
    select(messages[(index + step + count) % count].id)
  }
  function save(collapsed: boolean) {
    const next = { collapsed, seen: [...display.seen, ...unseen.map(item => item.id)] }
    setDisplay(next)
    try { localStorage.setItem(key, JSON.stringify({ today, ...next })) } catch { /* Keep the in-memory state. */ }
  }
  useLayoutEffect(() => {
    if (!unseen.length) return
    select(unseen[0].id)
    save(false)
  })

  if (!message) return null
  const amount = message.schedule?.amountFen
  const details = [
    message.schedule && message.date < today ? shortDate(message.date) : '',
    amount === undefined ? '' : (message.schedule?.type === 'income' ? '+' : '−') + (privacy ? '••••' : compactMoney(amount)),
  ].filter(Boolean).join(' · ')
  return <section className="ledger-broadcast" aria-label="记账提醒" data-folded={display.collapsed || undefined}>
    {!display.collapsed && <>
      <BroadcastButton count={count} cycle={cycle} open={message.open}
        label={[message.title, details, message.action].filter(Boolean).join('，')}>
        <span className="broadcast-copy" aria-live="polite" aria-atomic="true">
          <strong>{message.title}</strong>
          {details && <small>{details}</small>}
        </span>
      </BroadcastButton>
      {message.schedule && <button type="button" className="broadcast-skip" aria-label={'跳过本次' + message.title}
        onClick={() => message.schedule && skip(message.schedule)}>跳过</button>}
      {count > 1 && <button type="button" className="broadcast-next" aria-label={`下一条提醒，当前第${index + 1}条，共${count}条`}
        onClick={() => cycle(1)}>{index + 1}/{count}</button>}
    </>}
    <button type="button" className="broadcast-toggle" aria-expanded={!display.collapsed}
      aria-label={display.collapsed ? `展开提醒，共${count}条` : '收起提醒'} onClick={() => save(!display.collapsed)}>
      {display.collapsed
        ? <><span className="broadcast-tag" aria-hidden="true">NEWS</span>{count} 条提醒<Icon name="caret-down" size={12} /></>
        : <Icon name="close" size={16} />}
    </button>
  </section>
}
