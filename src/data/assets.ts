import { accountBalances } from './balances'
import { daysInMonth, shiftMonth } from './format'
import type { Snapshot } from './model'

export function assetPositions(data: Snapshot, through: string) {
  const balances = accountBalances(data.accounts, data.bills, data.transfers, through)
  const assets = data.accounts.flatMap(account => {
    const balance = balances.get(account.id) ?? 0n
    return balance > 0n ? [{ account, amount: balance }] : []
  }).sort((a, b) => a.amount === b.amount ? 0 : a.amount > b.amount ? -1 : 1)
  const liabilities = data.accounts.flatMap(account => {
    const balance = balances.get(account.id) ?? 0n
    return balance < 0n ? [{ account, amount: -balance }] : []
  }).sort((a, b) => a.amount === b.amount ? 0 : a.amount > b.amount ? -1 : 1)
  const totalAssets = assets.reduce((total, row) => total + row.amount, 0n)
  const totalLiabilities = liabilities.reduce((total, row) => total + row.amount, 0n)
  return { balances, assets, liabilities, totalAssets, totalLiabilities, net: totalAssets - totalLiabilities }
}

export function assetTrend(data: Snapshot, today: string) {
  const current = today.slice(0, 7)
  const earliest = [data.bills, data.transfers].reduce(
    (start, rows) => rows.reduce((date, row) => row.date < date ? row.date : date, start), today,
  ).slice(0, 7)
  const available = current.startsWith('0001-') ? Math.min(Number(current.slice(5)), 6) : 6
  return Array.from({ length: available }, (_, index) => shiftMonth(current, index - available + 1))
    .filter(month => month >= earliest)
    .map(month => {
      const through = month === current ? today : month + '-' + daysInMonth(month)
      return { month, net: assetPositions(data, through).net }
    })
}
