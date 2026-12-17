import { CaretDownIcon } from '@phosphor-icons/react/dist/csr/CaretDown'
import { CheckIcon } from '@phosphor-icons/react/dist/csr/Check'
import { Children, Fragment, isValidElement, useLayoutEffect, useRef, useState } from 'react'
import type { ChangeEvent, OptionHTMLAttributes, ReactElement, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { triggerFeedback } from '../native/feedback'
import { DialogPresence } from './animation'
import { Sheet } from './controls'

export type PickerOption = {
  value: string
  label: string
  hint?: string
  disabled?: boolean
}

function readText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(readText).join('')
  if (isValidElement<{ children?: ReactNode }>(node)) return readText(node.props.children)
  return ''
}

function extractOptions(children: ReactNode): PickerOption[] {
  const result: PickerOption[] = []
  Children.forEach(children, child => {
    if (!isValidElement(child)) return
    if (child.type === Fragment) {
      result.push(...extractOptions((child as ReactElement<{ children?: ReactNode }>).props.children))
      return
    }
    if (child.type === 'option') {
      const props = (child as ReactElement<OptionHTMLAttributes<HTMLOptionElement>>).props
      const label = readText(props.children).trim()
      const value = props.value === undefined ? label : String(props.value)
      result.push({ value, label: label || value, disabled: props.disabled })
    }
  })
  return result
}

function readClosestLabel(button: HTMLButtonElement | null): string {
  const label = button?.closest('label')
  if (!label) return ''
  let text = ''
  for (const node of label.childNodes) {
    if (node === button || (node instanceof Element && node.contains(button))) continue
    text += node.textContent ?? ''
  }
  return text.replace(/（必选）$/, '').trim()
}

export function OptionSheet({ title, value, options, onChange, close, columns = 1 }: {
  title: string
  value: string
  options: PickerOption[]
  onChange: (value: string) => void
  close: () => void
  columns?: 1 | 2
}) {
  const listRef = useRef<HTMLDivElement>(null)
  const visibleOptions = options.filter(option => !(option.disabled && option.value === ''))

  useLayoutEffect(() => {
    const selected = listRef.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]')
    if (!selected) return
    const align = () => selected.scrollIntoView({ block: 'center', behavior: 'instant' })
    if (listRef.current?.clientHeight) align()
    else {
      const frame = requestAnimationFrame(align)
      return () => cancelAnimationFrame(frame)
    }
  }, [])

  function pick(next: string) {
    triggerFeedback('select')
    if (next !== value) onChange(next)
    close()
  }

  return createPortal(
    <Sheet title={title} compact close={close}>
      <div className="sheet-scroll option-sheet-body" ref={listRef}>
        <div className="option-list" role="listbox" aria-label={title} data-columns={columns}>
          {visibleOptions.map(option => {
            const selected = option.value === value
            return (
              <button
                key={option.value}
                type="button"
                role="option"
                className="option-item"
                aria-selected={selected}
                disabled={option.disabled}
                onClick={() => pick(option.value)}
              >
                <span className="option-copy">
                  <strong className="option-label">{option.label}</strong>
                  {option.hint && <small className="option-hint">{option.hint}</small>}
                </span>
                {selected && (
                  <span className="option-check" aria-hidden="true">
                    <CheckIcon size={14} weight="bold" />
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>
    </Sheet>,
    document.body,
  )
}

export function OptionField({ title, value, options, onChange, disabled, placeholder = '请选择', columns = 1, className, 'aria-label': ariaLabel }: {
  title?: string
  value: string
  options: PickerOption[]
  onChange: (value: string) => void
  disabled?: boolean
  placeholder?: string
  columns?: 1 | 2
  className?: string
  'aria-label'?: string
}) {
  const buttonRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [resolvedTitle, setResolvedTitle] = useState(title || ariaLabel || '请选择')
  const current = options.find(option => option.value === value)
  const placeholderOption = options.find(option => option.disabled && option.value === '')
  const isPlaceholder = !current || (current.disabled && current.value === '')
  const display = (!isPlaceholder && current?.label) || placeholderOption?.label || placeholder

  function openSheet() {
    setResolvedTitle(title || ariaLabel || readClosestLabel(buttonRef.current) || '请选择')
    setOpen(true)
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={className ? `option-field ${className}` : 'option-field'}
        disabled={disabled}
        aria-label={ariaLabel ? `${ariaLabel}，${display}` : title ? `${title}，${display}` : display}
        aria-haspopup="listbox"
        aria-expanded={open}
        data-placeholder={isPlaceholder || undefined}
        onClick={openSheet}
      >
        <span className="option-field-value">{display}</span>
        <CaretDownIcon size={15} weight="bold" aria-hidden="true" />
      </button>
      <DialogPresence>
        {open && (
          <OptionSheet
            key="option-sheet"
            title={resolvedTitle}
            value={value}
            options={options}
            columns={columns}
            onChange={onChange}
            close={() => setOpen(false)}
          />
        )}
      </DialogPresence>
    </>
  )
}

export type SelectProps = {
  children?: ReactNode
  value?: string | number | readonly string[]
  onChange?: (event: ChangeEvent<HTMLSelectElement>) => void
  disabled?: boolean
  required?: boolean
  title?: string
  placeholder?: string
  columns?: 1 | 2
  className?: string
  'aria-label'?: string
}

export function Select({ children, value, onChange, disabled, title, placeholder, columns, className, 'aria-label': ariaLabel }: SelectProps) {
  const options = extractOptions(children)
  const currentValue = value === undefined ? '' : String(value)

  function handleChange(next: string) {
    if (!onChange) return
    const target = { value: next } as HTMLSelectElement
    onChange({ target, currentTarget: target } as ChangeEvent<HTMLSelectElement>)
  }

  return (
    <OptionField
      title={title}
      aria-label={ariaLabel}
      value={currentValue}
      options={options}
      disabled={disabled}
      placeholder={placeholder}
      columns={columns}
      className={className}
      onChange={handleChange}
    />
  )
}
