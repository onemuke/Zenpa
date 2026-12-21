import { m, type MotionValue } from 'motion/react'
import { useRef, useState, type ReactNode } from 'react'
import type { Bill } from '../../data/model'
import { triggerFeedback } from '../../native/feedback'
import { useAnimationPreference } from '../animation'
import { defaultTvChannelId, findTvChannel, tvChannels } from './channels'

const channelKey = 'zenpa:tv-channel'

function savedChannelId() {
  try {
    const id = Number(localStorage.getItem(channelKey))
    if (tvChannels.some(item => item.id === id)) return id
  } catch { /* 无法读取时回退默认频道 */ }
  return defaultTvChannelId
}

export function LedgerScreen({ month, current, monthControl, totals, chart, highlight, privacy = false, scan, demo, children }: {
  month: string
  current: boolean
  monthControl: ReactNode
  totals: { expense: bigint; income: bigint; balance: bigint }
  chart: (type: Bill['type']) => void
  highlight?: { sequence: number; totals: Bill['type'][] }
  privacy?: boolean
  scan?: MotionValue<number>
  demo?: (channel: number) => void
  children?: ReactNode
}) {
  const { reduced } = useAnimationPreference()
  const [channelId, setChannelId] = useState(() => demo ? defaultTvChannelId : savedChannelId())
  const [changed, setChanged] = useState(false)
  const channel = findTvChannel(channelId)
  const ChannelView = channel.View

  function stepChannel(step: 1 | -1 = 1) {
    const index = tvChannels.findIndex(item => item.id === channel.id)
    const next = tvChannels[(index + step + tvChannels.length) % tvChannels.length]
    triggerFeedback('select')
    setChannelId(next.id)
    setChanged(!reduced)
    if (demo) demo(next.id)
    else {
      try { localStorage.setItem(channelKey, String(next.id)) } catch { /* 本次使用仍可换台 */ }
    }
  }

  const screenDrag = useRef<{ id: number; x: number; y: number } | undefined>(undefined)
  const swiped = useRef(false)

  return <div className="ledger-screen" data-channel={channel.id}
    onPointerDown={event => {
      swiped.current = false
      screenDrag.current = event.isPrimary && event.button === 0
        && !(event.target instanceof Element && event.target.closest('.ledger-broadcast:not(.ledger-news)'))
        ? { id: event.pointerId, x: event.clientX, y: event.clientY } : undefined
    }}
    onPointerMove={event => {
      const start = screenDrag.current
      if (start?.id !== event.pointerId || swiped.current) return
      const dx = Math.abs(event.clientX - start.x)
      const dy = Math.abs(event.clientY - start.y)
      if (dy > 10 && dy > dx) screenDrag.current = undefined
      else if (dx > 10 && dx > dy * 1.4) {
        swiped.current = true
        event.currentTarget.setPointerCapture(event.pointerId)
      }
    }}
    onPointerCancel={() => { screenDrag.current = undefined }}
    onPointerUp={event => {
      const start = screenDrag.current
      screenDrag.current = undefined
      if (start?.id !== event.pointerId || !swiped.current) return
      const dx = event.clientX - start.x
      if (Math.abs(dx) < 46 || Math.abs(dx) < Math.abs(event.clientY - start.y) * 1.4) return
      stepChannel(dx < 0 ? 1 : -1)
    }}
    onClickCapture={event => { if (event.detail && swiped.current) event.stopPropagation() }}>
    <div className="ledger-screen-head">
      <div className="ledger-deck-channel">
        {monthControl}
      </div>
      <span className="ledger-tuner" aria-hidden="true" />
      <button type="button" className="ledger-osd-meta" onClick={() => stepChannel(1)}
        aria-label={`切换频道，当前 ${channel.code}`}>
        <span className="ledger-osd-ch">{channel.code}</span>
        <span className="ledger-osd-bars" />
      </button>
    </div>
    <ChannelView month={month} current={current} totals={totals} chart={chart}
      highlight={highlight} privacy={privacy} reduced={reduced}>
      {children}
    </ChannelView>
    {changed && !reduced && <span key={channel.id} className="ledger-channel-static" onAnimationEnd={() => setChanged(false)} aria-hidden="true" />}
    <span className="ledger-screen-glare" aria-hidden="true" />
    <span className="ledger-screen-scanlines" aria-hidden="true" />
    <m.span style={{ opacity: scan }} className="ledger-screen-static" key={month} aria-hidden="true" />
  </div>
}
