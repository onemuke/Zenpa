import type { CSSProperties, ReactNode } from 'react'
import gearSticker from '../assets/nav/gear.svg'
import ledgerSticker from '../assets/nav/ledger.svg'
import subscriptionSticker from '../assets/nav/subscriptions.svg'
import type { RecordIconId } from '../data/icon-catalog'
import { FeatureIcon, Icon, RecordIcon } from './icons'
import { Spark } from './p4'

export type EmptyArtName =
  | 'ledger'
  | 'contract'
  | 'gear'
  | 'gearHistory'
  | 'gearComputer'
  | 'gearHardware'
  | 'gearGame'
  | 'gearVehicle'
  | 'template'
  | 'stats'
  | 'budget'
  | 'search'

type ArtSpec = {
  bg: string
  spark: string
  main: (mainSize: number) => ReactNode
  sub?: (subSize: number) => ReactNode
  fanned?: boolean
}

const sticker = (id: RecordIconId) => (size: number) => <RecordIcon name={id} size={size} />

const specs: Record<EmptyArtName, ArtSpec> = {
  ledger: {
    bg: '#fff3a8',
    spark: '#ff3b7f',
    main: size => <img className="empty-nav-sticker" src={ledgerSticker} width={size} height={size} alt="" draggable={false} />,
    sub: sticker('receipt'),
  },
  contract: {
    bg: '#eee0ff',
    spark: '#ffdf57',
    fanned: true,
    main: size => (
      <span className="empty-card-fan">
        <img className="empty-card-back" src={subscriptionSticker} width={size} height={size} alt="" draggable={false} />
        <img className="empty-card-front" src={subscriptionSticker} width={size} height={size} alt="" draggable={false} />
      </span>
    ),
    sub: sticker('sparkles'),
  },
  gear: {
    bg: '#d4f6ff',
    spark: '#ffe000',
    main: size => <img className="empty-nav-sticker" src={gearSticker} width={size} height={size} alt="" draggable={false} />,
    sub: sticker('headphones'),
  },
  gearHistory: {
    bg: '#ffe9c7',
    spark: '#ff3b7f',
    main: sticker('box'),
    sub: sticker('return'),
  },
  gearComputer: {
    bg: '#d9f4ff',
    spark: '#32df85',
    main: sticker('desktop'),
    sub: sticker('gpu'),
  },
  gearHardware: {
    bg: '#d8ffe8',
    spark: '#ffe000',
    main: sticker('cpu'),
    sub: sticker('ram'),
  },
  gearGame: {
    bg: '#ffe0ec',
    spark: '#38d2ff',
    main: sticker('cartridge'),
    sub: sticker('handheld'),
  },
  gearVehicle: {
    bg: '#dff4ff',
    spark: '#ffad28',
    main: sticker('car'),
    sub: sticker('fuel'),
  },
  template: {
    bg: '#fff2a6',
    spark: '#38d2ff',
    main: sticker('zap'),
    sub: sticker('pencil'),
  },
  stats: {
    bg: '#dff6ff',
    spark: '#ff3b7f',
    main: size => <FeatureIcon name="statistics" size={size} />,
    sub: sticker('receipt'),
  },
  budget: {
    bg: '#ffe4ef',
    spark: '#ffe000',
    main: sticker('piggy'),
    sub: size => <FeatureIcon name="budgets" size={size} />,
  },
  search: {
    bg: '#fff4c2',
    spark: '#38d2ff',
    main: size => (
      <span className="empty-search-emblem" style={{ width: size, height: size }}>
        <Icon name="search" size={Math.round(size * .56)} />
      </span>
    ),
    sub: sticker('sparkles'),
  },
}

export function EmptyArt({ name, size = 104 }: { name: EmptyArtName; size?: number }) {
  const spec = specs[name]
  const mainSize = Math.round(size * (spec.fanned ? .56 : .6))
  const subSize = Math.round(size * .33)

  return (
    <span
      className="empty-collage"
      data-kind={name}
      style={{ '--art-size': `${size}px`, '--art-bg': spec.bg, '--art-spark': spec.spark } as CSSProperties}
      aria-hidden="true">
      <span className="empty-collage-plate" />
      <span className="empty-collage-main">{spec.main(mainSize)}</span>
      {spec.sub && <span className="empty-collage-sub">{spec.sub(subSize)}</span>}
      <Spark className="empty-collage-spark empty-collage-spark-a" />
      <Spark className="empty-collage-spark empty-collage-spark-b" />
    </span>
  )
}
