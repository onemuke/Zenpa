import { useDisplayMoney } from '../native/preferences'
import { SwitchTabs } from '../ui/p4'
import { SortableList } from '../ui/SortableList'
import { DialogPresence } from '../ui/animation'
import { useMemo, useState } from 'react'
import { inputAmount, localDate, money, parseAmount } from '../data/format'
import { orderTemplates } from '../data/quick-entry'
import { billTypeLabels, itemOf } from '../data/model'
import type { BillType, Snapshot, Template } from '../data/model'
import { useRepository } from '../ui/RepositoryProvider'
import { Confirm, Empty, Select, Sheet, SubHeader, useAction } from '../ui/controls'
import { Icon, IconBadge, CategoryBadge, IconPicker, RecordIcon } from '../ui/icons'

type TemplateDraft = { itemId?: string; name: string; type: BillType; categoryId: string; amountFen: number; note: string; count: number }

export function Templates({ data, back, notify, backLabel }: {
  data: Snapshot; back: () => void; notify: (value: string) => void; backLabel?: string
}) {
  const { money: displayMoney, privacy } = useDisplayMoney()
  const [editing, setEditing] = useState<Template | TemplateDraft | 'new' | null>(null)
  const suggestions = useMemo<TemplateDraft[]>(() => {
    const today = localDate()
    const cutoff = String(Number(today.slice(0, 4)) - 1) + today.slice(4)
    const cats = new Map(data.categories.map(row => [row.id, row]))
    const existing = new Set(data.templates.map(row => `${row.type}:${row.categoryId}:${row.itemId ?? ""}:${row.amountFen ?? ''}:${row.note.trim()}`))
    const groups = new Map<string, TemplateDraft>()
    for (const bill of data.bills) {
      if (bill.date < cutoff || bill.subscriptionId) continue
      const cat = cats.get(bill.categoryId)
      if (!cat) continue
      const note = bill.note.trim()
      const key = `${bill.type}:${bill.categoryId}:${bill.itemId ?? ""}:${bill.amountFen}:${note}`
      if (existing.has(key)) continue
      const prev = groups.get(key)
      if (prev) prev.count++
      else groups.set(key, {
        name: (note || `${itemOf(cat, bill.itemId)?.name ?? cat.name} ${money(bill.amountFen).replace(/\.00$/, '')}`).slice(0, 32),
        type: bill.type, itemId: bill.itemId, categoryId: bill.categoryId, amountFen: bill.amountFen, note, count: 1,
      })
    }
    return [...groups.values()].filter(row => row.count >= 3).sort((a, b) => b.count - a.count).slice(0, 6)
  }, [data.bills, data.categories, data.templates])

  return <>
    <SubHeader title="记账模板" back={back} backLabel={backLabel} action={<button type="button" className="primary-button header-action"
      onClick={() => setEditing('new')}><Icon name="plus" size={17} />新增模板</button>} />
    <TemplateList data={data} edit={setEditing} />
    {suggestions.length > 0 && <section className="card profile-menu template-suggestions">
      <h2 className="manage-label">近一年高频推荐</h2>
      {suggestions.map(item => {
        const category = data.categories.find(row => row.id === item.categoryId)
        return <button type="button" className="record-row" key={`${item.type}-${item.categoryId}-${item.itemId}-${item.amountFen}-${item.note}`}
          onClick={() => setEditing(item)}>
          <CategoryBadge category={category} type={item.type} />
          <span className="row-copy"><strong>{privacy && !item.note ? itemOf(category, item.itemId)?.name ?? category?.name : item.name}</strong>
            <small>{[category?.name, itemOf(category, item.itemId)?.name].filter(Boolean).join(' · ')} · 出现 {item.count} 次</small>
          </span>
          <strong className={'row-money ' + item.type}>{displayMoney(item.amountFen).replace(/\.00$/, '')}</strong>
          <Icon name="plus" size={16} className="row-chevron" />
        </button>
      })}
    </section>}
    <DialogPresence>{editing && <TemplateEditor key="template" data={data}
      item={editing !== 'new' && 'id' in editing ? editing : undefined}
      draft={editing !== 'new' && !('id' in editing) ? editing : undefined}
      close={() => setEditing(null)} notify={notify} />}</DialogPresence>
  </>
}

function TemplateList({ data, edit }: { data: Snapshot; edit: (template: Template) => void }) {
  const { money } = useDisplayMoney()
  const repository = useRepository()
  const task = useAction()
  const templates = orderTemplates(data.templates, data.bills)
  if (!templates.length) return <section className="card"><Empty icon={<Icon name="bookmark" />} title="还没有模板" /></section>
  return <>
    {[true, false].map(pinned => {
      const items = templates.filter(row => !!row.pinned === pinned)
      if (!items.length) return null
      return <section className="template-group" key={String(pinned)}>
        <h2 className="binder-heading">{pinned ? '已置顶' : '常用模板'}</h2>
        <SortableList items={items} busy={task.busy}
          move={(row, distance) => void task.run(() => repository.moveTemplate(row.id, distance))}>
          {row => {
            const category = data.categories.find(item => item.id === row.categoryId)
            return <>
              <button type="button" className="record-row" onClick={() => edit(row)}>
                {row.icon ? <IconBadge appearance={row} /> : <CategoryBadge category={category} type={row.type} />}
                <span className="row-copy"><strong>{row.name}</strong>
                  <small>{[billTypeLabels[row.type], category?.name, itemOf(category, row.itemId)?.name].filter(Boolean).join(' · ')}</small>
                </span>
                {row.amountFen !== undefined && <strong className={'row-money ' + row.type}>{money(row.amountFen)}</strong>}
              </button>
              <button type="button" className="template-pin" aria-label={(pinned ? '取消置顶' : '置顶') + row.name}
                aria-pressed={pinned} disabled={task.busy} onClick={() => void task.run(() => repository.pinTemplate(row.id, !pinned))}>
                <Icon name="pin" active={pinned} size={19} />
              </button>
            </>
          }}
        </SortableList>
      </section>
    })}
    {task.error && <p className="form-error" role="alert">{task.error}</p>}
  </>
}

function TemplateEditor({ data, item, draft, close, notify }: {
  data: Snapshot; item?: Template; draft?: TemplateDraft; close: () => void; notify: (value: string) => void
}) {
  const repository = useRepository()
  const seed = item ?? draft
  const [name, setName] = useState(seed?.name ?? '')
  const [type, setType] = useState<BillType>(seed?.type ?? 'expense')
  const [itemId, setItemId] = useState(seed?.itemId)
  const [category, setCategory] = useState(seed?.categoryId ?? '')
  const [amount, setAmount] = useState(seed?.amountFen === undefined ? '' : inputAmount(seed.amountFen).replace(/\.00$/, ''))
  const [fixedAmount, setFixedAmount] = useState(item?.fixedAmount ?? !!draft)
  const [note, setNote] = useState(seed?.note ?? '')
  const [icon, setIcon] = useState(item?.icon)
  const [confirm, setConfirm] = useState(false)
  const task = useAction()
  const categories = data.categories.filter(row => row.type === type)
  const currentCategory = categories.find(row => row.id === category) ?? categories[0]
  const symbol = icon ?? itemOf(currentCategory, itemId)?.icon ?? currentCategory?.icon
  const accountId = item?.accountId ?? data.settings.defaultAccountId

  return <>
    <Sheet title={item ? '编辑模板' : '新建模板'} close={close} busy={task.busy}>
      <form className="sheet-form" onSubmit={event => {
        event.preventDefault()
        void task.run(async () => {
          const amountFen = amount.trim() ? parseAmount(amount) : undefined
          if (amountFen === null || amountFen === 0) throw new Error('请输入大于 0 的金额')
          if (!currentCategory) throw new Error('请选择分类')
          await repository.saveTemplate({
            name, type, categoryId: currentCategory.id, itemId, accountId, amountFen, fixedAmount, note: note.trim(),
            icon: symbol,
          }, item?.id)
          close()
          notify('模板已保存')
        })
      }}>
        <div className="sheet-scroll field-grid">
          <label className="field full-field">模板名称<input required maxLength={32} value={name}
            onChange={event => setName(event.currentTarget.value)} /></label>
          <div className="full-field">
            <SwitchTabs label="收支类型" options={billTypeLabels} value={type} onChange={value => { setType(value); setItemId(undefined) }} />
          </div>
          <label className="field full-field">分类<Select value={currentCategory?.id ?? ''} onChange={event => { setCategory(event.currentTarget.value); setItemId(undefined) }}>
            {categories.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
          </Select></label>
          {!!currentCategory?.items?.length && <label className="field full-field">项目<Select value={itemId ?? ''}
            onChange={event => setItemId(event.currentTarget.value || undefined)}>
            <option value="">不选项目</option>
            {currentCategory.items.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
          </Select></label>}
          <label className="field">预设金额<input inputMode="decimal" placeholder="选填" required={fixedAmount} value={amount}
            onChange={event => setAmount(event.currentTarget.value)} /></label>
          <label className="check-field template-fixed"><input type="checkbox" checked={fixedAmount}
            onChange={event => setFixedAmount(event.currentTarget.checked)} />固定金额（点按即入账）</label>
          <label className="field full-field">默认备注<input maxLength={200} value={note} onChange={event => setNote(event.currentTarget.value)} /></label>
          <details className="full-field template-icons">
            <summary><RecordIcon name={symbol ?? 'more'} size={24} />图标<Icon name="caret-down" size={16} /></summary>
            <IconPicker value={symbol ?? ''} onChange={setIcon} />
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
