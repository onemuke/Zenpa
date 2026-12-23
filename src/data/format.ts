import type { Bill, Currency, Period } from './model'

export const MAX_AMOUNT = 9_999_999_999
const grouped = new Intl.NumberFormat('zh-CN')
const chineseDay = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'UTC', month: 'long', day: 'numeric', weekday: 'short',
})
const chineseWeekday = new Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', weekday: 'long' })
const pad = (value: number) => String(value).padStart(2, '0')

export function currencyDigits(currency: Currency) {
  return currency === 'JPY' || currency === 'KRW' ? 0 : 2
}

export function parseAmount(value: string, digits = 2, signed = false): number | null {
  const cleaned = value.trim()
  const match = /^(-?)(\d+)(?:\.(\d*))?$/.exec(cleaned)
  if (!match || (match[1] && !signed) || (digits === 0 && cleaned.includes('.'))) return null
  const [, sign, whole, fraction = ''] = match
  if (fraction.length > digits) return null
  const minor = Number(whole + fraction.padEnd(digits, '0'))
  if (!Number.isSafeInteger(minor) || minor > MAX_AMOUNT) return null
  return sign && minor ? -minor : minor
}

export function amountText(amount: number | bigint, digits = 2, separators = false) {
  const value = BigInt(amount)
  const absolute = value < 0n ? -value : value
  const scale = 10n ** BigInt(digits)
  const whole = absolute / scale
  const fraction = digits ? '.' + String(absolute % scale).padStart(digits, '0') : ''
  return (value < 0n ? '−' : '') + (separators ? grouped.format(whole) : whole) + fraction
}

export function inputAmount(amount: number, digits = 2) {
  return amountText(amount, digits).replace(/\.00$/, '').replace('−', '-')
}

const currencySymbols: Partial<Record<Currency, string>> = {
  CNY: '¥', USD: '$', EUR: '€', GBP: '£', HKD: 'HK$', JPY: 'JP¥', TRY: '₺',
}

// ExchangeRate-API · 2026-12-19 · https://open.er-api.com/v6/latest/CNY
export const defaultCnyRates: Record<Currency, number> = {
  CNY: 1, USD: 6.71033, HKD: 0.856421, EUR: 7.17021, JPY: 0.041484, GBP: 8.5692,
  TWD: 0.2029, SGD: 5.1552, CAD: 4.65062, AUD: 4.33015, KRW: 0.005007, TRY: 0.1304,
}

const fxKey = 'zenpa:fx-rates'
const fxEvent = 'zenpa:fx-rates-changed'
let cachedFx: Record<Currency, number> | undefined

function loadFxRates(): Record<Currency, number> {
  if (cachedFx) return cachedFx
  const merged: Record<Currency, number> = { ...defaultCnyRates }
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(fxKey) : null
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>
      for (const code of Object.keys(defaultCnyRates) as Currency[]) {
        if (code === 'CNY') continue
        const value = parsed[code]
        if (typeof value === 'number' && Number.isFinite(value) && value > 0 && value < 1000) {
          merged[code] = value
        }
      }
    }
  } catch { /* fallback to defaults */ }
  cachedFx = merged
  return merged
}

export function getCnyRates(): Record<Currency, number> {
  return loadFxRates()
}

export function saveCnyRates(overrides: Partial<Record<Currency, number>>) {
  const next: Record<Currency, number> = { ...defaultCnyRates }
  for (const code of Object.keys(defaultCnyRates) as Currency[]) {
    if (code === 'CNY') continue
    const value = overrides[code]
    if (typeof value === 'number' && Number.isFinite(value) && value > 0 && value < 1000) {
      next[code] = value
    }
  }
  cachedFx = next
  try { localStorage.setItem(fxKey, JSON.stringify(next)) } catch { /* ignore */ }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(fxEvent))
}

export function observeCnyRates(change: () => void) {
  window.addEventListener(fxEvent, change)
  return () => window.removeEventListener(fxEvent, change)
}

export function toCnyFen(amountMinor: number, currency: Currency) {
  if (currency === 'CNY' || amountMinor === 0) return amountMinor
  const rate = loadFxRates()[currency]
  const [mantissa, expText = '0'] = String(rate).split(/[eE]/)
  const [whole, fraction = ''] = mantissa.split('.')
  const digits = BigInt(whole + fraction)
  const scaleExp = Number(expText) - fraction.length + (2 - currencyDigits(currency))
  const sign = amountMinor < 0 ? -1n : 1n
  const numerator = BigInt(Math.abs(amountMinor)) * digits
  if (scaleExp >= 0) return Number(sign * numerator * 10n ** BigInt(scaleExp))
  const denominator = 10n ** BigInt(-scaleExp)
  return Number(sign * ((numerator + denominator / 2n) / denominator))
}

export function money(amount: number | bigint, currency: Currency = 'CNY') {
  const value = BigInt(amount)
  const prefix = currencySymbols[currency] ?? currency + ' '
  return (value < 0n ? '−' : '') + prefix + amountText(value < 0n ? -value : value, currencyDigits(currency), true)
}

export function compactMoney(amount: number | bigint, currency: Currency = 'CNY') {
  return money(amount, currency).replace(/\.00$/, '')
}

export function localDate(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function utcDate(date: string) {
  return new Date(date + 'T00:00:00Z')
}

function dateWith(year: number, month: number, day: number) {
  const date = new Date(0)
  date.setUTCFullYear(year, month, day)
  return date
}

function utcKey(date: Date) {
  const year = date.getUTCFullYear()
  if (year < 1 || year > 9999) throw new Error('日期超出可用范围')
  return `${String(year).padStart(4, '0')}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
}

export function validDate(value: unknown): value is string {
  return typeof value === 'string' && /^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(utcDate(value).getTime()) && utcDate(value).toISOString().slice(0, 10) === value
}

export function dayLabel(value: string, fullWeekday = false) {
  return fullWeekday ? shortDate(value) + ' ' + chineseWeekday.format(utcDate(value)) : chineseDay.format(utcDate(value))
}
export function shortDate(value: string) {
  return `${Number(value.slice(5, 7))}月${Number(value.slice(8))}日`
}
export function monthLabel(value: string) {
  return `${Number(value.slice(0, 4))}年${Number(value.slice(5, 7))}月`
}
export function daysInMonth(month: string) {
  return dateWith(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getUTCDate()
}
export function shiftMonth(month: string, step: number) {
  const date = dateWith(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + step, 1)
  return utcKey(date).slice(0, 7)
}
export function shiftDate(date: string, step: number) {
  const time = utcDate(date)
  time.setUTCDate(time.getUTCDate() + step)
  return utcKey(time)
}

export function daysBetween(from: string, to: string) {
  return (utcDate(to).getTime() - utcDate(from).getTime()) / 86_400_000
}
export function nextRenewal(date: string, period: Period, renewalDay: number) {
  if (typeof period === 'string') return shiftDate(date, parseInt(period))
  const month = shiftMonth(date.slice(0, 7), period)
  return month + '-' + pad(Math.min(renewalDay, daysInMonth(month)))
}

export function summarize(bills: Bill[]) {
  let income = 0n
  let expense = 0n
  for (const bill of bills) {
    if (bill.type === 'income') income += BigInt(bill.amountFen)
    else expense += BigInt(bill.amountFen)
  }
  return { income, expense, balance: income - expense }
}
