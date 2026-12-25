import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import television from '../../assets/zenpa-tv.webp'
import { useAnimationPreference } from '../animation'
import { useMotionVisibility } from '../use-motion-visibility'
import { EyeMark } from './ZenpaEyes'

type Face = 'coin' | 'curious' | 'wink' | 'smile' | 'star'
export type TVAction = { label: string; run: () => void }

function Eyes({ face }: { face: Face }) {
  // 放大镜下的左眼略放大，留出镜框到右眼的距离。
  const centers = face === 'curious' ? [355, 642] : [401, 607]
  return centers.map((x, i) => {
    const mark = face === 'curious' || (face === 'wink' && !i) ? 'coin' : face
    return <g key={x} transform={`translate(${x} 577) scale(${face === 'curious' && !i ? 1.2 : 1})`}>
      {mark === 'coin' ? <>
        <circle r="90" fill="#ff9700" stroke="none" />
        <circle cx="-13" cy="-13" r="73" fill="#ffda00" stroke="none" />
        <circle r="83" strokeWidth="17" fill="none" />
        <path d="M-52 -13Q-42 -44 -15 -53" stroke="white" strokeWidth="20" fill="none" />
      </> : <EyeMark mark={mark} left={!i} />}
    </g>
  })
}

function visible(element: Element) {
  if (document.hidden || element.closest('[inert]') || !element.getClientRects().length) return false
  const dialogs = document.querySelectorAll('dialog[open]')
  return !dialogs.length || dialogs[dialogs.length - 1].contains(element)
}

export function PeekingTV({ size, action, face = 'coin', peek, tilt = 0, behind, children }: {
  size: number; action?: TVAction; face?: Face; peek?: boolean; tilt?: number; behind?: ReactNode; children: ReactNode
}) {
  const { reduced } = useAnimationPreference()
  const [observe, inView] = useMotionVisibility()
  const [jumping, setJumping] = useState(false)
  const gaze = useRef<SVGGElement>(null)
  const jumpTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(jumpTimer.current), [])

  // 只在张望时播放，避免整个插画常驻合成层造成文字和轮廓发虚。
  useEffect(() => {
    if (reduced || !inView) return
    let motion: Animation | undefined
    let timer = window.setTimeout(look, 1500)
    function look() {
      const eyes = gaze.current
      if (eyes && visible(eyes)) {
        const glance = face !== 'star' && face !== 'smile'
        motion = eyes.animate({
          transform: glance ? [0, -21, -21, 21, 21, 0].map(x => `translateX(${x}px)`)
            : ['scale(1)', 'scale(1.08,.75)', 'scale(.98,1.08)', 'scale(1)'],
        }, { duration: glance ? 1200 : 420, easing: 'ease-in-out' })
      }
      timer = window.setTimeout(look, 10000)
    }
    return () => {
      window.clearTimeout(timer)
      motion?.cancel()
    }
  }, [reduced, face, inView])

  function jump(button: HTMLButtonElement, run: () => void) {
    if (reduced) return run()
    if (jumpTimer.current !== undefined) return
    setJumping(true)
    jumpTimer.current = window.setTimeout(() => {
      jumpTimer.current = undefined
      setJumping(false)
      if (visible(button)) run()
    }, 150)
  }

  const art = <svg ref={observe} viewBox="0 0 128 100" aria-hidden="true" stroke="#111" strokeLinejoin="round" strokeLinecap="round">
    {behind}
    <g className="peek-tv">
      {/* 在品牌原图坐标内绘制眼神。有前景的小票和装备箱只露出机身上半截。 */}
      <g transform={`rotate(${tilt} 64 56)`}>
        <svg x={peek ? 8 : 12} y={peek ? -5 : -2} width={peek ? 112 : 104} height={peek ? 78 : 104}
          viewBox={peek ? '0 0 1254 873' : '0 0 1254 1254'} overflow="hidden">
          <image href={television} width="1254" height="1254" />
          <rect x="320" y="492" width="408" height="194" rx="95" fill="#fcf0da" stroke="none" />
          <g className="peek-gaze" ref={gaze}><Eyes face={jumping ? 'smile' : face} /></g>
          <path d="M261 635l-17 29M293 635l-17 29M728 635l-17 29M760 635l-17 29"
            fill="none" stroke="#ff7f7f" strokeWidth="19" />
        </svg>
      </g>
      {!peek && children}
    </g>
    {peek && children}
  </svg>
  const style = { '--art-size': `${size}px` } as CSSProperties
  return action ? <button type="button" className="empty-tv" style={style} aria-label={action.label}
    data-jumping={jumping || undefined} onClick={event => jump(event.currentTarget, action.run)}>{art}</button>
    : <span className="empty-tv" style={style} aria-hidden="true">{art}</span>
}
