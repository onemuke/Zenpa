import type { ComponentType, ReactNode } from 'react'
import type { Bill } from '../../data/model'

export type TvChannelProps = {
  month: string
  current: boolean
  totals: { expense: bigint; income: bigint; balance: bigint }
  chart: (type: Bill['type']) => void
  highlight?: { sequence: number; totals: Bill['type'][] }
  privacy: boolean
  reduced: boolean
  children?: ReactNode
}

export type TvChannel = {
  id: number
  code: string
  name: string
  View: ComponentType<TvChannelProps>
}
