import { DialogPresence } from '../ui/animation'
import { useState } from 'react'
import { inputAmount, money, parseAmount } from '../data/format'
import { orderTemplates } from '../data/quick-entry'
import { billTypeLabels } from '../data/model'
import type { BillType, Snapshot, Template } from '../data/model'
import { useRepository } from '../ui/RepositoryProvider'
import { Confirm, Empty, Select, Sheet, SubHeader, TypeSwitch, useAction } from '../ui/controls'
import { Icon, IconBadge, CategoryBadge, IconPicker, RecordIcon } from '../ui/icons'

export function Templates({ data, back, notify }: {
  data: Snapshot; back: () => void; notify: (value: string) => void
}) {
  const [editing, setEditing] = useState<Template | 'new' | null>(null)
  return <>
    <SubHeader title="记账模板" back={back} action={<button type="button" className="primary-button header-action"
      onClick={() => setEditing('new')}><Icon name="plus" size={17} />新增模板</button>} />
    <section className="card profile-menu">
      <TemplateList data={data} edit={setEditing} />
    </section>
    <DialogPresence>{editing && <TemplateEditor key="template" data={data} item={editing === 'new' ? undefined : editing}
      close={() => setEditing(null)} notify={notify} />}</DialogPresence>
  </>
}

function TemplateList({ data, edit }: { data: Snapshot; edit: (template: Template) => void }) {
  const repository = useRepository()
  const task = useAction()
  const templates = orderTemplates(data.templates, data.bills)
  return <>
    {!templates.length && <Empty icon={<Icon name="bookmark" />} title="还没有模板" />}
    {templates.map((row, index) => {
      const category = data.categories.find(item => item.id === row.categoryId)
      return <div className="category-row quick-manager-row" key={row.id}>
        <button type="button" className="record-row" onClick={() => edit(row)}>
          {row.icon ? <IconBadge appearance={row} /> : <CategoryBadge category={category} type={row.type} />}
          <span className="row-copy"><strong>{row.name}</strong>
            <small>{[billTypeLabels[row.type], category?.name, row.amountFen && money(row.amountFen)].filter(Boolean).join(' · ')}</small>
          </span>
        </button>
        <button type="button" className="icon-button" aria-label={(row.pinned ? '取消置顶' : '置顶') + row.name}
          aria-pressed={!!row.pinned} disabled={task.busy} onClick={() => void task.run(() => repository.pinTemplate(row.id, !row.pinned))}>
          {row.pinned ? <Icon name="pin-off" size={17} /> : <Icon name="pin" size={17} />}
        </button>
        <button type="button" className="icon-button" aria-label={'上移' + row.name}
          disabled={task.busy || !index || !!templates[index - 1]?.pinned !== !!row.pinned}
          onClick={() => void task.run(() => repository.moveTemplate(row.id, -1))}><Icon name="arrow-up" size={17} /></button>
        <button type="button" className="icon-button" aria-label={'下移' + row.name}
          disabled={task.busy || index === templates.length - 1 || !!templates[index + 1]?.pinned !== !!row.pinned}
          onClick={() => void task.run(() => repository.moveTemplate(row.id, 1))}><Icon name="arrow-down" size={17} /></button>
      </div>
    })}
    {task.error && <p className="form-error" role="alert">{task.error}</p>}
  </>
}

function TemplateEditor({ data, item, close, notify }: {
  data: Snapshot; item?: Template; close: () => void; notify: (value: string) => void
}) {
  const repository = useRepository()
  const [name, setName] = useState(item?.name ?? '')
  const [type, setType] = useState<BillType>(item?.type ?? 'expense')
  const [category, setCategory] = useState(item?.categoryId ?? '')
  const [account, setAccount] = useState(item?.accountId ?? data.settings.defaultAccountId)
  const [amount, setAmount] = useState(item?.amountFen === undefined ? '' : inputAmount(item.amountFen))
  const [fixedAmount, setFixedAmount] = useState(item?.fixedAmount ?? false)
  const [note, setNote] = useState(item?.note ?? '')
  const [icon, setIcon] = useState(item?.icon)
  const [confirm, setConfirm] = useState(false)
  const task = useAction()
  const categories = data.categories.filter(row => row.type === type)
  const currentCategory = categories.find(row => row.id === category) ?? categories[0]
  const accounts = data.accounts.filter(row => !row.disabled || row.id === item?.accountId)
  const accountId = accounts.some(row => row.id === account) ? account : ''

  return <>
    <Sheet title={item ? '编辑模板' : '新建模板'} close={close} busy={task.busy}>
      <form className="sheet-form" onSubmit={event => {
        event.preventDefault()
        void task.run(async () => {
          const amountFen = amount.trim() ? parseAmount(amount) : undefined
          if (amountFen === null || amountFen === 0) throw new Error('请输入大于 0 的金额')
          if (!currentCategory) throw new Error('请选择分类')
          await repository.saveTemplate({
            name, type, categoryId: currentCategory.id, accountId, amountFen, fixedAmount, note: note.trim(),
            icon: icon ?? currentCategory.icon,
          }, item?.id)
          close()
          notify('模板已保存')
        })
      }}>
        <div className="sheet-scroll field-grid">
          <label className="field full-field">模板名称<input required maxLength={32} value={name}
            onChange={event => setName(event.currentTarget.value)} /></label>
          <div className="full-field">
            <TypeSwitch value={type} onChange={value => { if (value !== 'all') setType(value) }} />
          </div>
          <label className="field">分类<Select value={currentCategory?.id ?? ''} onChange={event => setCategory(event.currentTarget.value)}>
            {categories.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
          </Select></label>
          <label className="field">默认账户<Select value={accountId} required onChange={event => setAccount(event.currentTarget.value)}>
            {!accountId && <option value="">请选择账户</option>}
            {accounts.map(row => <option key={row.id} value={row.id}>{row.name}{row.disabled ? '（已停用）' : ''}</option>)}
          </Select></label>
          <label className="field">预设金额<input inputMode="decimal" placeholder="选填" required={fixedAmount} value={amount}
            onChange={event => setAmount(event.currentTarget.value)} /></label>
          <label className="check-field template-fixed"><input type="checkbox" checked={fixedAmount}
            onChange={event => setFixedAmount(event.currentTarget.checked)} />固定金额</label>
          <label className="field full-field">默认备注<input maxLength={200} value={note} onChange={event => setNote(event.currentTarget.value)} /></label>
          <details className="full-field template-icons">
            <summary><RecordIcon name={icon ?? currentCategory?.icon ?? 'more'} size={18} /> 图标</summary>
            <IconPicker value={icon ?? currentCategory?.icon ?? ''} onChange={setIcon} />
          </details>
          {task.error && <p className="form-error full-field" role="alert">{task.error}</p>}
        </div>
        <footer className="sheet-footer">
          {item && <button type="button" className="icon-button danger-text" aria-label="删除模板" disabled={task.busy}
            onClick={() => setConfirm(true)}><Icon name="delete" size={20} /></button>}
          <button className="primary-button" type="submit" disabled={task.busy}>{task.busy ? '保存中…' : '保存模板'}</button>
        </footer>
      </form>
    </Sheet>
    <DialogPresence>{confirm && item && <Confirm key="template-delete" title={'删除「' + item.name + '」？'}
      description="已保存的账单会保留。" actionLabel="删除模板" close={() => setConfirm(false)} action={async () => {
        await repository.deleteTemplate(item.id)
        close()
        notify('模板已删除')
      }} />}</DialogPresence>
  </>
}
