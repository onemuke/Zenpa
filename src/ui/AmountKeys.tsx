import { memo, useEffect, useRef } from 'react'
import { triggerFeedback } from '../native/feedback'
import { Spark } from './p4'

export type AmountAction = { action: 'type' | 'erase' | 'result'; removed?: string }

export function AmountDigits({ value, feedback }: { value: string; feedback?: AmountAction }) {
  // 连续退格时替换上一位的动画节点，避免残影叠加。
  return <span className="amount-digits" key={value} data-action={feedback?.action} data-removed={feedback?.removed}>
    {feedback?.action === 'erase' ? <span>{value}</span> : <>{value.slice(0, -1)}<span>{value.slice(-1)}</span></>}
  </span>
}

export const AmountKeys = memo(function AmountKeys({ press, busy, canComplete, date, calculate }: {
  press: (key: string) => void; busy: boolean; canComplete: boolean; date?: string; calculate?: boolean
}) {
  const eraseTimer = useRef<number | undefined>(undefined)
  const cleared = useRef(false)
  function cancelErase() {
    window.clearTimeout(eraseTimer.current)
  }
  useEffect(() => cancelErase, [])
  const action = date ? 'date' : 'clear'
  const keys = ['7', '8', '9', action, '4', '5', '6', '+', '1', '2', '3', '-', '.', '0', 'Backspace', 'Enter']
  return <div className="editor-keypad" role="group" aria-label="金额键盘">
    {keys.map(key => <button type="button" key={key}
      onPointerDown={event => {
        if (event.button !== 0 || !event.isPrimary || event.currentTarget.disabled) return
        triggerFeedback('key')
        if (key !== 'Backspace') return
        cleared.current = false
        eraseTimer.current = window.setTimeout(() => {
          cleared.current = true
          triggerFeedback('select')
          press('clear')
        }, 500)
      }}
      onPointerUp={cancelErase} onPointerCancel={cancelErase} onPointerLeave={cancelErase}
      onClick={event => {
        if (key === 'Backspace' && event.detail && cleared.current) return
        if (!event.detail) triggerFeedback('key')
        press(key)
      }}
      className={key === 'Enter' ? 'editor-key editor-complete' : key === '+' || key === '-' ? 'editor-key editor-operator'
        : key === action || key === 'Backspace' ? 'editor-key editor-function' : 'editor-key'}
      data-function={key === action || key === 'Backspace' ? key : undefined}
      data-operator={key === '+' || key === '-' ? key : undefined}
      disabled={busy || (key === 'Enter' && !canComplete)}
      aria-label={key === 'date' ? '账单日期，' + date : key === 'Backspace' ? '退格' : key === '.' ? '小数点'
        : key === '+' ? '加' : key === '-' ? '减' : undefined}>
      <i className="key-base" aria-hidden="true" />
      {key === 'date' ? <>
          <svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round">
            <path fill="white" d="M2 5H22V22H2Z" />
            <path fill="#ff5353" d="M2 5H22V11H2Z" />
            <path d="M7 2V8M17 2V8M6 16H10M13 16H17" />
          </svg>{date}</> : key === 'clear' ? '清空'
        : key === 'Backspace' ? <svg viewBox="0 0 40 30" width="38" height="29" aria-hidden="true">
          <path d="M2 16 14 3 38 2 34 26 13 28Z" fill="white" />
          <path d="M18 9 28 20M29 9 17 21" stroke="currentColor" strokeWidth="4" />
        </svg>
        : key === 'Enter' ? <><span>{calculate ? '=' : '完成'}</span><Spark className="editor-complete-spark" />
          <i className="key-burst" aria-hidden="true"><Spark /><Spark /><Spark /><Spark /><Spark /><Spark /></i></>
        : key === '+' || key === '-' ? <span>
          <svg viewBox="0 0 40 36" width="40" height="36" aria-hidden="true">
            <path d={key === '+' ? 'M20 3 31 1 27 11 39 9 35 20 23 22 19 33 8 35 12 24 1 26 5 15 16 13Z'
              : 'M6 15 39 9 34 21 1 27Z'} fill="white" stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round" />
          </svg>
        </span>
        : <span className={/^\d$/.test(key) ? 'editor-digit' : undefined}>{key}</span>}
    </button>)}
  </div>
})
