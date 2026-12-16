import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { compactMoney, localDate, shiftMonth, summarize } from '../data/format'
import type { Snapshot } from '../data/model'

export type WidgetAction = 'ledger' | 'record'
export type LaunchMode = WidgetAction | 'cold' | 'resume'
type MonthSummary = { month: string; expense: string; income: string }
type WidgetData = { current: MonthSummary; next: MonthSummary; hidden: boolean }

export const monthWidget = registerPlugin<{
  launch(): Promise<{ mode: LaunchMode }>
  sync(data: WidgetData): Promise<void>
  addListener(event: 'open', listener: (event: { action: WidgetAction }) => void): Promise<PluginListenerHandle>
}>('MonthWidget')

export function syncMonthWidget(data: Snapshot, hidden = false) {
  if (Capacitor.getPlatform() !== 'android') return
  const summary = (month: string) => {
    const totals = summarize(data.bills.filter(bill => bill.date.startsWith(month)))
    return { month, expense: compactMoney(totals.expense), income: compactMoney(totals.income) }
  }
  // Include future entries so the launcher can roll over without starting the WebView.
  const month = localDate().slice(0, 7)
  const payload: WidgetData = { current: summary(month), next: summary(shiftMonth(month, 1)), hidden }
  void monthWidget.sync(payload).catch(error => console.warn('桌面收支同步失败', error))
}
