import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { localDate, money, shiftMonth, summarize } from '../data/format'
import type { Snapshot } from '../data/model'

export type WidgetAction = 'ledger' | 'record'
export type LaunchMode = WidgetAction | 'cold' | 'resume'
type MonthSummary = { month: string; expense: string; income: string }
type WidgetData = { masked: true } | { masked: false; current: MonthSummary; next: MonthSummary }

export const monthWidget = registerPlugin<{
  launch(): Promise<{ mode: LaunchMode }>
  sync(data: WidgetData): Promise<void>
  addListener(event: 'open', listener: (event: { action: WidgetAction }) => void): Promise<PluginListenerHandle>
}>('MonthWidget')

export function syncMonthWidget(data: Snapshot) {
  if (Capacitor.getPlatform() !== 'android') return
  const summary = (month: string) => {
    const totals = summarize(data.bills.filter(bill => bill.date.startsWith(month)))
    return { month, expense: money(totals.expense), income: money(totals.income) }
  }
  // Include future entries so the launcher can roll over without starting the WebView.
  const month = localDate().slice(0, 7)
  const payload: WidgetData = data.settings.home.maskAmounts
    ? { masked: true }
    : { masked: false, current: summary(month), next: summary(shiftMonth(month, 1)) }
  void monthWidget.sync(payload).catch(error => console.warn('桌面收支同步失败', error))
}
