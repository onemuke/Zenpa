import { useEffect, useRef, useState } from 'react'
import television from '../../assets/zenpa-tv.webp'
import { useAnimationPreference } from '../animation'

export function PeekingTV({ onAdd }: { onAdd: () => void }) {
  const { reduced } = useAnimationPreference()
  const [jumping, setJumping] = useState(false)
  const gaze = useRef<SVGGElement>(null)
  const jumpTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(jumpTimer.current), [])

  // 只在张望时播放，避免整个插画常驻合成层造成文字和轮廓发虚。
  useEffect(() => {
    if (reduced) return
    let motion: Animation | undefined
    let timer = window.setTimeout(look, 1500)
    function look() {
      const eyes = gaze.current
      if (!document.hidden && eyes?.getClientRects().length && !document.querySelector('dialog[open]')) {
        motion = eyes.animate({
          transform: [0, -21, -21, 21, 21, 0].map(x => `translateX(${x}px)`),
        }, { duration: 1200, easing: 'ease-in-out' })
      }
      timer = window.setTimeout(look, 10000)
    }
    return () => {
      window.clearTimeout(timer)
      motion?.cancel()
    }
  }, [reduced])

  function jump(button: HTMLButtonElement) {
    if (reduced) return onAdd()
    if (jumpTimer.current !== undefined) return
    setJumping(true)
    jumpTimer.current = window.setTimeout(() => {
      jumpTimer.current = undefined
      setJumping(false)
      if (button.offsetWidth && !document.querySelector('dialog[open]')) onAdd()
    }, 150)
  }

  return <button type="button" className="empty-collage ledger-peek" aria-label="点小电视记一笔"
    data-jumping={jumping || undefined} onClick={event => jump(event.currentTarget)}>
    <svg viewBox="0 0 128 100" aria-hidden="true" stroke="#111" strokeLinejoin="round" strokeLinecap="round">
      <g className="peek-tv">
        {/* 复用品牌机身，在原图坐标内单独控制眼神。下半截由前景小票遮住。 */}
        <svg x="8" y="-5" width="112" height="78" viewBox="0 0 1254 873" overflow="hidden">
          <image href={television} width="1254" height="1254" />
          <rect x="320" y="492" width="408" height="194" rx="95" fill="#fcf0da" stroke="none" />
          <g className="peek-gaze" ref={gaze}>
            {[401, 607].map(x => <g key={x} transform={`translate(${x} 577)`}>
              <circle r="90" fill="#ff9700" stroke="none" />
              <circle cx="-13" cy="-13" r="73" fill="#ffda00" stroke="none" />
              <circle r="83" strokeWidth="17" fill="none" />
              <path d="M-52 -13Q-42 -44 -15 -53" stroke="white" strokeWidth="20" fill="none" />
            </g>)}
          </g>
          <path className="peek-smile" d="M333 614Q401 453 467 607M541 610Q603 450 675 606"
            fill="none" strokeWidth="39" />
          <path d="M261 635l-17 29M293 635l-17 29M728 635l-17 29M760 635l-17 29"
            fill="none" stroke="#ff7f7f" strokeWidth="19" />
        </svg>
      </g>
      <g className="peek-slip" strokeWidth="2.6">
        <path fill="#fff" d="M15 60Q63 55 112 59L114 93l-6-4-5 4-6-4-5 5-6-4-5 4-6-4-5 5-6-4-5 4-6-4-5 5-6-4-5 4-6-4-5 5-6-4-5 4Z" />
        <path d="M23 69h20m-20 7h12m50-8h18m-11 7h11" stroke="#c8c2b6" strokeWidth="2" />
        <path d="M60 64h8v8h8v8h-8v8h-8v-8h-8v-8h8Z"
          strokeWidth="2" strokeDasharray="4.5 3.5" strokeDashoffset="2.25" fill="#ffe000" />
      </g>
      <path fill="#ffe000" strokeWidth="2" d="M109 9Q110 18 117 19Q110 20 109 29Q108 20 101 19Q108 18 109 9Z" />
      <path fill="#ff3487" strokeWidth="1.8" d="M10 38Q11 44 16 45Q11 46 10 52Q9 46 4 45Q9 44 10 38Z" />
      <path d="M21 27l-6-5m13 1-2-8" strokeWidth="3" />
    </svg>
  </button>
}
