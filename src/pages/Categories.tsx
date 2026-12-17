import { useState } from 'react'
import { categoryIconFallback, resolveIcon } from '../data/icon-catalog'
import { billTypeLabels, type BillType, type Category, type CategoryItem, type Snapshot } from '../data/model'
import { DialogPresence } from '../ui/animation'
import { Confirm, Sheet, SubHeader, useAction } from '../ui/controls'
import { CategoryBadge, Icon, RecordIcon } from '../ui/icons'
import { NameWithIcon } from '../ui/NameWithIcon'
import { SwitchTabs } from '../ui/p4'
import { useRepository } from '../ui/RepositoryProvider'
import { SortableList } from '../ui/SortableList'

export function Categories({ data, back, notify, initialType = 'expense', created }: {
  initialType?: BillType; created?: (id: string) => void; data: Snapshot; back: () => void; notify: (value: string) => void
}) {
  const repository = useRepository()
  const [type, setType] = useState<BillType>(initialType)
  const [editing, setEditing] = useState<Category | 'new' | null>(null)
  const task = useAction()
  const rows = data.categories.filter(row => row.type === type)
  return (
    <>
      <SubHeader title="分类管理" back={back} backLabel={created ? '记一笔' : '我的'} action={<button type="button" aria-label="新增分类"
        className="icon-button" onClick={() => setEditing('new')}><Icon name="plus" size={21} /></button>} />
      <SwitchTabs label="收支类型" options={billTypeLabels} value={type} onChange={setType} />
      <div className="category-list">
        <SortableList key={type} items={rows} busy={task.busy}
          move={(row, distance) => void task.run(() => repository.moveCategory(row, distance))}>
          {row => <button type="button" className="record-row" onClick={() => setEditing(row)}>
            <CategoryBadge category={row} />
            <span className="row-copy"><strong>{row.name}</strong></span>
            {!!row.items?.length && <small>{row.items.length} 项</small>}
          </button>}
        </SortableList>
      </div>
      {task.error && <p className="form-error" role="alert">{task.error}</p>}
      <DialogPresence>{editing && <CategoryEditor key="category" data={data} created={created} item={editing === 'new' ? undefined : editing} type={type} close={() => setEditing(null)} notify={notify} />}</DialogPresence>
    </>
  )
}

function CategoryEditor({ item, type, close, notify, data, created }: {
  data: Snapshot; created?: (id: string) => void; item?: Category; type: BillType; close: () => void; notify: (value: string) => void
}) {
  const repository = useRepository()
  const [name, setName] = useState(item?.name ?? '')
  const [icon, setIcon] = useState<string>(() => resolveIcon(item, categoryIconFallback(type)).id)
  const [items, setItems] = useState(item?.items ?? [])
  const [draft, setDraft] = useState<CategoryItem>()
  const [confirm, setConfirm] = useState(false)
  const task = useAction()
  return (
    <>
      <Sheet title={item ? '编辑分类' : '新增分类'} close={close} compact busy={task.busy}>
        <form className="sheet-form" onSubmit={event => {
          event.preventDefault()
          void task.run(async () => {
            const id = await repository.saveCategory({ name, icon, type, items: type === 'expense' ? items : undefined }, item?.id)
            close()
            if (!item && created) created(id)
            else notify('分类已保存')
          })
        }}>
          <div className="sheet-scroll field-grid">
            <NameWithIcon label="分类名称" name={name} setName={setName} maxLength={24} icon={icon} onIcon={setIcon} />
            {type === 'expense' && <section className="full-field category-items">
              <div className="section-heading"><strong>常用项目</strong>
                <button type="button" className="add-item" onClick={() => setDraft({ id: '', name: '' })}>
                  <Icon name="plus" size={16} />添加项目
                </button>
              </div>
              <SortableList items={items} busy={task.busy} move={(row, distance) => {
                const next = [...items]
                const index = next.indexOf(row)
                next.splice(index, 1)
                next.splice(index + distance, 0, row)
                setItems(next)
              }}>
                {row => <button type="button" className="record-row" onClick={() => setDraft(row)}>
                  {row.icon && <RecordIcon name={row.icon} size={24} />}<span>{row.name}</span>
                </button>}
              </SortableList>
            </section>}
            {task.error && <p className="form-error full-field" role="alert">{task.error}</p>}
          </div>
          <footer className="sheet-footer">
            {item && <button type="button" className="icon-button danger-text" aria-label="删除分类" disabled={task.busy}
              onClick={() => setConfirm(true)}><Icon name="delete" size={20} /></button>}
            <button className="primary-button" type="submit" disabled={task.busy || !name.trim()}>{task.busy ? '保存中…' : '保存分类'}</button>
          </footer>
        </form>
      </Sheet>
      <DialogPresence>{draft && <ItemEditor key="item" draft={draft} items={items} categoryId={item?.id} data={data} close={() => setDraft(undefined)}
        update={rows => { setItems(rows); setDraft(undefined) }} />}</DialogPresence>
      <DialogPresence>{item && confirm && <Confirm key="category-delete" title={`删除「${item.name}」？`} description="该分类将从分类列表移除。"
        actionLabel="删除分类" close={() => setConfirm(false)} action={async () => { await repository.deleteCategory(item); close(); notify('分类已删除') }} />}</DialogPresence>
    </>
  )
}

function ItemEditor({ draft, items, close, update, data, categoryId }: {
  data: Snapshot; categoryId?: string
  draft: CategoryItem; items: CategoryItem[]; close: () => void; update: (items: CategoryItem[]) => void
}) {
  const [name, setName] = useState(draft.name)
  const [icon, setIcon] = useState(draft.icon)
  const [confirm, setConfirm] = useState(false)
  const [blocked, setBlocked] = useState('')
  function remove() {
    const uses = (rows: { categoryId: string; itemId?: string }[]) =>
      rows.filter(row => row.categoryId === categoryId && row.itemId === draft.id).length
    const counts = [uses(data.bills), uses(data.templates), uses(data.subscriptions)]
    const labels = ['笔账单', '个模板', '个契约']
    const usage = counts.flatMap((count, i) => count ? [count + ' ' + labels[i]] : [])
    if (usage.length) setBlocked('「' + draft.name + '」已用于 ' + usage.join('、') + '，请先更换项目')
    else setConfirm(true)
  }
  const duplicate = items.some(row => row.id !== draft.id && row.name === name.trim())
  return <>
    <Sheet title={draft.id ? '编辑项目' : '添加项目'} close={close} compact>
      <form className="sheet-form" onSubmit={event => {
        event.preventDefault()
        if (!name.trim() || duplicate) return
        const row = { ...draft, name: name.trim(), icon }
        update(draft.id ? items.map(item => item.id === draft.id ? row : item)
          : [...items, { ...row, id: crypto.getRandomValues(new Uint32Array(4)).join('-') }])
      }}>
        <div className="sheet-scroll field-grid">
          <NameWithIcon label="项目名称" name={name} setName={setName} maxLength={16} icon={icon} onIcon={setIcon}
            reset={{ label: '仅文字', action: () => setIcon(undefined) }} />
          {duplicate && <p className="form-error full-field">项目名称已存在</p>}
          {blocked && <p className="form-error full-field" role="alert">{blocked}</p>}
        </div>
        <footer className="sheet-footer">
          {draft.id && <button type="button" className="icon-button danger-text" aria-label="删除项目" onClick={remove}><Icon name="delete" size={20} /></button>}
          <button type="submit" className="primary-button" disabled={!name.trim() || duplicate}>完成</button>
        </footer>
      </form>
    </Sheet>
    <DialogPresence>{confirm && <Confirm key="remove" title={'删除「' + draft.name + '」？'} description="保存分类后生效。"
      actionLabel="删除项目" close={() => setConfirm(false)} action={async () => update(items.filter(row => row.id !== draft.id))} />}</DialogPresence>
  </>
}
