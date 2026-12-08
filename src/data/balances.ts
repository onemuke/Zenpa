import type { Account, Bill, Transfer } from './model'

export function accountBalances(accounts: Account[], bills: Bill[], transfers: Transfer[], through: string) {
  const balances = new Map(accounts.map(account => [account.id, BigInt(account.initialBalanceFen)]))
  function add(accountId: string, amount: bigint) {
    const balance = balances.get(accountId)
    if (balance !== undefined) balances.set(accountId, balance + amount)
  }
  for (const bill of bills) {
    if (bill.date <= through) add(bill.accountId, BigInt(bill.amountFen) * (bill.type === 'income' ? 1n : -1n))
  }
  for (const transfer of transfers) {
    if (transfer.date > through) continue
    const amount = BigInt(transfer.amountFen)
    add(transfer.fromAccountId, -amount)
    add(transfer.toAccountId, amount)
  }
  return balances
}

export function creditPosition(account: Account, balance: bigint) {
  const capacity = account.creditLimitFen === undefined ? undefined : BigInt(account.creditLimitFen) + balance
  return { debt: balance < 0n ? -balance : 0n, available: capacity === undefined ? undefined : capacity > 0n ? capacity : 0n }
}
