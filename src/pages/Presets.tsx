import { DialogPresence } from '../ui/animation'
import { Icon } from '../ui/icons'
import { useState } from 'react'
import type { Snapshot, Tag } from '../data/model'
import { useRepository } from '../ui/RepositoryProvider'
import { Confirm, Empty, Sheet, SubHeader, useAction } from '../ui/controls'

export function Tags({ data, back, notify }: { data: Snapshot; back: () => void; notify: (value: string) => void }) {
  const [editing, setEditing] = useState<Tag | 'new' | null>(null)
  return <>
    <SubHeader title="标签管理" back={back} action={<button type="button" className="primary-button header-action"
      onClick={() => setEditing('new')}><Icon name="plus" size={18} />新增标签</button>} />
    <section className="card profile-menu">
      {data.tags.length ? data.tags.map(row => <button type="button" className="record-row" key={row.id} onClick={() => setEditing(row)}>
        <span className="record-icon"><Icon name="tag" size={20} /></span>
        <span className="row-copy"><strong>{row.name}</strong></span>
        <Icon name="caret-right" size={16} className="row-chevron" />
      </button>) : <Empty icon={<Icon name="tag" />} title="还没有标签" />}
    </section>
    <DialogPresence>{editing && <TagEditor key="tag" item={editing === 'new' ? undefined : editing} close={() => setEditing(null)} notify={notify} />}</DialogPresence>
  </>
}

function TagEditor({ item, close, notify }: { item?: Tag; close: () => void; notify: (value: string) => void }) {
  const repository = useRepository()
  const [name, setName] = useState(item?.name ?? '')
  const [confirm, setConfirm] = useState(false)
  const task = useAction()
  return <>
    <Sheet title={item ? '编辑标签' : '新增标签'} close={close} compact busy={task.busy}>
      <form className="sheet-form" onSubmit={event => {
        event.preventDefault()
        void task.run(async () => {
          await repository.saveTag(name, item?.id)
          close()
          notify('标签已保存')
        })
      }}>
        <div className="sheet-scroll field-grid">
          <label className="field full-field">名称<input required maxLength={32} value={name} onChange={event => setName(event.currentTarget.value)} /></label>
          {task.error && <p className="form-error full-field" role="alert">{task.error}</p>}
        </div>
        <footer className="sheet-footer">
          {item && <button type="button" className="icon-button danger-text" aria-label="删除标签" disabled={task.busy}
            onClick={() => setConfirm(true)}><Icon name="delete" size={20} /></button>}
          <button className="primary-button" type="submit" disabled={task.busy}>{task.busy ? '保存中…' : '保存标签'}</button>
        </footer>
      </form>
    </Sheet>
    <DialogPresence>{confirm && item && <Confirm key="tag-delete" title={'删除「' + item.name + '」？'}
      description="此标签会从关联账单和模板中移除。"
      actionLabel="删除标签" close={() => setConfirm(false)} action={async () => {
        await repository.deleteTag(item.id)
        close()
        notify('标签已删除')
      }} />}</DialogPresence>
  </>
}
