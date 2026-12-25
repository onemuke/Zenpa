import { useState } from 'react'
import { resolveIcon, type IconColor } from '../data/icon-catalog'
import { specialGearKinds } from '../data/gear'
import type { GearCategory, GearItem } from '../data/model'
import { DialogPresence } from '../ui/animation'
import { Confirm, Sheet, useAction } from '../ui/controls'
import { Select } from '../ui/OptionPicker'
import { NameWithIcon } from '../ui/NameWithIcon'
import { IconColorPicker, Icon, IconBadge } from '../ui/icons'
import { useRepository } from '../ui/RepositoryProvider'
import { SortableList } from '../ui/SortableList'

export function GearCategories({ categories, gear, close }: { categories: GearCategory[]; gear: GearItem[]; close: () => void }) {
  const repository = useRepository()
  const counts = new Map<string, number>()
  for (const row of gear) counts.set(row.kind, (counts.get(row.kind) ?? 0) + 1)
  const [item, setItem] = useState<GearCategory>()
  const task = useAction()
  return <>
    <Sheet title="装备分类" close={close} busy={task.busy}>
      <div className="sheet-scroll gear-fields">
        <SortableList items={categories} busy={task.busy} move={(row, distance) => {
          const next = [...categories]
          const index = next.indexOf(row)
          next.splice(index, 1)
          next.splice(index + distance, 0, row)
          void task.run(() => repository.saveGearCategories(next))
        }}>
          {row => <button type="button" className="record-row" onClick={() => setItem(row)}>
            <IconBadge appearance={row} /><span className="row-copy"><strong>{row.name}</strong></span>
            <small>{counts.get(row.id) ?? 0} 件</small>
          </button>}
        </SortableList>
        {task.error && <p className="form-error" role="alert">{task.error}</p>}
      </div>
      <footer className="sheet-footer"><button type="button" className="primary-button"
        onClick={() => setItem({ id: '', name: '', icon: 'sparkles' })}><Icon name="plus" />新增分类</button></footer>
    </Sheet>
    <DialogPresence>{item && <EditCategory key="edit" item={item} count={counts.get(item.id) ?? 0} categories={categories} close={() => setItem(undefined)} />}</DialogPresence>
  </>
}

function EditCategory({ item, count, categories, close }: { item: GearCategory; count: number; categories: GearCategory[]; close: () => void }) {
  const repository = useRepository()
  const [name, setName] = useState(item.name)
  const [icon, setIcon] = useState<string>(resolveIcon(item).id)
  const [color, setColor] = useState<IconColor | undefined>(item.color)
  const [transferTo, setTransferTo] = useState('')
  const [confirm, setConfirm] = useState(false)
  const task = useAction()
  return <>
    <Sheet title={item.id ? '编辑装备分类' : '新增装备分类'} close={close} busy={task.busy}>
      <form className="sheet-form" onSubmit={event => {
        event.preventDefault()
        void task.run(async () => {
          const next = { id: item.id, name, icon, color }
          await repository.saveGearCategories(item.id ? categories.map(row => row.id === item.id ? next : row) : [...categories, next])
          close()
        })
      }}>
        <div className="sheet-scroll gear-fields">
          <NameWithIcon label="名称" name={name} setName={setName} maxLength={24} icon={icon} onIcon={setIcon} />
          <IconColorPicker color={color} onColor={setColor} />
        </div>
        {task.error && <p className="form-error" role="alert">{task.error}</p>}
        <footer className="sheet-footer">
          {item.id && !specialGearKinds.has(item.id) && <button className="icon-button danger-text" type="button" aria-label="删除装备分类" onClick={() => setConfirm(true)}><Icon name="delete" /></button>}
          <button type="submit" className="primary-button" disabled={task.busy}>保存分类</button>
        </footer>
      </form>
    </Sheet>
    <DialogPresence>{confirm && <Confirm key="delete" title={'删除「' + item.name + '」？'} description={count ?
        <label className="field gear-transfer">{count} 件装备转入
          <Select aria-label="转入分类" value={transferTo} onChange={event => setTransferTo(event.target.value)}>
            <option value="" disabled>选择分类</option>
            {categories.filter(row => row.id !== item.id).map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
          </Select>
        </label> : '该分类将从收藏柜移除。'}
      actionLabel={count ? '转移并删除分类' : '删除分类'} close={() => setConfirm(false)} action={async () => {
        await repository.saveGearCategories(categories.filter(row => row.id !== item.id), count ? transferTo : undefined)
        close()
      }} />}</DialogPresence>
  </>
}
