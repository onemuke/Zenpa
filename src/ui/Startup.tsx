import television from '../assets/zenpa-tv.webp?inline'

const screen = 'M232 911 Q228 807 297 609 Q311 565 363 547 Q545 478 702 434 Q786 414 788 511 Q783 669 724 876 Q721 902 697 908 Q512 964 306 972 Q233 976 232 911Z'
const letters = 'M0 0H103V22L52 75H103V100H0V78L52 25H0Z ' +
  'M111 0H207V24H144V38H202V61H144V76H207V100H111Z ' +
  'M215 0H249L291 50V0H324V100H291L248 49V100H215Z ' +
  'M332 0H420L436 15V52L419 68H366V100H332Z M366 22V46H402V22Z ' +
  'M422 100L460 0H509L550 100H512L506 82H464L458 100Z M473 60H497L485 24Z'

export function Startup({ finish }: { finish: () => void }) {
  return <div className="startup startup-playing" aria-hidden="true" onAnimationEnd={event => {
    if (event.animationName === 'startup-exit') finish()
  }}>
    <div className="startup-mark">
      <svg viewBox="0 0 1254 1254" className="startup-tv">
        <defs><clipPath id="startup-screen"><path d={screen} /></clipPath></defs>
        <image href={television} width="1254" height="1254" />
        <g className="startup-screen" clipPath="url(#startup-screen)">
          <path d={screen} fill="black" />
          <g transform="rotate(-13 510 700)">
            <g className="startup-light">
              <rect x="180" y="370" width="660" height="660" fill="white" />
              <foreignObject x="230" y="370" width="560" height="660" className="startup-signal">
                <div style={{ background: 'var(--p4-bars)', height: '100%' }} />
              </foreignObject>
            </g>
          </g>
          <image className="startup-yen" href={television} width="1254" height="1254" />
        </g>
        <g fill="var(--yellow)">
          <path className="startup-ray" d="M880 300L920 152L997 169L930 300Z" />
          <path className="startup-ray" d="M920 307L1034 168L1092 226L956 320Z" />
          <path className="startup-ray" d="M960 328L1092 276L1104 354L976 361Z" />
        </g>
      </svg>
      <svg className="startup-title" viewBox="-14 -12 592 136">
        <g transform="translate(12 15)" fill="#ff1881" stroke="#ff1881" strokeWidth="18">
          <path d={letters} />
        </g>
        <path d={letters} stroke="black" strokeWidth="18" />
        <path d={letters} fill="white" fillRule="evenodd" />
        <g className="startup-testcard">
          <rect x="370" y="25" width="8" height="18" fill="#00e8ff" />
          <rect x="380" y="25" width="8" height="18" fill="#ffe000" />
          <rect x="390" y="25" width="8" height="18" fill="#ff1881" />
        </g>
      </svg>
    </div>
  </div>
}
