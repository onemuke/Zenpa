import { useState } from 'react'
import { defaultCnyRates, getCnyRates, saveCnyRates } from '../data/format'
import { currencies, type Currency, type Subscription } from '../data/model'
import { Sheet } from './controls'

const names = {
  USD: '美元', HKD: '港币', EUR: '欧元', JPY: '日元', GBP: '英镑', TWD: '新台币',
  SGD: '新加坡元', CAD: '加拿大元', AUD: '澳元', KRW: '韩元', TRY: '土耳其里拉',
}
const foreign = currencies.filter(code => code !== 'CNY')
function fields(rates: Record<Currency, number>) {
  return Object.fromEntries(foreign.map(code => [code, String(rates[code])]))
}

export function ExchangeRates({ currency, subscriptions, close, notify }: {
  subscriptions: Subscription[]; currency?: Currency; close: () => void; notify: (message: string) => void
}) {
  const [draft, setDraft] = useState(() => fields(getCnyRates()))
  const [showAll, setShowAll] = useState(!currency || currency === 'CNY')
  const used = new Set(subscriptions.map(row => row.currency))
  const priority = (code: Currency) => code === currency ? 2 : Number(used.has(code))
  const codes = [...foreign].sort((a, b) => priority(b) - priority(a))
  const visible = showAll || !currency || currency === 'CNY' ? codes : [currency]
  return <Sheet title="外币汇率" close={close} compact>
    <form className="sheet-form" onSubmit={event => {
      event.preventDefault()
      const next: Partial<Record<Currency, number>> = { ...getCnyRates() }
      for (const code of visible) {
        const value = Number(draft[code])
        if (!/^(?:[0-9]+[.]?[0-9]*|[.][0-9]+)$/.test(draft[code]) || value <= 0 || value >= 1000) {
          event.currentTarget.querySelector<HTMLInputElement>('input[name=' + code + ']')?.focus()
          notify(names[code] + '汇率需大于 0、小于 1000')
          return
        }
        next[code] = value
      }
      saveCnyRates(next)
      close()
      notify(currency && currency !== 'CNY' && !showAll ? `已更新所有${names[currency]}契约估算` : '汇率已保存')
    }}>
      <div className="sheet-scroll fx-grid">
        {visible.map(code => <label key={code}>
          <strong>{names[code]}</strong><span>1 {code} ≈ ¥</span>
          <input required name={code} inputMode="decimal" value={draft[code]}
            onChange={event => setDraft({ ...draft, [code]: event.target.value })} />
        </label>)}
        {!showAll && <button type="button" className="secondary-button fx-expand" onClick={() => setShowAll(true)}>全部汇率</button>}
      </div>
      <footer className="sheet-footer">
        <button type="button" className="secondary-button" onClick={() => setDraft(fields(defaultCnyRates))}>恢复默认</button>
        <button type="submit" className="primary-button">保存</button>
      </footer>
    </form>
  </Sheet>
}
