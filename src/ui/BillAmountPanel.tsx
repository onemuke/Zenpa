import { m } from 'motion/react'
import type { ChangeEvent, ReactNode, RefObject } from 'react'
import { billTypeLabels, type BillType, type Category } from '../data/model'
import { triggerFeedback } from '../native/feedback'
import { AmountDigits, AmountKeys, type AmountAction } from './AmountKeys'
import { billDateLabel } from './BillDateSheet'
import { useAnimationPreference } from './animation'
import { CategoryBadge, Icon } from './icons'
import { StoredImage } from './StoredImage'

export function ExcludeBudgetTab({ active, toggle }: { active: boolean; toggle: () => void }) {
  return <button type="button" className="editor-tab editor-tab-budget" aria-pressed={active}
    aria-label={active ? '已不计预算' : '不计预算'}
    onClick={() => { triggerFeedback('select'); toggle() }}>
    <Icon name={active ? 'check-circle' : 'gauge'} active={active} size={14} />
    <span>不计预算</span>
  </button>
}

export function BillAmountPanel({
  type, category, context,
  expression, amountAction, amountField, autoFocusAmount, onFocusAmount,
  tabs, beforeNote,
  note, noteField, onNoteChange, onNoteFocusChange, onNoteDone,
  suggestions = [],
  imageId, imageBusy, onPickImage, onPreviewImage,
  error,
  date, busy, needsCalculation, canComplete, onPressKey,
}: {
  type: BillType
  category?: Category
  context?: ReactNode
  expression: string
  amountAction?: AmountAction
  amountField?: RefObject<HTMLInputElement | null>
  autoFocusAmount?: boolean
  onFocusAmount?: () => void
  tabs?: ReactNode
  beforeNote?: ReactNode
  note: string
  noteField?: RefObject<HTMLInputElement | null>
  onNoteChange: (value: string) => void
  onNoteFocusChange?: (focused: boolean) => void
  onNoteDone?: () => void
  suggestions?: string[]
  imageId?: string
  imageBusy?: boolean
  onPickImage: (event: ChangeEvent<HTMLInputElement>) => void
  onPreviewImage: () => void
  error?: string
  date: string
  busy: boolean
  needsCalculation: boolean
  canComplete: boolean
  onPressKey: (key: string) => void
}) {
  const { reduced } = useAnimationPreference()
  const displayAmount = expression || '0.00'
  return <>
    {tabs}
    <div className="editor-amount-row">
      <div className="editor-context">
        {context ?? <div className="entry-category-label">
          <CategoryBadge category={category} type={type} size={29} className="editor-category-icon" />
          <strong>{category?.name ?? billTypeLabels[type]}</strong>
        </div>}
      </div>
      <div className="editor-amount" data-empty={!expression || undefined} data-type={type} data-long={displayAmount.length > 7}>
        <span aria-hidden="true">{type === 'income' ? '+¥' : '¥'}</span>
        <div className="editor-amount-field" onClick={onFocusAmount}>
          <div className="editor-amount-display" aria-hidden="true">
            <AmountDigits value={displayAmount} feedback={amountAction} />
          </div>
          <input ref={amountField} aria-label="金额" inputMode="none" readOnly autoFocus={autoFocusAmount}
            value={expression} placeholder="0.00" />
        </div>
      </div>
    </div>
    {beforeNote}
    <div className="editor-note-strip">
      <Icon name="edit" size={19} />
      <input ref={noteField} className="editor-note" aria-label="备注" placeholder="备注" value={note}
        maxLength={200} autoComplete="off" enterKeyHint="done"
        onFocus={() => onNoteFocusChange?.(true)} onBlur={() => onNoteFocusChange?.(false)}
        onKeyDown={event => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
          event.preventDefault()
          event.currentTarget.blur()
          onNoteDone?.()
        }}
        onChange={event => onNoteChange(event.currentTarget.value)} />
      {imageId ? <button type="button" className="editor-image-button" disabled={imageBusy}
        aria-label="查看图片备注" onClick={onPreviewImage}>
        <StoredImage imageId={imageId} alt="" />
      </button> : <div className="editor-image-actions">
        <label className="upload-field">
          <Icon name="image" size={20} />
          <input type="file" accept="image/*" aria-label="从相册选择图片"
            disabled={busy || imageBusy} onChange={onPickImage} />
        </label>
        <label className="upload-field">
          <Icon name="camera" size={20} />
          <input type="file" accept="image/*" capture="environment" aria-label="拍照"
            disabled={busy || imageBusy} onChange={onPickImage} />
        </label>
      </div>}
    </div>
    {suggestions.length > 0 && <m.div className="editor-suggestions note-suggestions" role="group" aria-label="备注推荐"
      initial={reduced ? false : { opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduced ? 0 : .15 }}>
      {suggestions.map(text => <button type="button" key={text} title={text} tabIndex={-1}
        onPointerDown={event => event.preventDefault()} onMouseDown={event => event.preventDefault()}
        onClick={() => onNoteChange(text)}><span>{text}</span></button>)}
    </m.div>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <AmountKeys press={onPressKey} busy={busy} date={billDateLabel(date)} calculate={needsCalculation}
      canComplete={canComplete} />
  </>
}
