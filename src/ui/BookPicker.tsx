import { AppearancePicker, Icon, IconBadge } from './icons'
import { resolveIcon } from '../data/icon-catalog'
import type { IconColor, RecordIconId } from '../data/icon-catalog'
import { useState } from 'react'
import type { Book, Workspace } from '../data/model'
import { workspaceRepository } from '../data/repository'
import { Sheet, useAction } from './controls'

export function BookPicker({ workspace, close }: { workspace: Workspace; close: () => void }) {
  const [editing, setEditing] = useState<Book | 'new' | null>(null)
  const [name, setName] = useState('')
  const [icon, setIcon] = useState<RecordIconId>('book')
  const [color, setColor] = useState<IconColor>()
  const task = useAction()
  function edit(book: Book | 'new') {
    setEditing(book)
    setName(book === 'new' ? '' : book.name)
    setIcon(book === 'new' ? 'book' : resolveIcon(book, 'book').id)
    setColor(book === 'new' ? undefined : book.color)
  }
  return (
    <Sheet title={editing === 'new' ? '新建账本' : editing ? '编辑账本' : '切换账本'} close={close} busy={task.busy} compact>
      {editing ? <form className="sheet-form" onSubmit={event => {
        event.preventDefault()
        void task.run(async () => {
          await workspaceRepository.saveBook(name, editing === 'new' ? undefined : editing.id, { icon, color })
          close()
        })
      }}>
        <div className="sheet-scroll field-grid">
          <label className="field full-field">名称<input required maxLength={32} value={name} onChange={event => setName(event.currentTarget.value)} /></label>
          <div className="full-field"><AppearancePicker value={icon} color={color} onIcon={setIcon} onColor={setColor} /></div>
          {task.error && <p className="form-error full-field" role="alert">{task.error}</p>}
        </div>
        <footer className="sheet-footer">
          <button type="button" className="secondary-button" disabled={task.busy} onClick={() => setEditing(null)}>返回</button>
          <button type="submit" className="primary-button" disabled={task.busy}>保存账本</button>
        </footer>
      </form> : <>
        <div className="sheet-scroll">
          {workspace.books.map(book => <div className="category-row" key={book.id}>
            <button className="record-row" type="button" disabled={task.busy} aria-pressed={book.id === workspace.activeBookId}
              onClick={() => void task.run(async () => { await workspaceRepository.switchBook(book.id); close() })}>
              <IconBadge appearance={book} fallback="book" size={19} />
              <span className="row-copy"><strong>{book.name}</strong></span>
              {book.id === workspace.activeBookId && <Icon name="check-circle" size={19} active />}
            </button>
            <button type="button" className="icon-button" aria-label={'编辑' + book.name}
              disabled={task.busy} onClick={() => edit(book)}><Icon name="edit" size={16} /></button>
          </div>)}
          {task.error && <p className="form-error" role="alert">{task.error}</p>}
        </div>
        <footer className="sheet-footer">
          <button type="button" className="primary-button" disabled={task.busy} onClick={() => edit('new')}><Icon name="plus" size={18} />新建账本</button>
        </footer>
      </>}
    </Sheet>
  )
}
