import { memo } from 'react'
import { Icon } from './icons'
import { Spark } from './p4'

export const AmountKeys = memo(function AmountKeys({ press, busy, canComplete, date, calculate }: {
  press: (key: string) => void; busy: boolean; canComplete: boolean; date?: string; calculate?: boolean
}) {
  const action = date ? 'date' : 'clear'
  const keys = ['7', '8', '9', action, '4', '5', '6', '+', '1', '2', '3', '-', '.', '0', 'Backspace', 'Enter']
  return <div className="editor-keypad" role="group" aria-label="金额键盘">
    {keys.map(key => <button type="button" key={key} onClick={() => press(key)}
      className={key === 'Enter' ? 'editor-key editor-complete' : key === '+' || key === '-' ? 'editor-key editor-operator'
        : key === action || key === 'Backspace' ? 'editor-key editor-function' : 'editor-key'}
      data-operator={key === '+' || key === '-' ? key : undefined}
      disabled={busy || (key === 'Enter' && !canComplete)}
      aria-label={key === 'date' ? '账单日期，' + date : key === 'Backspace' ? '退格' : key === '.' ? '小数点'
        : key === '+' ? '加' : key === '-' ? '减' : undefined}>
      {key === 'date' ? <><Icon name="calendar" size={16} />{date}</> : key === 'clear' ? '清空'
        : key === 'Backspace' ? <Icon name="backspace" size={21} />
        : key === 'Enter' ? <><span>{calculate ? '=' : '完成'}</span><Spark className="editor-complete-spark" /></>
        : key === '+' || key === '-' ? <span>
          <svg viewBox="0 0 40 36" width="40" height="36" aria-hidden="true">
            <path d={key === '+' ? 'M17 3 27 2 25 12 35 11 33 21 23 22 21 32 11 33 13 23 3 24 5 14 15 13Z'
              : 'M5 14 36 10 33 22 2 25Z'} fill="white" stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round" />
          </svg>
        </span>
        : <span className={/^\d$/.test(key) ? 'editor-digit' : undefined}>{key}</span>}
    </button>)}
  </div>
})
