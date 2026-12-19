import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { compactMoney, localDate, shiftMonth } from '../data/format'
import type { DayStat } from '../data/model'

export type WidgetAction = 'ledger' | 'record'
export type LaunchMode = WidgetAction | 'cold' | 'resume'
type MonthSummary = { month: string; expense: string; income: string }
type WidgetData = { current: MonthSummary; next: MonthSummary; hidden: boolean }

export const monthWidget = registerPlugin<{
  launch(): Promise<{ mode: LaunchMode }>
  sync(data: WidgetData): Promise<void>
  addListener(event: 'open', listener: (event: { action: WidgetAction }) => void): Promise<PluginListenerHandle>
}>('MonthWidget')

let lastWidget = ''
export function syncMonthWidget(dayStats: readonly DayStat[], hidden = false) {
  if (Capacitor.getPlatform() !== 'android') return
  const summary = (month: string) => {
    let income = 0n
    let expense = 0n
    for (let i = dayStats.length - 1; i >= 0; i--) {
      const day = dayStats[i]
      if (day.date < month) break
      if (!day.date.startsWith(month)) continue
      income += BigInt(day.incomeFen)
      expense += BigInt(day.expenseFen)
    }
    return { month, expense: compactMoney(expense), income: compactMoney(income) }
  }
  // Include future entries so the launcher can roll over without starting the WebView.
  const month = localDate().slice(0, 7)
  const payload: WidgetData = { current: summary(month), next: summary(shiftMonth(month, 1)), hidden }
  const signature = JSON.stringify(payload)
  if (signature === lastWidget) return
  lastWidget = signature
  void monthWidget.sync(payload).catch(error => {
    if (lastWidget === signature) lastWidget = ''
    console.warn('桌面收支同步失败', error)
  })
}
