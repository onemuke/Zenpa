import car from '../assets/icons/car.webp'
import game from '../assets/icons/cartridge.webp'
import cpu from '../assets/icons/cpu.webp'
import computer from '../assets/icons/desktop.webp'
import piggy from '../assets/icons/piggy.webp'
import bolt from '../assets/icons/zap.webp'
import tarot from '../assets/nav/subscriptions.svg'
import { PeekingTV, type TVAction } from './tv/PeekingTV'

const gearStickers = { gearComputer: computer, gearHardware: cpu, gearGame: game, gearVehicle: car }
export type EmptyArtName = keyof typeof gearStickers | 'gear' | 'gearHistory' | 'ledger'
  | 'contract' | 'template' | 'stats' | 'budget' | 'search' | 'payment' | 'reminder'

function Sparks({ color = '#ffe000' }: { color?: string }) {
  return <>
    <path fill={color} strokeWidth="2" d="M109 9Q110 18 117 19Q110 20 109 29Q108 20 101 19Q108 18 109 9Z" />
    <path fill="#ff3487" strokeWidth="1.8" d="M10 38Q11 44 16 45Q11 46 10 52Q9 46 4 45Q9 44 10 38Z" />
    <path d="M21 27l-6-5m13 1-2-8" strokeWidth="3" />
  </>
}

function EquipmentCase({ history, sticker }: { history: boolean; sticker?: string }) {
  return <>
    <g className="peek-prop" strokeWidth="2.6">
      <path fill={history ? '#dc884e' : '#116add'} d="M10 61h108v25l-8 8H18l-8-8Z" />
      <path fill={history ? '#f9bf75' : '#20baff'} d="M10 60h108v13H10z" />
      <path fill="#ecf8ff" d="M10 60h14v13H10zM104 60h14v13h-14zM10 82h13v12h-5l-8-8zM118 82h-13v12h5l8-8z" />
      <path d="M32 65h13" stroke="white" />
      <path d="M32 85h12m40 0h12" />
      <path fill="#ffcf19" d="M52 67h24v15l-5 5H57l-5-5Z" />
      <path d="M64 74v5" strokeWidth="4.5" />
    </g>
    {sticker && <image href={sticker} x="82" y="52" width="46" height="46" transform="rotate(9 105 75)" />}
    {history && <g strokeWidth="3">
      <circle cx="105" cy="76" r="17" fill="#fff8e6" />
      <path d="M105 65v11l8 4" fill="none" />
    </g>}
  </>
}

export type EmptyArtProps = { art: EmptyArtName; size?: number; action?: TVAction }

export function EmptyArt({ art, size = 104, action }: EmptyArtProps) {
  const props = { size, action }
  switch (art) {
    case 'ledger':
      return <PeekingTV {...props} peek>
        <g className="peek-prop" strokeWidth="2.6">
          <path fill="#fff" d="M15 60Q63 55 112 59L114 93l-6-4-5 4-6-4-5 5-6-4-5 4-6-4-5 5-6-4-5 4-6-4-5 5-6-4-5 4-6-4-5 5-6-4-5 4Z" />
          <path d="M23 69h20m-20 7h12m50-8h18m-11 7h11" stroke="#c8c2b6" strokeWidth="2" />
          <path d="M60 64h8v8h8v8h-8v8h-8v-8h-8v-8h8Z"
            strokeWidth="2" strokeDasharray="4.5 3.5" strokeDashoffset="2.25" fill="#ffe000" />
        </g>
        <Sparks />
      </PeekingTV>
    case 'contract':
      return <PeekingTV {...props} face="wink" tilt={5} behind={<>
        <image href={tarot} x="-3" y="12" width="55" height="55" transform="rotate(-24 24 40)" />
        <image href={tarot} x="75" y="6" width="55" height="55" transform="rotate(20 103 34)" />
      </>}>
        <path fill="#ffdb54" strokeWidth="2" d="M14 61q1 10 9 11-8 1-9 11-1-10-9-11 8-1 9-11ZM112 50q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9Z" />
      </PeekingTV>
    case 'stats':
      return <PeekingTV {...props} face="star" tilt={-5}>
        <Sparks color="#ff3b7f" />
        <g className="peek-prop" strokeWidth="3" transform="rotate(9 96 74)">
          <path fill="#fff6d6" d="M96 42l9 18 20 3-15 14 4 19-18-9-18 9 4-19-15-14 20-3Z" />
          <path fill="#ffe000" strokeWidth="1.6" d="M96 53l6 12 13 1-10 9 3 12-12-6-12 6 3-12-10-9 13-1Z" />
          <path fill="#ff9900" stroke="none" d="M96 55v17l-10 13 10-5 10 5-3-11 10-7-12-1-5 6Z" />
        </g>
      </PeekingTV>
    case 'budget':
      return <PeekingTV {...props} tilt={3}>
        <Sparks />
        <image href={piggy} x="73" y="44" width="54" height="54" />
      </PeekingTV>
    case 'template':
      return <PeekingTV {...props} face="smile" tilt={-6}>
        <Sparks color="#4eeaff" />
        <image href={bolt} x="15" y="-3" width="40" height="40" transform="rotate(-18 35 17)" />
      </PeekingTV>
    case 'search':
      return <PeekingTV {...props} face="curious" tilt={9}>
        <g strokeWidth="3">
          <path d="M33 53 9 77" strokeWidth="12" />
          <path d="M33 53 9 77" strokeWidth="6" stroke="#23cfff" />
          <circle cx="43" cy="42.5" r="14" fill="#bcf6ff" fillOpacity=".18" />
          <path d="M33 39q2-5 7-6" stroke="white" fill="none" />
          <path d="M104 17c0-12 19-11 17 0-1 6-9 5-9 11m0 7v1" fill="none" strokeWidth="5" />
        </g>
      </PeekingTV>
    case 'payment':
      return <PeekingTV {...props}>
        <Sparks />
        <g strokeWidth="2.5" className="peek-prop">
          <path fill="#fff9e9" d="M46 61h18q-8 14-3 23h49q-1 12-14 12H51Q32 96 46 61Z" />
          <path d="M48 68h9m-11 6h9m3 16h15" stroke="#8c8179" />
          <path fill="#ffe000" d="M87 84q1-10 12-10h18q-8 5-8 10t-8 11q4-10-14-11Z" />
        </g>
      </PeekingTV>
    case 'reminder':
      return <PeekingTV {...props} face="wink">
        <Sparks />
        <g className="peek-prop" strokeWidth="3" transform="rotate(12 99 71)">
          <circle cx="99" cy="88" r="7" fill="#ff9a00" />
          <path d="M99 49v5m0 0q-14 0-14 17l-7 13h42l-7-13q0-17-14-17Z" fill="#ffe000" />
          <path d="M92 68q0-5 4-6" stroke="white" />
        </g>
      </PeekingTV>
    default:
      return <PeekingTV {...props} peek face={art === 'gearHistory' ? 'coin' : 'smile'}>
        <Sparks />
        <EquipmentCase history={art === 'gearHistory'} sticker={art === 'gear' || art === 'gearHistory' ? undefined : gearStickers[art]} />
      </PeekingTV>
  }
}
