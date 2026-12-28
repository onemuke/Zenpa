import type { ComponentType, ReactNode } from 'react'
import type { ReminderStripProps } from '../ReminderStrip'
import type { Bill } from '../../data/model'
import type { LedgerHeadline } from '../../data/ledger-news'

export type TvChannelProps = {
  month: string
  current: boolean
  totals: { expense: bigint; income: bigint; balance: bigint }
  chart: (type: Bill['type']) => void
  highlight?: { sequence: number; totals: Bill['type'][] }
  privacy: boolean
  reduced: boolean
  monthControl: ReactNode
  currentControl: ReactNode
  switchChannel: () => void
  headlines: LedgerHeadline[]
  reminders?: ReminderStripProps
  children?: ReactNode
}

export type TvChannel = {
  id: number
  code: string
  name: string
  View: ComponentType<TvChannelProps>
}
