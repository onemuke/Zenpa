import { useDisplayMoney } from '../native/preferences'
import { SwitchTabs } from '../ui/SwitchTabs'
import { SortableList } from '../ui/SortableList'
import { DialogPresence } from '../ui/animation'
import { useMemo, useState } from 'react'
import { inputAmount, localDate, compactMoney, parseAmount } from '../data/format'
import { maxEntryAmountFen, orderTemplates, templateIcon, templateLimit } from '../data/quick-entry'
import { billTypeLabels, itemOf } from '../data/model'
import type { BillType, BookData, Template } from '../data/model'
import { useRepository } from '../ui/RepositoryProvider'
import { Confirm, Empty, Sheet, SubHeader, useAction } from '../ui/controls'
import { Select } from '../ui/OptionPicker'
import { NameWithIcon } from '../ui/NameWithIcon'
import { Icon, IconBadge, CategoryBadge } from '../ui/icons'
import { useBillsInRange, useTemplateUsage } from '../ui/use-bills'

type TemplateDraft = { itemId?: string; name: string; type: BillType; categoryId: string; amountFen: number; note: string; count: number }

export function Templates({ data, back, notify, backLabel }: {
  data: BookData; back: () => void; notify: (value: string) => void; backLabel?: string
}) {
  const { compactMoney: displayMoney, privacy } = useDisplayMoney()
  const [editing, setEditing] = useState<Template | TemplateDraft | 'new' | null>(null)
  const today = localDate()
  const cutoff = String(Number(today.slice(0, 4)) - 1) + today.slice(4)
  const recentBills = useBillsInRange(cutoff, today)
  const suggestions = useMemo<TemplateDraft[]>(() => {
    const cats = new Map(data.categories.map(row => [row.id, row]))
    const existing = new Set(data.templates.map(row => `${row.type}:${row.categoryId}:${row.itemId ?? ""}:${row.amountFen ?? ''}:${row.note.trim()}`))
    const groups = new Map<string, TemplateDraft>()
    for (const bill of recentBills) {
      if (bill.date < cutoff || bill.date > today || bill.amountFen > maxEntryAmountFen || bill.subscriptionId) continue
      const cat = cats.get(bill.categoryId)
      if (!cat || cat.disabled || itemOf(cat, bill.itemId)?.disabled) continue
      const note = bill.note.trim()
      const key = `${bill.type}:${bill.categoryId}:${bill.itemId ?? ""}:${bill.amountFen}:${note}`
      if (existing.has(key)) continue
      const prev = groups.get(key)
      if (prev) prev.count++
      else groups.set(key, {
        name: (note || `${itemOf(cat, bill.itemId)?.name ?? cat.name} ${compactMoney(bill.amountFen)}`).slice(0, 32),
        type: bill.type, itemId: bill.itemId, categoryId: bill.categoryId, amountFen: bill.amountFen, note, count: 1,
      })
    }
    return [...groups.values()].filter(row => row.count >= 3).sort((a, b) => b.count - a.count).slice(0, 6)
  }, [recentBills, cutoff, today, data.categories, data.templates])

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
          <strong className={'row-money ' + item.type}>{displayMoney(item.amountFen)}</strong>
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

function TemplateList({ data, edit }: { data: BookData; edit: (template: Template | 'new') => void }) {
  const { compactMoney } = useDisplayMoney()
  const repository = useRepository()
  const task = useAction()
  const [replacing, setReplacing] = useState<Template>()
  const usage = useTemplateUsage(data.templates.length >= 2)
  const templates = useMemo(() => orderTemplates(data.templates, usage), [data.templates, usage])
  const pins = templates.filter(row => row.pinned)
  if (!templates.length) return <section className="card">
    <Empty art="template" size={108} title="还没有模板" action={{ label: '点小电视新增模板', run: () => edit('new') }} />
  </section>
  return <>
    {[true, false].map(pinned => {
      const items = templates.filter(row => !!row.pinned === pinned)
      if (!items.length) return null
      return <section className="template-group" key={String(pinned)}>
        <h2 className="binder-heading">{pinned ? '已置顶' : '其他模板'}</h2>
        <div className="pin-hint">
          <Icon name={pinned ? 'pin' : 'bookmark'} size={16} />
          {pinned ? `置顶模板优先显示在「记一笔」顶部，最多 ${templateLimit} 个` : '长按底部「记账」按钮即可查看全部模板'}
        </div>
        <SortableList items={items} busy={task.busy}
          move={(row, distance) => void task.run(() => repository.moveTemplate(row.id, distance))}>
          {row => {
            const category = data.categories.find(item => item.id === row.categoryId)
            return <>
              <button type="button" className="record-row" onClick={() => edit(row)}>
                <IconBadge appearance={{ icon: templateIcon(row, category) }} />
                <span className="row-copy"><strong>{row.name}</strong>
                  <small>{(category?.disabled || itemOf(category, row.itemId)?.disabled) && '已停用 · '}{[billTypeLabels[row.type], category?.name, itemOf(category, row.itemId)?.name].filter(Boolean).join(' · ')}</small>
                </span>
                <strong className={'row-money ' + row.type}>
                  <Icon name={row.fixedAmount ? 'lightning' : 'edit'} size={16} active={row.fixedAmount} />
                  <span className="sr-only">{row.fixedAmount ? '一键入账' : '确认后入账'}</span>
                  {row.amountFen !== undefined ? compactMoney(row.amountFen) : '填金额'}
                </strong>
              </button>
              <button type="button" className="template-pin" aria-label={(pinned ? '取消置顶' : '置顶') + row.name}
                aria-pressed={pinned} disabled={task.busy} onClick={() => {
                  task.clearError()
                  if (!pinned && pins.length === templateLimit) setReplacing(row)
                  else void task.run(() => repository.pinTemplate(row.id, !pinned))
                }}>
                <Icon name="pin" active={pinned} size={19} />
              </button>
            </>
          }}
        </SortableList>
      </section>
    })}
    {!replacing && task.error && <p className="form-error" role="alert">{task.error}</p>}
    <DialogPresence>{replacing && <Sheet key="replace" title={'置顶「' + replacing.name + '」'} close={() => setReplacing(undefined)} busy={task.busy} compact>
      <div className="sheet-scroll replace-pin">
        <strong>已置顶 {templateLimit} 个，选择要替换的模板</strong>
        {pins.map(row => <button key={row.id} type="button" className="record-row" disabled={task.busy}
          onClick={() => void task.run(async () => {
            await repository.pinTemplate(replacing.id, true, row.id)
            setReplacing(undefined)
          })}>
          <Icon name="pin" size={18} /><span className="row-copy">{row.name}</span><Icon name="caret-right" size={16} />
        </button>)}
        {task.error && <p className="form-error" role="alert">{task.error}</p>}
      </div>
    </Sheet>}</DialogPresence>
  </>
}

function TemplateEditor({ data, item, draft, close, notify }: {
  data: BookData; item?: Template; draft?: TemplateDraft; close: () => void; notify: (value: string) => void
}) {
  const repository = useRepository()
  const seed = item ?? draft
  const [name, setName] = useState(seed?.name ?? '')
  const [type, setType] = useState<BillType>(seed?.type ?? 'expense')
  const [itemId, setItemId] = useState(seed?.itemId)
  const [category, setCategory] = useState(seed?.categoryId ?? '')
  const [amount, setAmount] = useState(seed?.amountFen === undefined ? '' : inputAmount(seed.amountFen))
  const [fixedAmount, setFixedAmount] = useState(item?.fixedAmount ?? false)
  const [note, setNote] = useState(seed?.note ?? '')
  const [icon, setIcon] = useState(item?.icon)
  const [confirm, setConfirm] = useState(false)
  const task = useAction()
  const categories = data.categories.filter(row => row.type === type && (!row.disabled || row.id === item?.categoryId))
  const currentCategory = categories.find(row => row.id === category) ?? categories[0]
  const projects = currentCategory?.items?.filter(row => !row.disabled || row.id === item?.itemId) ?? []
  const symbol = itemOf(currentCategory, itemId)?.icon ?? currentCategory?.icon

  return <>
    <Sheet title={item ? '编辑模板' : '新建模板'} close={close} busy={task.busy}>
      <form className="sheet-form" onSubmit={event => {
        event.preventDefault()
        void task.run(async () => {
          const amountFen = amount.trim() ? parseAmount(amount) : undefined
          if (amountFen === null || amountFen === 0) throw new Error('请输入大于 0 的金额')
          if (!currentCategory) throw new Error('请选择分类')
          await repository.saveTemplate({
            name, type, categoryId: currentCategory.id, itemId, amountFen, fixedAmount, note: note.trim(),
            icon,
          }, item?.id)
          close()
          notify('模板已保存')
        })
      }}>
        <div className="sheet-scroll field-grid">
          <NameWithIcon label="模板名称" name={name} setName={setName} maxLength={32}
            icon={icon} fallback={symbol ?? 'more'} onIcon={setIcon}
            reset={{ label: '跟随分类或项目', action: () => setIcon(undefined) }} />
          <div className="full-field">
            <SwitchTabs label="收支类型" options={billTypeLabels} value={type} onChange={value => { setType(value); setItemId(undefined) }} />
          </div>
          <label className={projects.length ? 'field' : 'field full-field'}>分类<Select value={currentCategory?.id ?? ''} onChange={event => { setCategory(event.currentTarget.value); setItemId(undefined) }}>
            {categories.map(row => <option key={row.id} value={row.id}>{row.name}{row.disabled && ' · 已停用'}</option>)}
          </Select></label>
          {!!projects.length && <label className="field">项目<Select value={itemId ?? ''}
            onChange={event => setItemId(event.currentTarget.value || undefined)}>
            <option value="">不选项目</option>
            {projects.map(row => <option key={row.id} value={row.id}>{row.name}{row.disabled && ' · 已停用'}</option>)}
          </Select></label>}
          <label className="field full-field">预设金额<input inputMode="decimal" placeholder={fixedAmount ? '请输入金额' : '选填'} required={fixedAmount} value={amount}
            onChange={event => setAmount(event.currentTarget.value)} /></label>
          <div className="field full-field template-mode">入账方式
            <SwitchTabs label="入账方式" options={{
              confirm: <><Icon name="edit" size={16} />确认后入账</>,
              instant: <><Icon name="lightning" active size={16} />一键入账</>,
            }}
              value={fixedAmount ? 'instant' : 'confirm'} onChange={value => setFixedAmount(value === 'instant')} />
          </div>
          <label className="field full-field">默认备注<input maxLength={200} value={note} onChange={event => setNote(event.currentTarget.value)} /></label>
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
