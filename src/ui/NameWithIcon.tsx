import { useState } from 'react'
import { DialogPresence } from './animation'
import { Sheet } from './controls'
import { Icon, IconPicker, RecordIcon } from './icons'

export function NameWithIcon({ label, name, setName, maxLength, icon, fallback, onIcon, reset }: {
  label: string; name: string; setName: (value: string) => void; maxLength: number
  icon?: string; fallback?: string; onIcon: (value: string) => void; reset?: { label: string; action: () => void }
}) {
  const [open, setOpen] = useState(false)
  return <div className="full-field name-with-icon">
    <button type="button" aria-label="选择图标" className="name-icon" onClick={() => setOpen(true)}>
      {icon || fallback ? <RecordIcon name={icon ?? fallback} size={34} /> : <Icon name="image" size={24} />}
      <Icon name="edit" size={14} />
    </button>
    <label className="field">{label}<input required maxLength={maxLength} value={name}
      onChange={event => setName(event.currentTarget.value)} /></label>
    <DialogPresence>{open && <Sheet title="选择图标" compact close={() => setOpen(false)}>
      <div className="sheet-scroll icon-library" onKeyDown={event => {
        if (event.key === 'Enter' && event.target instanceof HTMLInputElement) event.preventDefault()
      }}>
        <IconPicker tabs value={icon ?? fallback ?? ''} onChange={value => { onIcon(value); setOpen(false) }} />
      </div>
      {reset && <footer className="sheet-footer">
        <button type="button" className="secondary-button" onClick={() => { reset.action(); setOpen(false) }}>{reset.label}</button>
      </footer>}
    </Sheet>}</DialogPresence>
  </div>
}
