import { ChannelClassic } from './ChannelClassic'
import { ChannelGold } from './ChannelGold'
import type { TvChannel } from './types'

export const tvChannels: readonly TvChannel[] = [
  { id: 1, code: 'CH.01', name: '经典频道', View: ChannelClassic },
  { id: 2, code: 'CH.02', name: '黄金频道', View: ChannelGold },
  { id: 3, code: 'CH.03', name: '青绿山水', View: ChannelGold },
]

export const defaultTvChannelId = 2

export function findTvChannel(id: number): TvChannel {
  return tvChannels.find(item => item.id === id) ?? tvChannels.find(item => item.id === defaultTvChannelId) ?? tvChannels[0]
}
