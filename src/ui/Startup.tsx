import { useEffect, useState } from 'react'
import { feedbackPreload } from '../native/feedback'
import television from '../assets/zenpa-tv.webp'

const screen = 'M214 794L235 568Q250 458 350 435Q526 397 654 392Q776 386 775 520L768 780Q766 901 671 903L311 910Q209 909 214 794Z'
const signalBars = ['#00d2ff', '#ffe000', '#ff3b9a', '#2ce074', '#2d6bff', '#ff3b30'] as const
const letters = 'M0 0H103V22L52 75H103V100H0V78L52 25H0Z ' +
  'M111 0H207V24H144V38H202V61H144V76H207V100H111Z ' +
  'M215 0H249L291 50V0H324V100H291L248 49V100H215Z ' +
  'M332 0H420L436 15V52L419 68H366V100H332Z M366 22V46H402V22Z ' +
  'M422 100L460 0H509L550 100H512L506 82H464L458 100Z M473 60H497L485 24Z'

export function Startup({ ready, prepareSummary, completeIntro, finish }: {
  ready: boolean; prepareSummary: () => void; completeIntro: () => void; finish: () => void
}) {
  const [canExit, setCanExit] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      // 字标结束事件缺失时，也能在原定退场时间启动首页。
      completeIntro()
      setCanExit(true)
    }, 805)
    return () => window.clearTimeout(timer)
  }, [completeIntro])
  useEffect(() => {
    if (!ready || !canExit) return
    const timer = window.setTimeout(finish, 450)
    return () => window.clearTimeout(timer)
  }, [ready, canExit, finish])
  return <div className="startup startup-playing" data-exiting={ready && canExit || undefined} aria-hidden="true">
    <div className="startup-curtain" onAnimationStart={event => {
      if (event.animationName !== 'startup-exit') return
      const preload = feedbackPreload()
      if (!preload) return
      const curtain = event.currentTarget
      // 幕布已开始合成层平移，首页尚不可操作。错过前段空闲帧就留到首页空闲时。
      const start = performance.now()
      window.requestIdleCallback?.(() => {
        if (curtain.isConnected && performance.now() - start < 60) preload()
      })
    }} onAnimationEnd={event => {
      if (event.animationName === 'startup-feed') prepareSummary()
      if (event.animationName === 'startup-exit') finish()
    }}>
      <div className="startup-mask">
        <div className="startup-stage">
          <div className="startup-mark">
            <svg viewBox="0 0 1254 1254" className="startup-tv">
              <defs>
                <clipPath id="startup-screen"><path d={screen} /></clipPath>
                <clipPath id="startup-feed"><rect x="295" y="767" width="358" height="260" /></clipPath>
                <clipPath id="startup-paper">
                  <path d="M404 765H639Q595 839 595 1008L585 1012L549 987L513 1019L476 987L441 1019L402 987L359 1015Q307 865 404 765Z" />
                </clipPath>
                <linearGradient id="startup-bezel" gradientUnits="userSpaceOnUse" x1="321" y1="923" x2="322" y2="969">
                  <stop stopColor="#333337" />
                  <stop offset=".39" stopColor="#535358" />
                  <stop offset=".46" stopColor="#ababaf" />
                  <stop offset=".53" stopColor="#85858d" />
                  <stop offset=".62" stopColor="#424245" />
                  <stop offset="1" stopColor="#222" />
                </linearGradient>
                <image id="startup-tv-image" href={television} width="1254" height="1254" />
              </defs>
              <use href="#startup-tv-image" />
              {/* 出票前补齐原图中被纸遮住的机壳、屏幕和槽口，送纸结束后显示完整原图。 */}
              <g className="startup-printer">
                <path fill="#0b0b0b" d="M326 899H642V1018H351L334 960Z" />
                <path fill="url(#startup-bezel)" d="M321 923L646 918V962L321 969Z" />
                <path fill="#fceed8" d="M317 809H655V884L317 891Z" />
                <path fill="#f3dbbe" d="M317 890L655 883V900L317 906Z" />
                <path fill="black" d="M368 761H643V810H368Z" />
                <path stroke="#a89a88" strokeWidth="14" d="M368 792H643" />
                <g clipPath="url(#startup-feed)">
                  <g className="startup-receipt">
                    <use href="#startup-tv-image" clipPath="url(#startup-paper)" />
                  </g>
                </g>
              </g>
              <g className="startup-screen" clipPath="url(#startup-screen)">
                <path d={screen} fill="black" />
                <g transform="rotate(-6 498 650)">
                  <g className="startup-light">
                    <rect x="160" y="340" width="680" height="640" fill="white" />
                    <g className="startup-signal">
                      {signalBars.map((fill, index) => (
                        <rect key={fill} x={136 + index * 118} y="340" width="119" height="640" fill={fill} />
                      ))}
                    </g>
                  </g>
                </g>
              </g>
            </svg>
            <Wordmark completeIntro={completeIntro} />
          </div>
        </div>
      </div>
      <div className="startup-cut" />
    </div>
  </div>
}

export function Wordmark({ completeIntro }: { completeIntro?: () => void }) {
  return <svg className="startup-title" viewBox="-14 -12 592 136">
    <g transform="translate(12 15)" fill="#ff1881" stroke="#ff1881" strokeWidth="18">
      <path d={letters} />
    </g>
    <path d={letters} stroke="black" strokeWidth="18" />
    <path d={letters} fill="white" fillRule="evenodd" />
    <g className="startup-testcard" onAnimationEnd={completeIntro}>
      <rect x="370" y="25" width="8" height="18" fill="#00e8ff" />
      <rect x="380" y="25" width="8" height="18" fill="#ffe000" />
      <rect x="390" y="25" width="8" height="18" fill="#ff1881" />
    </g>
  </svg>
}
