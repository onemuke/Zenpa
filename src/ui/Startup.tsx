import { useEffect, useState } from 'react'
import television from '../assets/zenpa-tv.webp'

const screen = 'M232 911 Q228 807 297 609 Q311 565 363 547 Q545 478 702 434 Q786 414 788 511 Q783 669 724 876 Q721 902 697 908 Q512 964 306 972 Q233 976 232 911Z'
const signalBars = ['#00d2ff', '#ffe000', '#ff3b9a', '#2ce074', '#2d6bff', '#ff3b30'] as const
const letters = 'M0 0H103V22L52 75H103V100H0V78L52 25H0Z ' +
  'M111 0H207V24H144V38H202V61H144V76H207V100H111Z ' +
  'M215 0H249L291 50V0H324V100H291L248 49V100H215Z ' +
  'M332 0H420L436 15V52L419 68H366V100H332Z M366 22V46H402V22Z ' +
  'M422 100L460 0H509L550 100H512L506 82H464L458 100Z M473 60H497L485 24Z'

export function Startup({ ready, completeIntro, finish }: { ready: boolean; completeIntro: () => void; finish: () => void }) {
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
    <div className="startup-curtain" onAnimationEnd={event => {
      if (event.animationName === 'startup-exit') finish()
    }}>
      <div className="startup-mask">
        <div className="startup-stage">
          <div className="startup-mark">
            <svg viewBox="0 0 1254 1254" className="startup-tv">
              <defs>
                <clipPath id="startup-screen"><path d={screen} /></clipPath>
                <image id="startup-tv-image" href={television} width="1254" height="1254" />
              </defs>
              <use href="#startup-tv-image" />
              <g className="startup-screen" clipPath="url(#startup-screen)">
                <path d={screen} fill="black" />
                <g transform="rotate(-13 510 700)">
                  <g className="startup-light">
                    <rect x="180" y="370" width="660" height="660" fill="white" />
                    <g className="startup-signal">
                      {signalBars.map((fill, index) => (
                        <rect key={fill} x={230 + index * 93.34} y="370" width="94" height="660" fill={fill} />
                      ))}
                    </g>
                  </g>
                </g>
                <use className="startup-yen" href="#startup-tv-image" />
              </g>
              <g fill="var(--yellow)">
                <path className="startup-ray" d="M880 300L920 152L997 169L930 300Z" />
                <path className="startup-ray" d="M920 307L1034 168L1092 226L956 320Z" />
                <path className="startup-ray" d="M960 328L1092 276L1104 354L976 361Z" />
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
