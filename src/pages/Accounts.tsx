import { DialogPresence } from '../ui/animation'
import { useState } from 'react'
import { assetPositions } from '../data/assets'
import { creditPosition } from '../data/balances'
import { inputAmount, localDate, money, parseAmount } from '../data/format'
import type { IconColor } from '../data/icon-catalog'
import { accountIcons, accountTypeLabels, accountTypes } from '../data/model'
import type { Account, AccountType, Snapshot, Transfer } from '../data/model'
import { useRepository } from '../ui/RepositoryProvider'
import { Confirm, Select, Sheet, SubHeader, useAction } from '../ui/controls'
import { Icon, IconBadge, IconPicker } from '../ui/icons'

const accountColors: Record<AccountType, IconColor> = {
  wechat: 'jade', alipay: 'blue', bank: 'amber', cash: 'olive', credit: 'rose', wallet: 'teal', other: 'slate',
}

export function Accounts({ data, back, notify }: { data: Snapshot; back: () => void; notify: (value: string) => void }) {
  const [editing, setEditing] = useState<Account | 'new' | null>(null)
  const [transfer, setTransfer] = useState<Transfer | 'new' | null>(null)
  const { balances, net, totalAssets, totalLiabilities } = assetPositions(data, localDate())
  const netAmount = money(net)
  const history = [...data.transfers].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
  const name = (id: string) => data.accounts.find(row => row.id === id)?.name
  const accounts = [...data.accounts].sort((a, b) => Number(a.disabled) - Number(b.disabled))
  const canTransfer = accounts.filter(row => !row.disabled).length >= 2
  const tracksBalance = history.length > 0 || accounts.some(row => row.initialBalanceFen !== 0 || row.type === 'credit')

  return (
    <>
      <SubHeader title="账户管理" back={back} action={<button type="button" className="primary-button header-action"
        onClick={() => setEditing('new')}><Icon name="plus" size={18} />新增账户</button>} />
      {tracksBalance && <section className="asset-summary" aria-label="资产概览">
        <h2 className="binder-heading">净资产</h2>
        <strong className="budget-amount" data-long={netAmount.length > 11}>{netAmount.slice(0, -3)}<small>{netAmount.slice(-3)}</small></strong>
        <dl>
          <div><dt>总资产</dt><dd>{money(totalAssets)}</dd></div>
          <div><dt>总负债</dt><dd>{money(totalLiabilities)}</dd></div>
        </dl>
      </section>}
      <div className="binder-section-heading">
        <h2 className="binder-heading">{tracksBalance ? '账户余额' : '支付账户'}</h2>
        {canTransfer && <button type="button" className="binder-all" onClick={() => setTransfer('new')}>
          <Icon name="transfer" size={17} />转账
        </button>}
      </div>
      <section className="card profile-menu" aria-label="账户列表">
        {accounts.map(row => {
          const balance = balances.get(row.id) ?? 0n
          const credit = row.type === 'credit' ? creditPosition(row, balance) : undefined
          const type = accountTypeLabels[row.type]
          const detail = [type !== row.name && type, row.disabled && '已停用', data.settings.defaultAccountId === row.id && '默认']
            .filter(Boolean).join(' · ')
          return <button type="button" className="record-row" key={row.id} onClick={() => setEditing(row)}>
            <IconBadge className="record-icon account-icon" fallback="wallet"
              appearance={{ ...row, color: row.color ?? (row.icon === accountIcons[row.type] ? accountColors[row.type] : undefined) }} />
            <span className="row-copy"><strong>{row.name}</strong>
              {detail && <small>{detail}</small>}
            </span>
            {tracksBalance && <span className="row-money account-position" data-debt={balance < 0n || undefined}>
              <strong>{credit ? '欠款 ' + money(credit.debt) : money(balance)}</strong>
              {credit && <small>{credit.available === undefined ? '额度未设置' : '可用 ' + money(credit.available)}</small>}
              {credit && balance > 0n && <small>溢缴 {money(balance)}</small>}
            </span>}
            <Icon name="caret-right" size={16} className="row-chevron" />
          </button>
        })}
      </section>
      {history.length > 0 && <section className="card profile-menu" aria-labelledby="account-transfers-title">
        <h2 className="manage-label" id="account-transfers-title">转账记录</h2>
          {history.map(row => <button type="button" className="record-row" key={row.id} onClick={() => setTransfer(row)}>
            <span className="record-icon"><Icon name="transfer" size={19} /></span>
            <span className="row-copy"><strong>{name(row.fromAccountId)} → {name(row.toAccountId)}</strong>
              <small>{row.date}{row.note && ' · ' + row.note}</small></span>
            <strong className="row-money">{money(row.amountFen)}</strong>
            <Icon name="caret-right" size={16} className="row-chevron" />
          </button>)}
      </section>}
      <DialogPresence>{editing && <AccountEditor key="account" item={editing === 'new' ? undefined : editing} close={() => setEditing(null)} notify={notify} />}</DialogPresence>
      <DialogPresence>{transfer && <TransferEditor key="transfer" data={data} transfer={transfer === 'new' ? undefined : transfer} close={() => setTransfer(null)} notify={notify} />}</DialogPresence>
    </>
  )
}

function AccountEditor({ item, close, notify }: { item?: Account; close: () => void; notify: (value: string) => void }) {
  const repository = useRepository()
  const [name, setName] = useState(item?.name ?? '')
  const [type, setType] = useState<AccountType>(item?.type ?? 'other')
  const [icon, setIcon] = useState(item?.icon ?? accountIcons[type])
  const [disabled, setDisabled] = useState(item?.disabled ?? false)
  const [balance, setBalance] = useState(item ? inputAmount(item.initialBalanceFen) : '0.00')
  const [limit, setLimit] = useState(item?.creditLimitFen === undefined ? '' : inputAmount(item.creditLimitFen))
  const [confirm, setConfirm] = useState(false)
  const task = useAction()

  return (
    <>
      <Sheet title={item ? '编辑账户' : '新增账户'} close={close} busy={task.busy}>
        <form className="sheet-form" onSubmit={event => {
          event.preventDefault()
          void task.run(async () => {
            const initialBalanceFen = parseAmount(balance, 2, true)
            const creditLimitFen = type === 'credit' ? parseAmount(limit) : undefined
            if (initialBalanceFen === null || creditLimitFen === null) throw new Error('请输入有效的余额和额度')
            await repository.saveAccount({ name, type, icon, color: item?.color, disabled, initialBalanceFen, creditLimitFen }, item?.id)
            close()
            notify('账户已保存')
          })
        }}>
          <div className="sheet-scroll field-grid">
            <label className="field full-field">名称<input required maxLength={28} value={name} onChange={event => setName(event.currentTarget.value)} /></label>
            <label className="field">账户类型<Select value={type} onChange={event => {
              const next = event.currentTarget.value as AccountType
              if (icon === accountIcons[type]) setIcon(accountIcons[next])
              setType(next)
            }}>
              {accountTypes.map(value => <option key={value} value={value}>{accountTypeLabels[value]}</option>)}
            </Select></label>
            <label className="field">初始余额（元）<input inputMode="decimal" required value={balance}
              onChange={event => setBalance(event.currentTarget.value)} />
              {type === 'credit' && <small className="field-hint">有初始欠款时填负数</small>}
            </label>
            {type === 'credit' && <label className="field full-field">信用额度（元）<input required inputMode="decimal" value={limit}
              onChange={event => setLimit(event.currentTarget.value)} /></label>}
            <div className="field full-field"><span>图标</span><IconPicker value={icon} onChange={setIcon} /></div>
            {item && <label className="check-field full-field">
              <input type="checkbox" checked={disabled} onChange={event => setDisabled(event.currentTarget.checked)} />停用此账户
            </label>}
            {task.error && <p className="form-error full-field" role="alert">{task.error}</p>}
          </div>
          <footer className="sheet-footer">
            {item && <button type="button" className="icon-button danger-text" aria-label="删除账户" disabled={task.busy}
              onClick={() => setConfirm(true)}><Icon name="delete" size={20} /></button>}
            <button className="primary-button" type="submit" disabled={task.busy}>{task.busy ? '保存中…' : '保存账户'}</button>
          </footer>
        </form>
      </Sheet>
      <DialogPresence>{item && confirm && <Confirm key="account-delete" title={'删除「' + item.name + '」？'} description="此账户及其初始余额将被移除。"
        actionLabel="删除账户" close={() => setConfirm(false)} action={async () => { await repository.deleteAccount(item); close(); notify('账户已删除') }} />}</DialogPresence>
    </>
  )
}

function TransferEditor({ data, transfer, close, notify }: {
  data: Snapshot; transfer?: Transfer; close: () => void; notify: (value: string) => void
}) {
  const repository = useRepository()
  const [from, setFrom] = useState(transfer?.fromAccountId ?? data.settings.defaultAccountId)
  const [to, setTo] = useState(transfer?.toAccountId ?? '')
  const [date, setDate] = useState(transfer?.date ?? localDate())
  const [amount, setAmount] = useState(transfer ? inputAmount(transfer.amountFen) : '')
  const [note, setNote] = useState(transfer?.note ?? '')
  const [confirm, setConfirm] = useState(false)
  const task = useAction()
  function options(currentId?: string, otherId?: string) {
    return data.accounts.filter(account => account.id !== otherId && (!account.disabled || account.id === currentId))
      .map(account => <option key={account.id} value={account.id}>{account.name}{account.disabled ? '（已停用）' : ''}</option>)
  }

  return <>
    <Sheet title={transfer ? '编辑转账' : '账户转账'} close={close} compact busy={task.busy}>
      <form className="sheet-form" onSubmit={event => {
        event.preventDefault()
        void task.run(async () => {
          const amountFen = parseAmount(amount)
          if (!amountFen) throw new Error('请输入大于 0 的转账金额')
          await repository.saveTransfer({ fromAccountId: from, toAccountId: to, date, amountFen, note: note.trim() }, transfer?.id)
          close()
          notify('转账已保存')
        })
      }}>
        <div className="sheet-scroll field-grid">
          <label className="field">转出账户<Select value={from} onChange={event => setFrom(event.currentTarget.value)} required>
            {options(transfer?.fromAccountId, to)}
          </Select></label>
          <label className="field">转入账户<Select value={to} onChange={event => setTo(event.currentTarget.value)} required>
            <option value="">选择账户</option>{options(transfer?.toAccountId, from)}
          </Select></label>
          <label className="field">金额（元）<input inputMode="decimal" required value={amount} onChange={event => setAmount(event.currentTarget.value)} /></label>
          <label className="field">日期<input type="date" required min="0001-01-01" max="9999-12-31" value={date} onChange={event => setDate(event.currentTarget.value)} /></label>
          <label className="field full-field">备注<input maxLength={200} value={note} onChange={event => setNote(event.currentTarget.value)} /></label>
          {task.error && <p className="form-error full-field" role="alert">{task.error}</p>}
        </div>
        <footer className="sheet-footer">
          {transfer && <button type="button" className="icon-button danger-text" aria-label="删除转账"
            disabled={task.busy} onClick={() => setConfirm(true)}><Icon name="delete" size={20} /></button>}
          <button type="submit" className="primary-button" disabled={task.busy}>{task.busy ? '保存中…' : '保存转账'}</button>
        </footer>
      </form>
    </Sheet>
    <DialogPresence>{confirm && transfer && <Confirm key="transfer-delete" title="删除这笔转账？" description="转出和转入账户的余额将同时重新计算。"
      actionLabel="删除转账" close={() => setConfirm(false)}
      action={async () => { await repository.deleteTransfer(transfer.id); close(); notify('转账已删除') }} />}</DialogPresence>
  </>
}
