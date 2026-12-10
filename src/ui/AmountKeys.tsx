import { Icon } from './icons'
import { Spark } from './p4'

export function AmountKeys({ press, busy, canComplete, date, calculate }: {
  press: (key: string) => void; busy: boolean; canComplete: boolean; date?: string; calculate?: boolean
}) {
  const action = date ? 'date' : 'clear'
  const keys = ['7', '8', '9', action, '4', '5', '6', '+', '1', '2', '3', '-', '.', '0', 'Backspace', 'Enter']
  return <div className="editor-keypad" role="group" aria-label="金额键盘">
    {keys.map(key => <button type="button" key={key} onClick={() => press(key)}
      className={key === 'Enter' ? 'editor-key editor-complete' : key === '+' || key === '-' ? 'editor-key editor-burst editor-operator'
        : key === action || key === 'Backspace' ? 'editor-key editor-function' : 'editor-key'}
      disabled={busy || (key === 'Enter' && !canComplete)}
      aria-label={key === 'date' ? '账单日期，' + date : key === 'Backspace' ? '退格' : key === '.' ? '小数点' : undefined}>
      {key === 'date' ? <><Icon name="calendar" size={16} />{date}</> : key === 'clear' ? '清空'
        : key === 'Backspace' ? <Icon name="backspace" size={21} />
        : key === 'Enter' ? <><span>{calculate ? '=' : '完成'}</span><Spark className="editor-complete-spark" /></>
        : <span className={/^\d$/.test(key) ? 'editor-digit' : undefined}>{key === '-' ? '−' : key}</span>}
    </button>)}
  </div>
}
