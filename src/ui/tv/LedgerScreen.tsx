import { m, type MotionValue } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { monthLabel } from '../../data/format'
import type { LedgerHeadline } from '../../data/ledger-news'
import type { Bill } from '../../data/model'
import { triggerFeedback } from '../../native/feedback'
import { useAnimationPreference } from '../animation'
import { Icon } from '../icons'
import { NewsStrip, ReminderStrip, type ReminderStripProps } from '../ReminderStrip'
import { defaultTvChannelId, findTvChannel, tvChannels } from './channels'

const channelKey = 'zenpa:tv-channel'

function savedChannelId() {
  try {
    const id = Number(localStorage.getItem(channelKey))
    if (tvChannels.some(item => item.id === id)) return id
  } catch { /* 无法读取时回退默认频道 */ }
  return defaultTvChannelId
}

type Tuning = { step: 1 | -1; phase: 'enter' | 'leave' | 'tune' }
const ReceiptView = findTvChannel(4).View

export function LedgerScreen({ month, currentMonth, openMonth, returnToCurrent, totals, chart, highlight, privacy = false, scan, demo,
  headlines = [], reminders }: {
  month: string
  currentMonth: string
  openMonth: () => void
  returnToCurrent?: () => void
  totals: { expense: bigint; income: bigint; balance: bigint }
  chart: (type: Bill['type']) => void
  highlight?: { sequence: number; totals: Bill['type'][] }
  privacy?: boolean
  scan?: MotionValue<number>
  demo?: (channel: number) => void
  headlines?: LedgerHeadline[]
  reminders?: ReminderStripProps
}) {
  const { reduced } = useAnimationPreference()
  const [channelId, setChannelId] = useState(() => demo ? defaultTvChannelId : savedChannelId())
  const [tuning, setTuning] = useState<Tuning>()
  const change = reduced ? undefined : tuning
  const channel = findTvChannel(channelId)
  const ChannelView = channel.View
  const current = month === currentMonth
  const receipt = channel.id === 4
  const leaving = change?.phase === 'leave'
  useEffect(() => {
    if (reduced) setTuning(undefined)
  }, [reduced])
  const fullMonth = monthLabel(month)
  const showYear = month.slice(0, 4) !== currentMonth.slice(0, 4)
  const monthControl = (caption: boolean) => <button type="button" className={caption ? 'ledger-month zenpa-caption' : 'ledger-month'}
    data-year={caption && showYear || undefined} aria-label={demo ? '切换示例月份' : '选择月份，当前 ' + fullMonth}
    aria-haspopup={demo ? undefined : 'dialog'} onClick={openMonth}>
    {caption ? <>{showYear ? fullMonth : Number(month.slice(5)) + '月'}支出<Icon name="caret-down" size={13} /></> :
      <span className="ledger-month-pill"><span>{fullMonth}</span><Icon name="caret-down" size={11} /></span>}
  </button>
  const currentControl = !current && returnToCurrent &&
    <button type="button" className="ledger-current-month" aria-label="回本月" onClick={returnToCurrent}>
      <span>今</span>
    </button>

  function stepChannel(step: 1 | -1 = 1) {
    const index = tvChannels.findIndex(item => item.id === channelId)
    const next = tvChannels[(index + step + tvChannels.length) % tvChannels.length]
    triggerFeedback('select')
    setChannelId(next.id)
    setTuning(reduced ? undefined : {
      step, phase: next.id === 4 ? 'enter' : channelId === 4 ? 'leave' : 'tune',
    })
    if (demo) demo(next.id)
    else {
      try { localStorage.setItem(channelKey, String(next.id)) } catch { /* 本次使用仍可换台 */ }
    }
  }

  const screenDrag = useRef<{ id: number; x: number; y: number } | undefined>(undefined)
  const swiped = useRef(false)

  function endDrag(screen: HTMLDivElement) {
    screenDrag.current = undefined
    if (swiped.current) screen.parentElement?.style.removeProperty('--zenpa-look')
  }

  const viewProps = {
    month, current, totals, chart, currentControl, switchChannel: () => stepChannel(),
    headlines, reminders, highlight, privacy, reduced,
  }
  return <div className="ledger-screen" data-channel={channel.id} data-switch={change?.phase} data-step={change?.step}
    onPointerDown={event => {
      if (!event.isPrimary) return
      swiped.current = false
      screenDrag.current = event.button === 0
        && !(event.target instanceof Element && event.target.closest('.ledger-broadcast:not(.ledger-news)'))
        ? { id: event.pointerId, x: event.clientX, y: event.clientY } : undefined
    }}
    onPointerMove={event => {
      const start = screenDrag.current
      if (start?.id !== event.pointerId) return
      const dx = event.clientX - start.x
      if (!swiped.current) {
        const dy = Math.abs(event.clientY - start.y)
        if (dy > 10 && dy > Math.abs(dx)) screenDrag.current = undefined
        if (Math.abs(dx) <= 10 || Math.abs(dx) <= dy * 1.4) return
        swiped.current = true
        event.currentTarget.setPointerCapture(event.pointerId)
      }
      // 天线和屏幕共用机身上的偏移量，拖动时无需逐帧渲染账单。
      if (receipt && !privacy && !reduced) {
        const look = Math.max(-1, Math.min(1, dx / 60))
        event.currentTarget.parentElement?.style.setProperty('--zenpa-look', String(look))
      }
    }}
    onPointerCancel={event => {
      if (screenDrag.current?.id === event.pointerId) endDrag(event.currentTarget)
    }}
    onLostPointerCapture={event => {
      if (event.target === event.currentTarget && screenDrag.current?.id === event.pointerId) endDrag(event.currentTarget)
    }}
    onPointerUp={event => {
      const start = screenDrag.current
      if (start?.id !== event.pointerId) return
      endDrag(event.currentTarget)
      if (!swiped.current) return
      const dx = event.clientX - start.x
      if (Math.abs(dx) < 46 || Math.abs(dx) < Math.abs(event.clientY - start.y) * 1.4) return
      stepChannel(dx < 0 ? 1 : -1)
    }}
    onClickCapture={event => { if (event.detail && swiped.current) event.stopPropagation() }}>
    {!receipt && <>
      <div className="ledger-screen-head">
        <div className="ledger-deck-channel">
          {monthControl(false)}
          {currentControl}
        </div>
        <span className="ledger-tuner" aria-hidden="true" />
        <button type="button" className="ledger-osd-meta" onClick={() => stepChannel(1)}
          aria-label={`切换频道，当前 ${channel.code}`}>
          <span className="ledger-osd-ch">{channel.code}</span>
          <span className="ledger-osd-bars" />
        </button>
      </div>
      <ChannelView {...viewProps} monthControl={null}>
        {reminders && (reminders.rows.length || reminders.daily)
          ? <ReminderStrip key={reminders.today} {...reminders} />
          : headlines.length > 0 && <NewsStrip key={month} headlines={headlines.map(item => item.text)} />}
      </ChannelView>
    </>}
    {/* 收纸期间在下层挂载目标频道，雪花淡出无需等待 React 再提交一帧。 */}
    {(receipt || leaving) && <div className="zenpa-unit">
      <ReceiptView {...viewProps} monthControl={monthControl(true)} />
    </div>}
    {change && <span key={channelId + change.phase} className="ledger-channel-static" aria-hidden="true"
      onAnimationEnd={event => {
        if (event.animationName === 'ledger-switch' || event.animationName === 'ledger-switch-out') setTuning(undefined)
      }}><i /></span>}
    <span className="ledger-screen-glare" aria-hidden="true" />
    <span className="ledger-screen-scanlines" aria-hidden="true" />
    <m.span style={{ opacity: scan }} className="ledger-screen-static" key={month + channel.id} aria-hidden="true" />
  </div>
}
