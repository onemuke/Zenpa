import { useEffect, useRef, useState } from 'react'
import type { Bill } from '../../data/model'
import { triggerFeedback } from '../../native/feedback'

const idleMoves = ['blink', 'peek', 'read', 'twitch'] as const
type Move = typeof idleMoves[number] | 'left' | 'right'
type Mark = 'wink' | 'smile' | 'star'

// 宣传分镜 Mascot 的眼形，坐标原点移到每只金币中心。
export function EyeMark({ mark, left }: { mark: Mark; left: boolean }) {
  return <g stroke="#080709" strokeLinecap="round" strokeLinejoin="round" fill="none">
    {mark === 'wink' && <path d="M65 -66 -60 3 57 44" strokeWidth="40" transform={left ? 'scale(-1 1)' : undefined} />}
    {mark === 'smile' && <path d={left ? 'M-70 35Q-1 -126 64 28' : 'M-67 32Q-9 -123 68 28'} strokeWidth="39" />}
    {mark === 'star' && <g transform="rotate(-9)">
      <polygon points="0,-93 28,-39 88,-29 46,15 55,75 0,48 -55,75 -46,15 -88,-29 -28,-39"
        fill="#ffac00" strokeWidth="25" />
      <polygon points="0,-82 24,-33 78,-25 39,13 48,66 0,41 -48,66 -39,13 -78,-25 -24,-33"
        transform="translate(-3 -7)" fill="#ffe500" stroke="none" />
      <path d="M0 -25Q2 -2 20 0Q2 2 0 25Q-2 2 -20 0Q-2 -2 0 -25Z"
        transform="translate(-39 -25)" fill="white" stroke="white" strokeWidth="2" />
    </g>}
  </g>
}

export function ZenpaEyes({ privacy, reduced, entry }: {
  privacy: boolean; reduced: boolean; entry?: Bill['type']
}) {
  const eyes = useRef<HTMLDivElement>(null)
  const [move, setMove] = useState<Move>()
  const disabled = privacy || reduced
  const pose = privacy ? 'sleep' : reduced ? undefined :
    entry === 'income' ? 'star' : entry === 'expense' ? 'smile' : move

  useEffect(() => {
    if (disabled || entry) {
      setMove(undefined)
      return
    }
    if (move) {
      const timer = window.setTimeout(() => setMove(undefined), 900)
      return () => window.clearTimeout(timer)
    }
    let timer: number
    function schedule() {
      timer = window.setTimeout(() => {
        const face = eyes.current
        const box = face?.getBoundingClientRect()
        if (document.hidden || !box || box.bottom <= 0 || box.top >= window.innerHeight ||
          document.querySelector('dialog[open]') || face?.closest('[inert], .ledger-screen:active')) {
          schedule()
          return
        }
        setMove(idleMoves[Math.floor(Math.random() * idleMoves.length)])
      }, 10000 + Math.random() * 10000)
    }
    schedule()
    return () => window.clearTimeout(timer)
  }, [disabled, entry, move])

  return <div ref={eyes} className="zenpa-eyes" data-pose={pose}
    onPointerDown={() => setMove(undefined)}
    onAnimationEnd={event => {
      if (!disabled && !entry && event.animationName === 'zenpa-wake' && event.currentTarget.closest('[data-switch="enter"]')) {
        setMove('right')
      }
    }}>
    {(['left', 'right'] as const).map(side => {
      const left = side === 'left'
      const mark = pose === side ? 'wink' : pose === 'star' || pose === 'smile' ? pose : undefined
      return <button key={side} type="button" disabled={disabled} aria-hidden={disabled}
        aria-label={left ? '左眼眨一下' : '右眼眨一下'} onClick={() => {
          triggerFeedback('select')
          setMove(side)
        }}>
        <span className="zenpa-eye" data-mark={mark}>
          <i />
          {mark && <svg className="zenpa-mark" viewBox="-106 -106 212 212" aria-hidden="true">
            <EyeMark mark={mark} left={left} />
          </svg>}
        </span>
        <svg className="zenpa-cheek" viewBox="0 0 68 44" aria-hidden="true">
          <path d="M26 8 8 36M58 8 40 36" fill="none" stroke="#ff7f7f" strokeWidth="14" strokeLinecap="round" />
        </svg>
      </button>
    })}
  </div>
}
