import { AnimatePresence, m } from 'motion/react'
import { useLayoutEffect, useRef, useState } from 'react'
import television from '../assets/zenpa-tv.webp'
import { compactMoney, shortDate } from '../data/format'
import type { MonthlyReminder } from '../data/model'
import { monthlyReminderDate, type dailyReminder } from '../data/reminders'
import { usePrivacyMode } from '../native/preferences'
import { useAnimationPreference } from './animation'
import { Icon } from './icons'

type Message = { id: string; title: string; date: string; action: string; open: () => void; schedule?: MonthlyReminder }

function readDisplay(key: string, today: string) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (saved?.today === today && Array.isArray(saved.seen)) return saved as { seen: string[]; collapsed: boolean }
  } catch { /* Display preferences are optional. */ }
  return { seen: [] as string[], collapsed: false }
}

export function ReminderStrip({ book, today, rows, daily, record, newBill }: {
  book: string; today: string; rows: MonthlyReminder[]; daily: ReturnType<typeof dailyReminder>
  record: (row: MonthlyReminder) => void; newBill: (date: string) => void
}) {
  const privacy = usePrivacyMode()
  const { reduced } = useAnimationPreference()
  const key = 'zenpa-reminder-display-' + book
  const [display, setDisplay] = useState(() => readDisplay(key, today))
  const [selected, select] = useState('')
  const [intro, setIntro] = useState(false)
  const [direction, setDirection] = useState(0)
  const start = useRef(0)
  const swiped = useRef(false)
  const messages: Message[] = rows.map(row => ({
    id: row.id, title: row.title, date: monthlyReminderDate(today.slice(0, 7), row.dayOfMonth),
    action: '记一笔', open: () => record(row), schedule: row,
  }))
  if (daily?.dueToday) messages.push({ id: 'daily', title: '今天还没有记账', date: today, action: '记今天', open: () => newBill(today) })
  const missed = daily?.missedDate
  if (missed) messages.push({ id: 'missed', title: '昨天还没有记账', date: missed, action: '补记昨天', open: () => newBill(missed) })

  const unseen = messages.filter(message => !display.seen.includes(message.id))
  const index = Math.max(0, messages.findIndex(message => message.id === selected))
  const message = messages[index]
  const count = messages.length
  function cycle(step: number) {
    setDirection(step)
    select(messages[(index + step + count) % count].id)
  }
  function save(collapsed: boolean) {
    const next = { collapsed, seen: [...display.seen, ...unseen.map(item => item.id)] }
    setDisplay(next)
    try { localStorage.setItem(key, JSON.stringify({ today, ...next })) } catch { /* Keep the in-memory state. */ }
  }
  useLayoutEffect(() => {
    if (!unseen.length) return
    setDirection(0)
    select(unseen[0].id)
    setIntro(!reduced)
    save(false)
  })

  const amount = message?.schedule?.amountFen
  const delay = count || reduced ? 0 : .2
  return <AnimatePresence mode="wait" custom={delay}>
    {message && (display.collapsed ?
      <m.div key="bell" className="prompt-folded" exit={{ opacity: 0 }} transition={{ duration: reduced ? 0 : .08 }}>
        <button type="button" aria-label={'展开提醒，共' + count + '条'} onClick={() => save(false)}>
          <Icon name="bell" active size={19} />{count}
        </button>
      </m.div> :
      <m.section key="open" className="tv-prompt" aria-label="记账提醒" data-intro={intro || undefined}
        onAnimationEnd={event => { if (event.animationName === 'prompt-pop') setIntro(false) }}
        exit="fold" variants={{ fold: (wait: number) => ({
          height: 0, opacity: 0, marginTop: 0, marginBottom: 0, pointerEvents: 'none',
          transition: { duration: reduced ? 0 : .1, delay: reduced ? 0 : wait + .14 },
        }) }}>
        <m.div className="prompt-host" variants={{ fold: (wait: number) => ({
          y: wait ? [0, -6, 0] : 0, scale: wait ? [1, 1.08, 0] : 0,
          transition: { duration: reduced ? 0 : .2, delay: wait },
        }) }}>
          <img src={television} alt="" />
          {count > 1 && <button type="button" aria-label={`下一条提醒，当前第${index + 1}条，共${count}条`}
            onClick={() => cycle(1)}><span>{index + 1}/{count} ›</span></button>}
        </m.div>
        <m.div className="prompt-bubble" variants={{ fold: (wait: number) => ({
          scaleX: 0, transition: { duration: reduced ? 0 : .15, delay: wait },
        }) }}>
          <button type="button" className="prompt-record" data-kind={message.schedule?.type ?? 'daily'}
            onPointerDown={event => {
              swiped.current = false
              start.current = event.clientX
              event.currentTarget.setPointerCapture(event.pointerId)
            }}
            onPointerUp={event => {
              const dx = event.clientX - start.current
              swiped.current = Math.abs(dx) > 28
              if (swiped.current && count > 1) cycle(dx < 0 ? 1 : -1)
            }}
            onClick={event => { if (!event.detail || !swiped.current) message.open() }}>
            <span className="prompt-copy" aria-live="polite">
              <span key={message.id} data-slide={direction || undefined}>
                <strong>{message.title}</strong>
                <small>{message.date === today && '今天 · '}{shortDate(message.date)}
                  {amount !== undefined && (privacy ? ' · ••••' : ' · ' + compactMoney(amount))}</small>
              </span>
            </span>
            <span className="prompt-action">{message.action}</span>
          </button>
          <button type="button" className="prompt-close" aria-label="收起提醒" onClick={() => { setIntro(false); save(true) }}>
            <Icon name="close" size={17} />
          </button>
        </m.div>
      </m.section>)}
  </AnimatePresence>
}
